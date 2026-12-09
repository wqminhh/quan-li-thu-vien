import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { addExtras } from './extras.mjs';

const minute = 60_000;
const earlyArrival = 10 * minute;
const day = 1_440 * minute;
const offset = 420 * minute;
const busy = "status IN ('reserved','active','blocked')";
const policyFields = ['advance_days', 'min_minutes', 'max_minutes', 'step_minutes', 'grace_minutes', 'guests'];
export const zoneDate = time => new Date(time + offset).toISOString().slice(0, 10);
const dayStart = date => Date.parse(date + 'T00:00:00+07:00');

export class Problem extends Error {
  constructor(status, message, extras = {}) {
    super(message);
    this.status = status;
    this.extras = extras;
  }
}

function requireValue(condition, message, status = 400) {
  if (!condition) throw new Problem(status, message);
}

function clean(value, limit = 80) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const validTime = value => integer(value, 0, 4_102_444_800_000);
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && validTime(dayStart(value)) && zoneDate(dayStart(value)) === value;
const flag = value => value === true || value === 1 ? 1 : 0;
const digest = (password, salt) => scryptSync(password, salt, 64).toString('hex');
function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + digest(password, salt);
}

function matchesPassword(password, stored) {
  const [salt, expected] = (stored || '0000000000000000:' + '0'.repeat(128)).split(':');
  const computed = digest(typeof password === 'string' && password.length <= 256 ? password : '', salt);
  return timingSafeEqual(Buffer.from(computed, 'hex'), Buffer.from(expected, 'hex'));
}

export function validateStudentPassword(password, confirmation) {
  requireValue(typeof password === 'string' && /^[0-9]{8,256}$/.test(password), 'Mật khẩu phải gồm từ 8 đến 256 chữ số.');
  requireValue(password === confirmation, 'Mật khẩu nhập lại chưa khớp.');
}
const staff = user => user && user.role !== 'student';

export function openLibrary(path, { demo = false, adminEmail, adminPassword, clock = Date.now } = {}) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;');
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const settings = () => get('SELECT * FROM rules WHERE id=1');
  const checkinDeadline = starts => starts + settings().grace_minutes * minute;
  const change = () => run('UPDATE revision SET value=value+1 WHERE id=1');
  const floorId = () => get('SELECT MIN(id) AS id FROM floors').id;
  const liveSeat = id => get(`SELECT s.* FROM seats s JOIN zones z ON z.id=s.zone_id
    WHERE s.id=? AND s.published=1 AND z.floor_id=?`, id, floorId());

  function transaction(callback) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = callback();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function saveUser(email, name, code, role, password) {
    requireValue(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && name && password.length >= 10,
      'Nhập email hợp lệ, tên và mật khẩu ít nhất 10 ký tự.');
    return insertUser(email, name, code, role, password);
  }

  function insertUser(email, name, code, role, password) {
    return run('INSERT INTO users(email,name,student_code,role,password) VALUES(?,?,?,?,?)',
      email, name, code, role, hashPassword(password));
  }

  const extras = addExtras({ get, all, run, transaction, change, clock, requireValue, clean, staff, validDate,
    enforceSlot, opening, settings, enforceRoomLimit, checkinDeadline, floorId, liveSeat });

  // Early demo databases required a photo for every published seat. Keep their
  // seat IDs and dependent records while allowing the sample layout without photos.
  if (get("SELECT sql FROM sqlite_schema WHERE name='seats'").sql.includes('CHECK(published = 0 OR photo IS NOT NULL)')) {
    db.exec('PRAGMA foreign_keys=OFF');
    try {
      transaction(() => {
        db.exec(`
          CREATE TABLE seats_without_illustrations (
            id TEXT PRIMARY KEY, zone_id INTEGER NOT NULL REFERENCES zones(id),
            x INTEGER NOT NULL CHECK(x BETWEEN 0 AND 11), y INTEGER NOT NULL CHECK(y BETWEEN 0 AND 11),
            outlet INTEGER NOT NULL, window INTEGER NOT NULL, accessible INTEGER NOT NULL,
            photo TEXT, published INTEGER NOT NULL DEFAULT 0, UNIQUE(zone_id,x,y)
          );
          INSERT INTO seats_without_illustrations SELECT * FROM seats;
          DROP TABLE seats;
          ALTER TABLE seats_without_illustrations RENAME TO seats;
        `);
        if (get('PRAGMA foreign_key_check')) throw new Error('Seat migration would break a database reference.');
      });
    } finally {
      db.exec('PRAGMA foreign_keys=ON');
    }
  }

  function installRoomLayout(fresh) {
    const floor = floorId();
    if (get('SELECT 1 FROM floor_layouts WHERE floor_id=?', floor)) return;
    const groups = [[1, 'A', 'Khu yên tĩnh', 'quiet'], [2, 'B', 'Khu học nhóm', 'group']];
    const code = (letter, index) => 'T1-' + letter + String(index + 1).padStart(2, '0');
    if (fresh) {
      for (const [id, , name, kind] of groups) run('INSERT INTO zones VALUES(?,?,?,?,NULL)', id, floor, name, kind);
    } else {
      const old = all(`SELECT s.id,s.zone_id,s.x,s.y FROM seats s
        JOIN zones z ON z.id=s.zone_id WHERE z.floor_id=?`, floor);
      const expected = groups.flatMap(([zone, letter]) => Array.from({ length: 12 }, (_, index) =>
        ({ id: code(letter, index), zone, x: index % 6, y: Math.floor(index / 6) })));
      expected.push({ id: 'T1-P01', zone: 2, x: 0, y: 2 });
      // Upgrade the old sample grid only. Custom layouts retain their coordinates.
      if (old.length !== expected.length || !expected.every(seat => old.some(row =>
        row.id === seat.id && row.zone_id === seat.zone && row.x === seat.x && row.y === seat.y))) return;
      run('UPDATE seats SET y=y+8 WHERE zone_id IN (1,2)');
      run("UPDATE seats SET published=0 WHERE id='T1-P01'");
    }
    const rows = [Array.from({ length: 11 }, (_, index) => code('A', index)),
      Array.from({ length: 11 }, (_, index) => code('B', index)),
      ['T1-A12', 'T1-B12', ...Array.from({ length: 9 }, (_, index) => code('C', index))]];
    rows.forEach((row, y) => row.forEach((id, x) => {
      run(`INSERT INTO seats VALUES(?,?,?,?,0,0,0,NULL,1)
        ON CONFLICT(id) DO UPDATE SET zone_id=excluded.zone_id,x=excluded.x,y=excluded.y`, id, y === 0 ? 1 : 2, x, y);
    }));
    run('INSERT INTO floor_layouts VALUES(?)', floor);
    change();
  }

  function numberRoomSeats() {
    if (!get('SELECT 1 FROM floor_layouts WHERE floor_id=?', floorId()) || !get("SELECT 1 FROM seats WHERE id='T1-A12'")) return;
    const moves = [['T1-B12', 'T1-B13'], ['T1-A12', 'T1-B12'],
      ...Array.from({ length: 9 }, (_, index) => ['T1-C0' + (index + 1), 'T1-B' + (index + 14)])];
    const oldCodes = new Set(moves.map(([from]) => from));
    if (moves.some(([from, to]) => !get('SELECT 1 FROM seats WHERE id=?', from)
      || (!oldCodes.has(to) && get('SELECT 1 FROM seats WHERE id=?', to)))) return;
    db.exec('PRAGMA defer_foreign_keys=ON');
    for (const [from, to] of moves) {
      run('UPDATE seats SET id=? WHERE id=?', to, from);
      for (const table of ['bookings', 'favorites', 'issues', 'rooms', 'seat_qr']) {
        run(`UPDATE ${table} SET seat_id=? WHERE seat_id=?`, to, from);
      }
      run('UPDATE waitlist SET room_id=? WHERE room_id=?', to, from);
      run('UPDATE notifications SET detail=? || substr(detail, ?) WHERE detail LIKE ?',
        to, from.length + 1, from + ' · %');
    }
    run("UPDATE zones SET name='Dãy A · Sát cửa sổ' WHERE id=1");
    run("UPDATE zones SET name='Dãy B · Trong phòng' WHERE id=2");
    change();
  }

  transaction(() => {
    if (!all('PRAGMA table_info(bookings)').some(column => column.name === 'checkin_deadline')) {
      db.exec('ALTER TABLE bookings ADD COLUMN checkin_deadline INTEGER');
    }
    if (!all('PRAGMA table_info(waitlist)').some(column => column.name === 'room_id')) {
      db.exec('ALTER TABLE waitlist ADD COLUMN room_id TEXT REFERENCES seats(id); ALTER TABLE waitlist ADD COLUMN members INTEGER');
    }
    // Older bookings have no record of the grace period in force when booked.
    // Keep existing alerts actionable and leave at least a minute for staff on short bookings.
    const { grace_minutes: grace, min_minutes: minimum } = settings();
    run(`UPDATE bookings AS b SET checkin_deadline=MAX(b.starts, MIN(b.ends-60000, b.starts+?,
      COALESCE((SELECT MIN(n.created) FROM notifications n WHERE n.event_key='dispatch-overdue-' || b.id), b.ends)))
      WHERE b.kind='online' AND b.checkin_deadline IS NULL`,
    grace * minute);
    if (grace >= minimum) run('UPDATE rules SET grace_minutes=? WHERE id=1', minimum - 1);
    const firstSetup = floorId() === null;
    if (firstSetup) run("INSERT INTO floors VALUES(1,'Tầng 1')");
    installRoomLayout(firstSetup);
    numberRoomSeats();
    run("UPDATE seats SET photo=NULL WHERE photo='/library.png'");
    run("UPDATE zones SET photo=NULL WHERE photo='/library.png'");
    // Older versions created a visit when staff approved. An early approval
    // outside the arrival window cannot serve as confirmation for an open booking.
    const legacyApprovals = all(`SELECT b.id,v.entered FROM bookings b JOIN visits v ON v.booking_id=b.id
      WHERE b.kind='online' AND b.status='active' AND b.ends>? AND v.entered<b.starts-?
      AND EXISTS(SELECT 1 FROM audit a WHERE a.booking_id=b.id AND a.action='checkin')`,
    clock(), earlyArrival);
    for (const { id, entered } of legacyApprovals) {
      run('INSERT OR IGNORE INTO booking_approvals VALUES(?,?)', id, entered);
      run('DELETE FROM visits WHERE booking_id=?', id);
      run("UPDATE bookings SET status='reserved' WHERE id=?", id);
    }
    if (demo && !get('SELECT id FROM users LIMIT 1')) {
      saveUser('sinhvien@thu-vien.example', 'Nguyễn Minh Anh', 'SV001', 'student', 'ThuVien123!');
      saveUser('sinhvien2@thu-vien.example', 'Trần Gia Huy', 'SV002', 'student', 'ThuVien123!');
      saveUser('thuthu@thu-vien.example', 'Lê Thu Hà', null, 'staff', 'ThuVien123!');
      saveUser('admin@thu-vien.example', 'Quản trị thư viện', null, 'admin', 'ThuVien123!');
    }
    if (!demo && adminEmail && !get('SELECT id FROM users WHERE role=?', 'admin')) {
      saveUser(adminEmail.toLowerCase().trim(), 'Quản trị thư viện', null, 'admin', adminPassword || '');
    }
  });

  function startSession(userId) {
    const token = randomBytes(32).toString('hex');
    run('INSERT INTO sessions VALUES(?,?,?)', token, userId, clock() + 7 * day);
    return token;
  }

  function register(email, password) {
    return transaction(() => {
      requireValue(!get('SELECT id FROM users WHERE email=?', email), 'Email đã có tài khoản. Hãy chọn Đăng nhập.', 409);
      const code = 'TV-' + randomBytes(6).toString('hex').toUpperCase();
      const result = insertUser(email, email.split('@')[0], code, 'student', password);
      return startSession(result.lastInsertRowid);
    });
  }

  function login(email, password) {
    const user = get('SELECT * FROM users WHERE email=? AND enabled=1', clean(email, 160).toLowerCase());
    requireValue(matchesPassword(password, user?.password) && user,
      'Email hoặc mật khẩu không đúng.', 401);
    return startSession(user.id);
  }

  function viewer(token) {
    if (!token) return null;
    return get(`SELECT u.id,u.name,u.role,u.email,u.student_code FROM sessions s JOIN users u ON u.id=s.user_id
       WHERE s.token=? AND s.expires>? AND u.enabled=1`, token, clock()) || null;
  }

  function updateProfile(token, body) {
    return transaction(() => {
      const user = viewer(token);
      requireValue(user, 'Đăng nhập để cập nhật thông tin cá nhân.', 401);
      requireValue(Object.keys(body).every(key => key === 'name'), 'Bạn chỉ có thể sửa họ và tên tại đây.');
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      requireValue(name && name.length <= 80 && !/[\u0000-\u001f\u007f]/.test(name), 'Nhập họ và tên từ 1 đến 80 ký tự.');
      run('UPDATE users SET name=? WHERE id=?', name, user.id);
      change();
      return { ...user, name };
    });
  }

  function changePassword(token, body) {
    return transaction(() => {
      const user = viewer(token);
      requireValue(user, 'Đăng nhập để đổi mật khẩu.', 401);
      const stored = get('SELECT password FROM users WHERE id=?', user.id).password;
      requireValue(matchesPassword(body.currentPassword, stored), 'Mật khẩu hiện tại chưa đúng.', 403);
      if (user.role === 'student') validateStudentPassword(body.newPassword, body.confirmPassword);
      else {
        requireValue(typeof body.newPassword === 'string' && body.newPassword.length >= 10 && body.newPassword.length <= 256,
          'Mật khẩu mới phải có từ 10 đến 256 ký tự.');
        requireValue(body.newPassword === body.confirmPassword, 'Mật khẩu nhập lại chưa khớp.');
      }
      run('UPDATE users SET password=? WHERE id=?', hashPassword(body.newPassword), user.id);
      run('DELETE FROM sessions WHERE user_id=? AND token<>?', user.id, token);
      change();
      return { ok: true };
    });
  }

  function sweep(now = clock()) {
    transaction(() => {
      const missedRooms = all(`UPDATE bookings SET status='expired'
        WHERE status='reserved' AND checkin_deadline<=?
        AND EXISTS(SELECT 1 FROM room_groups g WHERE g.booking_id=bookings.id)
        AND NOT EXISTS(SELECT 1 FROM waitlist w WHERE w.booking_id=bookings.id AND w.state<>'accepted')
        RETURNING id,user_id,seat_id,starts`, now);
      for (const room of missedRooms) extras.bookingNotice(room, 'room-no-show');
      run(`UPDATE bookings SET status=CASE status WHEN 'reserved' THEN 'expired' ELSE 'completed' END
         WHERE status IN ('reserved','active','blocked') AND ends<=?`, now);
      extras.alertOverdue(now);
      run('DELETE FROM sessions WHERE expires<=?', now);
    });
  }

  function opening(date) {
    if (get('SELECT date FROM holidays WHERE date=?', date)) return null;
    return get('SELECT opens,closes FROM hours WHERE day=?', new Date(dayStart(date) + offset).getUTCDay());
  }

  function insideHours(start, end) {
    const date = zoneDate(start);
    const startOfDay = dayStart(date);
    const hours = opening(date);
    return hours && start >= startOfDay + hours.opens * minute && end <= startOfDay + hours.closes * minute;
  }

  function enforceSlot(start, end, now, kind) {
    const rule = settings();
    requireValue(validTime(start) && validTime(end) && end > start, 'Khung giờ không hợp lệ.');
    if (kind === 'block') {
      requireValue(end > now && start >= Math.floor(now / minute) * minute, 'Chọn khung tạm ngưng từ thời điểm hiện tại.');
      return;
    }
    requireValue(integer((end - start) / minute, rule.min_minutes, rule.max_minutes)
      && ((end - start) / minute) % rule.step_minutes === 0, 'Thời lượng nằm ngoài giới hạn đặt chỗ.');
    if (kind === 'online') {
      requireValue(start >= now && ((start - dayStart(zoneDate(start))) / minute) % rule.step_minutes === 0,
        'Chọn giờ bắt đầu trong tương lai theo bước ' + rule.step_minutes + ' phút.');
      requireValue(dayStart(zoneDate(start)) <= dayStart(zoneDate(now)) + rule.advance_days * day,
        'Ngày đặt vượt quá số ngày đặt trước.');
    }
    requireValue(insideHours(start, end), 'Khung giờ nằm ngoài giờ mở cửa hoặc rơi vào ngày nghỉ.');
  }

  function enforceRoomLimit(userId, starts, ends, now, excluding = 0) {
    const midnight = dayStart(zoneDate(starts));
    requireValue(midnight <= dayStart(zoneDate(now)) + 7 * day, 'Phòng nhóm chỉ nhận đặt trước tối đa 7 ngày.');
    const { used } = get(`SELECT COALESCE(SUM(b.ends-b.starts),0) AS used FROM bookings b
      JOIN room_groups g ON g.booking_id=b.id
      WHERE b.user_id=? AND b.id<>? AND b.kind='online' AND b.starts>=? AND b.starts<?
      AND b.status IN ('reserved','active','completed','released')`, userId, excluding, midnight, midnight + day);
    requireValue(used + ends - starts <= 120 * minute, 'Mỗi sinh viên được đặt phòng nhóm tối đa 120 phút mỗi ngày.', 409);
  }

  function available(params) {
    const now = clock();
    const starts = params.mode === 'live' ? now : params.starts;
    const ends = params.mode === 'live' ? now + params.minutes * minute : params.ends;
    requireValue(validTime(starts) && validTime(ends) && ends > starts && ends - starts <= day,
      'Khung giờ xem sơ đồ không hợp lệ.');
    const date = zoneDate(starts);
    const midnight = dayStart(date);
    const hours = opening(date);
    const close = hours ? midnight + hours.closes * minute : null;
    const seats = all(`SELECT s.*, z.floor_id,r.capacity,r.board,r.screen FROM seats s JOIN zones z ON z.id=s.zone_id
      LEFT JOIN rooms r ON r.seat_id=s.id
      WHERE s.published=1 AND z.floor_id=? ORDER BY s.y,s.x,s.id`, floorId());
    const conflicts = all(`SELECT seat_id,status,starts,ends FROM bookings WHERE ${busy}
      AND starts<? AND ends>? ORDER BY starts`, Math.max(ends, close || ends), Math.min(starts, Math.max(now, midnight)));
    const bySeat = new Map();
    for (const booking of conflicts) {
      if (!bySeat.has(booking.seat_id)) bySeat.set(booking.seat_id, []);
      bySeat.get(booking.seat_id).push(booking);
    }
    const rank = { blocked: 3, active: 2, reserved: 1 };
    const rule = settings();
    const duration = params.mode === 'live' ? rule.min_minutes : (ends - starts) / minute;
    const canSuggest = hours && integer(duration, rule.min_minutes, rule.max_minutes)
      && duration % rule.step_minutes === 0
      && midnight <= dayStart(zoneDate(now)) + rule.advance_days * day;
    const candidates = [];
    if (canSuggest) {
      const first = Math.ceil(Math.max(hours.opens, (now - midnight) / minute) / rule.step_minutes) * rule.step_minutes;
      for (let slot = first; slot + duration <= hours.closes; slot += rule.step_minutes) {
        candidates.push({ starts: midnight + slot * minute, ends: midnight + (slot + duration) * minute });
      }
    }
    for (const seat of seats) {
      const schedule = bySeat.get(seat.id) || [];
      seat.status = seat.availableUntil = null;
      const overlap = schedule.filter(booking => booking.starts < ends && booking.ends > starts);
      const effective = booking => booking.status === 'active' && booking.starts <= now && booking.ends > now ? 'active'
        : booking.status === 'blocked' ? 'blocked' : 'reserved';
      for (const booking of overlap) {
        const state = effective(booking);
        if (!seat.status || rank[state] > rank[seat.status]) seat.status = state;
      }
      seat.status ||= insideHours(starts, ends) ? 'free' : 'closed';
      if (hours && starts >= midnight + hours.opens * minute) {
        const limit = Math.min(close, schedule.find(item => item.ends > starts)?.starts ?? close);
        seat.availableUntil = limit > starts ? limit : null;
      }
      seat.slots = candidates.filter(slot => !schedule.some(item => item.starts < slot.ends && item.ends > slot.starts))
        .map(slot => slot.starts);
    }
    return { starts, ends, seats };
  }

  function audit(actor, id, action, before, after) {
    if (staff(actor) || ['reschedule-time','reschedule-seat'].includes(action)) {
      return run('INSERT INTO audit(actor,booking_id,action,at,before_state,after_state) VALUES(?,?,?,?,?,?)',
        actor.id, id, action, clock(), before ? JSON.stringify(before) : null, JSON.stringify(after)).lastInsertRowid;
    }
  }

  function rescheduleBooking(actor, before, body, now, approved) {
    requireValue(actor.role === 'student' && before.user_id === actor.id, 'Chỉ sinh viên sở hữu lượt đặt có thể tự đổi.', 403);
    requireValue(before.kind === 'online' && before.status === 'reserved' && now < before.starts,
      'Chỉ có thể đổi lượt online còn hiệu lực trước giờ bắt đầu.', 409);
    const target = liveSeat(clean(body.seat_id).toUpperCase());
    requireValue(target, 'Chọn một chỗ đang phục vụ.', 404);
    const members = get('SELECT members FROM room_groups WHERE booking_id=?', before.id)?.members;
    const capacity = get('SELECT capacity FROM rooms WHERE seat_id=?', target.id)?.capacity;
    requireValue(members ? capacity >= members : !capacity, 'Chọn chỗ cùng loại và đủ sức chứa.');

    const starts = body.starts;
    const ends = starts + (before.ends - before.starts);
    const timeChanged = starts !== before.starts;
    requireValue(timeChanged || target.id !== before.seat_id, 'Chọn ghế hoặc giờ khác.');
    if (timeChanged) {
      enforceSlot(starts, ends, now, 'online');
      requireValue(starts > now, 'Chọn giờ bắt đầu sau thời điểm hiện tại.');
      if (members) enforceRoomLimit(actor.id, starts, ends, now, before.id);
    } else requireValue(insideHours(starts, ends), 'Khung giờ nằm ngoài giờ mở cửa hoặc rơi vào ngày nghỉ.');

    // The update triggers exclude this booking and reject conflicts atomically.
    run('UPDATE bookings SET seat_id=?,starts=?,ends=?,checkin_deadline=? WHERE id=?',
      target.id, starts, ends, timeChanged ? checkinDeadline(starts) : before.checkin_deadline, before.id);
    if (timeChanged) run('DELETE FROM booking_approvals WHERE booking_id=?', before.id);
    const after = { ...get('SELECT * FROM bookings WHERE id=?', before.id), approved: approved && !timeChanged };
    const action = timeChanged ? 'reschedule-time' : 'reschedule-seat';
    const event = audit(actor, before.id, action, { ...before, approved }, after);
    extras.bookingNotice(after, action, before.id, '', event);
    return after;
  }

  function booking(actor, body) {
    requireValue(actor, 'Đăng nhập để tiếp tục.', 401);
    const kind = body.kind || 'online';
    requireValue(['online','walkin','block'].includes(kind), 'Loại lượt không hợp lệ.');
    requireValue(kind === 'online' || staff(actor), 'Bạn không có quyền điều phối.', 403);
    const seat = liveSeat(clean(body.seat_id));
    requireValue(seat, 'Chỗ này chưa được đưa vào phục vụ.', 404);
    const now = clock();
    const start = kind === 'walkin' ? now : body.starts;
    const end = kind === 'walkin' ? start + body.minutes * minute : body.ends;
    let userId = kind === 'online' ? actor.id : null;
    let guest = null;
    if (kind === 'walkin') {
      const code = clean(body.student_code).toUpperCase();
      if (code) {
        userId = get("SELECT id FROM users WHERE student_code=? AND enabled=1 AND role='student'", code)?.id;
        requireValue(userId, 'Không tìm thấy sinh viên theo mã đã nhập.', 404);
      } else {
        requireValue(settings().guests, 'Thư viện đang tắt lượt dành cho khách.');
        guest = clean(body.guest) || 'Khách thư viện';
      }
    }
    enforceSlot(start, end, now, kind);
    const room = get('SELECT capacity FROM rooms WHERE seat_id=?', seat.id);
    if (room && kind !== 'block') requireValue(integer(body.members, 1, room.capacity), 'Nhập số người trong sức chứa của phòng.');
    const status = { online: 'reserved', walkin: 'active', block: 'blocked' }[kind];
    try {
      sweep(now);
      extras.waiting();
      return transaction(() => {
        if (room && kind === 'online') enforceRoomLimit(userId, start, end, now);
        const id = run('INSERT INTO bookings(seat_id,user_id,guest,kind,status,starts,ends,created,checkin_deadline) VALUES(?,?,?,?,?,?,?,?,?)',
          seat.id, userId, guest, kind, status, start, end, now, kind === 'online' ? checkinDeadline(start) : null).lastInsertRowid;
        const result = get('SELECT * FROM bookings WHERE id=?', id);
        if (room && kind !== 'block') run('INSERT INTO room_groups VALUES(?,?)', id, body.members);
        if (kind === 'walkin') run('INSERT INTO visits VALUES(?,?)', id, now);
        audit(actor, id, kind, null, result);
        extras.bookingNotice(result, kind);
        return result;
      });
    } catch (error) {
      if (!error.message.includes('seat_overlap')) throw error;
      const suggestions = kind === 'block' ? [] : available({ starts: start, ends: end }).seats
        .filter(candidate => candidate.zone_id === seat.zone_id && candidate.status === 'free'
          && (room ? candidate.capacity >= body.members : !candidate.capacity))
        .slice(0, 4).map(candidate => candidate.id);
      throw new Problem(409, 'Chỗ vừa có thay đổi và không còn trống trong khung giờ này.', { suggestions });
    }
  }

  function editBooking(actor, id, body) {
    requireValue(actor, 'Đăng nhập để tiếp tục.', 401);
    const now = clock();
    sweep(now);
    return transaction(() => {
      const before = get('SELECT * FROM bookings WHERE id=?', id);
      requireValue(before && (staff(actor) || before.user_id === actor.id), 'Không tìm thấy lượt đặt.', 404);
      const { action } = body;
      const { status, kind, starts, ends } = before;
      const overdue = status === 'reserved' && before.checkin_deadline !== null && now >= before.checkin_deadline;
      const approved = Boolean(get('SELECT 1 FROM booking_approvals WHERE booking_id=?', id));
      const hold = get("SELECT id FROM waitlist WHERE booking_id=? AND state='offered'", id);
      requireValue(!hold || (staff(actor) && action === 'cancel'), 'Xác nhận hoặc hủy chỗ giữ từ danh sách chờ trước.', 409);
      requireValue(!overdue || ['cancel','cancel-no-show'].includes(action), 'Lượt đặt đã quá hạn check-in và đang chờ thủ thư xử lý.', 409);
      switch (action) {
        case 'reschedule':
          return rescheduleBooking(actor, before, body, now, approved);
        case 'cancel-no-show':
          requireValue(staff(actor), 'Chỉ thủ thư hoặc quản trị viên có thể hủy lượt quá hạn.', 403);
          requireValue(overdue, 'Lượt đặt đã được xử lý hoặc chưa quá hạn check-in.', 409);
          run("UPDATE bookings SET status='expired' WHERE id=?", id);
          break;
        case 'cancel':
          requireValue((status === 'reserved' && (staff(actor) || now < starts))
            || (status === 'blocked' && staff(actor)), 'Không thể hủy lượt này.');
          run('UPDATE bookings SET status=? WHERE id=?', overdue ? 'expired' : 'cancelled', id);
          if (hold) run("UPDATE waitlist SET state='cancelled' WHERE id=?", hold.id);
          break;
        case 'approve':
          requireValue(staff(actor), 'Chỉ thủ thư hoặc quản trị viên có thể duyệt nhận chỗ.', 403);
          requireValue(status === 'reserved' && !approved, 'Lượt đặt đã được xử lý hoặc đã quá hạn nhận chỗ.', 409);
          run('INSERT INTO booking_approvals VALUES(?,?)', id, now);
          break;
        case 'checkin':
          requireValue(staff(actor), 'Chỉ thủ thư hoặc quản trị viên có thể xác nhận sinh viên đã đến.', 403);
          requireValue(status === 'reserved' && approved, 'Lượt đặt phải được duyệt và còn hiệu lực.', 409);
          requireValue(now >= starts - earlyArrival && now < ends, 'Có thể xác nhận đã đến từ 10 phút trước giờ đặt đến hạn nhận chỗ.');
          run("UPDATE bookings SET status='active' WHERE id=?", id);
          run('INSERT INTO visits VALUES(?,?)', id, now);
          break;
        case 'deny':
          requireValue(staff(actor), 'Chỉ thủ thư hoặc quản trị viên có thể từ chối nhận chỗ.', 403);
          requireValue(status === 'reserved' && kind === 'online', 'Lượt này đã được xử lý.', 409);
          run("UPDATE bookings SET status='cancelled' WHERE id=?", id);
          break;
        case 'release':
          requireValue(status === 'active', 'Lượt này chưa được sử dụng hoặc đã kết thúc.');
          run("UPDATE bookings SET status='released',ends=? WHERE id=?", Math.max(starts + 1, now), id);
          break;
        case 'extend': {
          requireValue(status === 'active' || status === 'reserved', 'Không thể gia hạn lượt này.');
          const extra = body.minutes;
          const rule = settings();
          requireValue(integer(extra, rule.step_minutes, rule.max_minutes) && extra % rule.step_minutes === 0,
            'Thời lượng gia hạn không hợp lệ.');
          const nextEnd = ends + extra * minute;
          requireValue((nextEnd - (before.first_start ?? starts)) / minute <= rule.max_minutes && insideHours(starts, nextEnd),
            'Gia hạn vượt thời lượng tối đa hoặc giờ mở cửa.');
          if (kind === 'online' && get('SELECT 1 FROM room_groups WHERE booking_id=?', id)) {
            enforceRoomLimit(before.user_id, starts, nextEnd, now, id);
          }
          run('UPDATE bookings SET ends=? WHERE id=?', nextEnd, id);
          break;
        }
        case 'move': {
          requireValue(staff(actor), 'Chỉ thủ thư có thể chuyển chỗ.', 403);
          requireValue(status === 'active' || status === 'reserved', 'Lượt này không thể chuyển chỗ.');
          const target = liveSeat(clean(body.seat_id));
          requireValue(target && target.id !== before.seat_id, 'Chọn một chỗ khác đang phục vụ.');
          const group = get('SELECT members FROM room_groups WHERE booking_id=?', id);
          const room = get('SELECT capacity FROM rooms WHERE seat_id=?', target.id);
          requireValue(group ? room && room.capacity >= group.members : !room, 'Chọn chỗ cùng loại và đủ sức chứa.');
          if (status === 'active' && now > starts) {
            // Clip the original row and create the replacement within the same write transaction.
            // If the replacement conflicts, rollback restores the original booking and seat.
            run("UPDATE bookings SET status='released',ends=? WHERE id=?", now, id);
            const replacement = run(`INSERT INTO bookings(seat_id,user_id,guest,kind,status,starts,ends,created,first_start,checkin_deadline)
              VALUES(?,?,?,?,?,?,?,?,?,?)`, target.id, before.user_id, before.guest, kind, status, now, ends, before.created,
            before.first_start ?? starts, before.checkin_deadline).lastInsertRowid;
            const moved = get('SELECT * FROM bookings WHERE id=?', replacement);
            run('INSERT INTO visits VALUES(?,?)', replacement, now);
            if (group) run('INSERT INTO room_groups VALUES(?,?)', replacement, group.members);
            audit(actor, id, action, before, moved);
            extras.bookingNotice(moved, action, id, before.seat_id + ' → ' + moved.seat_id);
            return moved;
          }
          run('UPDATE bookings SET seat_id=? WHERE id=?', target.id, id);
          break;
        }
        default: throw new Problem(400, 'Thao tác không hợp lệ.');
      }
      const after = get('SELECT * FROM bookings WHERE id=?', id);
      audit(actor, id, action, before, after);
      if (staff(actor) && ['cancel','cancel-no-show','move','approve','checkin','deny'].includes(action)) {
        const event = action === 'approve' ? get("SELECT MAX(id) AS id FROM audit WHERE booking_id=? AND action='reschedule-time'", id).id : null;
        extras.bookingNotice(after, overdue ? 'cancel-no-show' : action, id, '', event);
      }
      return { ...after, approved: approved || action === 'approve' };
    });
  }

  function roomMaintenance(actor, body) {
    requireValue(staff(actor), 'Chỉ nhân viên được xử lý bảo trì phòng.', 403);
    const seatId = clean(body.seat_id).toUpperCase();
    requireValue(liveSeat(seatId) && get('SELECT 1 FROM rooms WHERE seat_id=?', seatId), 'Chọn phòng nhóm đang phục vụ.', 404);
    const now = clock();
    const { starts, ends, preview } = body;
    enforceSlot(starts, ends, now, 'block');
    const reason = clean(body.reason, 300);
    if (!preview) requireValue(reason, 'Nhập lý do bảo trì.');
    sweep(now);
    return transaction(() => {
      requireValue(!get("SELECT 1 FROM bookings WHERE seat_id=? AND status='blocked' AND starts<? AND ends>?", seatId, ends, starts),
        'Phòng đã có khoảng tạm ngưng trùng với khung này.', 409);
      const affected = all(`SELECT b.*,u.name,g.members,
        EXISTS(SELECT 1 FROM waitlist w WHERE w.booking_id=b.id AND w.state='offered') AS held
        FROM bookings b LEFT JOIN users u ON u.id=b.user_id LEFT JOIN room_groups g ON g.booking_id=b.id
        WHERE b.seat_id=? AND b.status IN ('reserved','active') AND b.starts<? AND b.ends>? ORDER BY b.starts,b.id`,
      seatId, ends, starts).map(item => ({
        ...item,
        alternatives: item.status === 'reserved' && !item.held && insideHours(item.starts, item.ends)
          ? all(`SELECT s.id,r.capacity FROM rooms r JOIN seats s ON s.id=r.seat_id JOIN zones z ON z.id=s.zone_id
            WHERE s.published=1 AND z.floor_id=? AND s.id<>? AND r.capacity>=?
            AND NOT EXISTS(SELECT 1 FROM bookings t WHERE t.seat_id=s.id AND ${busy} AND t.starts<? AND t.ends>?)
            ORDER BY r.capacity,s.id`, floorId(), seatId, item.members, item.ends, item.starts)
          : []
      }));
      if (preview) return { affected: affected.map(({ id, name, guest, starts, ends, status, members, alternatives }) =>
        ({ id, name, guest, starts, ends, status, members, alternatives })) };
      requireValue(!affected.some(item => item.status === 'active'), 'Kết thúc lượt đang sử dụng trước khi tạm ngưng phòng.', 409);
      const decisions = body.decisions || {};
      requireValue(Object.keys(decisions).length === affected.length && affected.every(item =>
        decisions[item.id] === 'cancel' || item.alternatives.some(other => other.id === decisions[item.id])),
      'Danh sách lượt đặt hoặc phòng thay thế đã đổi. Hãy xem lại các lượt bị ảnh hưởng.', 409);

      for (const item of affected) {
        const target = decisions[item.id];
        const cancel = target === 'cancel';
        if (cancel) {
          run("UPDATE bookings SET status='cancelled' WHERE id=?", item.id);
          if (item.held) run("UPDATE waitlist SET state='cancelled' WHERE booking_id=? AND state='offered'", item.id);
        } else run('UPDATE bookings SET seat_id=? WHERE id=?', target, item.id);
        const action = cancel ? 'maintenance-cancel' : 'maintenance-move';
        const after = get('SELECT * FROM bookings WHERE id=?', item.id);
        const { alternatives, name, members, held, ...before } = item;
        const event = audit(actor, item.id, action, before, { ...after, reason });
        extras.bookingNotice(after, action, item.id, cancel ? reason : 'Từ ' + seatId + ' · ' + reason, event);
      }
      const id = run("INSERT INTO bookings(seat_id,kind,status,starts,ends,created) VALUES(?,'block','blocked',?,?,?)",
        seatId, starts, ends, now).lastInsertRowid;
      run('INSERT INTO room_maintenance VALUES(?,?)', id, reason);
      audit(actor, id, 'maintenance', null, { ...get('SELECT * FROM bookings WHERE id=?', id), reason });
      return { id, processed: affected.length };
    });
  }

  function admin(actor, type, body) {
    requireValue(actor?.role === 'admin' || (staff(actor) && type === 'seat'), 'Bạn không có quyền quản lý mục này.', 403);
    return transaction(() => {
      let id;
      const name = clean(body.name);
      switch (type) {
        case 'rules': {
          const values = policyFields.map(key => body[key]);
          const [advance, min, max, step, grace, guests] = values;
          requireValue(integer(advance, 0, 90) && integer(step, 5, 120) && 1_440 % step === 0
            && integer(min, step, 720) && integer(max, min, 720) && min % step === 0 && max % step === 0
            && integer(grace, 1, 120) && integer(guests, 0, 1), 'Quy định đặt chỗ không hợp lệ.');
          requireValue(grace < min, 'Hạn check-in phải ngắn hơn thời lượng đặt tối thiểu.');
          run('UPDATE rules SET advance_days=?,min_minutes=?,max_minutes=?,step_minutes=?,grace_minutes=?,guests=? WHERE id=1', ...values);
          break;
        }
        case 'hours':
          requireValue(integer(body.day, 0, 6), 'Ngày trong tuần không hợp lệ.');
          if (body.closed) run('DELETE FROM hours WHERE day=?', body.day);
          else {
            requireValue(integer(body.opens, 0, 1439) && integer(body.closes, body.opens + 1, 1440), 'Giờ mở và đóng cửa không hợp lệ.');
            run('INSERT INTO hours VALUES(?,?,?) ON CONFLICT(day) DO UPDATE SET opens=excluded.opens,closes=excluded.closes',
              body.day, body.opens, body.closes);
          }
          break;
        case 'holiday':
          requireValue(validDate(body.date), 'Ngày nghỉ không hợp lệ.');
          if (body.remove) run('DELETE FROM holidays WHERE date=?', body.date);
          else {
            requireValue(name, 'Nhập tên ngày nghỉ.');
            run('INSERT OR REPLACE INTO holidays VALUES(?,?)', body.date, name);
          }
          break;
        case 'floor':
          requireValue(body.id === floorId() && name, 'Thư viện chỉ quản lý một tầng.');
          run('UPDATE floors SET name=? WHERE id=?', name, body.id);
          break;
        case 'zone': {
          const floor = floorId();
          requireValue(name && ['quiet', 'group'].includes(body.kind) && (body.floor_id == null || body.floor_id === floor),
            'Nhập tên khu và loại khu trên tầng đang phục vụ.');
          if (body.id) {
            const updated = run('UPDATE zones SET name=?,kind=? WHERE id=? AND floor_id=?', name, body.kind, body.id, floor);
            requireValue(updated.changes, 'Khu vực không tồn tại trên tầng đang phục vụ.', 404);
          } else id = run('INSERT INTO zones(floor_id,name,kind) VALUES(?,?,?)', floor, name, body.kind).lastInsertRowid;
          break;
        }
        case 'seat': {
          const code = clean(body.id, 24).toUpperCase();
          requireValue(/^[A-Z0-9]+(?:-[A-Z0-9]+)+$/.test(code) && integer(body.x, 0, 11)
            && integer(body.y, 0, 11) && integer(body.zone_id, 1, 1_000_000), 'Mã ghế, khu hoặc vị trí không hợp lệ.');
          const zone = get('SELECT kind FROM zones WHERE id=? AND floor_id=?', body.zone_id, floorId());
          requireValue(zone, 'Khu vực không tồn tại trên tầng đang phục vụ.', 404);
          const existing = get('SELECT s.photo,s.published,z.floor_id FROM seats s JOIN zones z ON z.id=s.zone_id WHERE s.id=?', code);
          requireValue(!existing || existing.floor_id === floorId(), 'Mã ghế đã được dùng trong lịch sử ở tầng khác.', 409);
          const capacity = body.capacity ?? 0;
          requireValue(capacity === 0 || (integer(capacity, 2, 50) && zone.kind === 'group'),
            'Phòng nhóm cần thuộc khu học nhóm và có sức chứa từ 2 đến 50 người.');
          if (!capacity && flag(body.published) && get('SELECT 1 FROM floor_layouts WHERE floor_id=?', floorId())) {
            requireValue(!get(`SELECT 1 FROM seats s JOIN zones z ON z.id=s.zone_id
              LEFT JOIN rooms r ON r.seat_id=s.id WHERE z.floor_id=? AND s.id<>? AND s.published=1
              AND s.x=? AND s.y=? AND r.seat_id IS NULL`, floorId(), code, body.x, body.y),
            'Vị trí trên sơ đồ đã có ghế khác.', 409);
          }
          const previousRoom = get('SELECT capacity FROM rooms WHERE seat_id=?', code);
          if ((Boolean(previousRoom) !== Boolean(capacity) || (previousRoom && capacity < previousRoom.capacity)) && existing) {
            requireValue(!get(`SELECT id FROM bookings WHERE seat_id=? AND ends>? AND ${busy} LIMIT 1`, code, clock()),
              'Xử lý các lượt hiện có trước khi đổi loại chỗ hoặc giảm sức chứa.');
          }
          if (flag(body.published)) {
            requireValue(existing?.photo?.startsWith('/media/') || existing?.published,
              'Tải ảnh thật của chỗ ngồi trước khi đưa vào phục vụ.');
          }
          if (!flag(body.published) && existing?.published) {
            requireValue(!get(`SELECT id FROM bookings WHERE seat_id=? AND ends>? AND ${busy} LIMIT 1`, code, clock()),
              'Chỗ còn lượt sử dụng hoặc khung tạm ngưng. Xử lý các lượt này trước khi ẩn chỗ.');
          }
          run(`INSERT INTO seats VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET zone_id=excluded.zone_id,
            x=excluded.x,y=excluded.y,published=excluded.published`,
          code, body.zone_id, body.x, body.y, 0, 0, 0, existing?.photo || null, flag(body.published));
          if (capacity) run(`INSERT INTO rooms VALUES(?,?,?,?) ON CONFLICT(seat_id) DO UPDATE SET
            capacity=excluded.capacity,board=excluded.board,screen=excluded.screen`, code, capacity, flag(body.board), flag(body.screen));
          else run('DELETE FROM rooms WHERE seat_id=?', code);
          break;
        }
        case 'account': {
          requireValue(['student', 'staff', 'admin'].includes(body.role), 'Chọn vai trò hợp lệ.');
          if (body.id) {
            requireValue(integer(body.id, 1, Number.MAX_SAFE_INTEGER) && body.id !== actor.id, 'Không thể sửa trạng thái tài khoản đang đăng nhập.');
            run('UPDATE users SET enabled=?,role=? WHERE id=?', flag(body.enabled), body.role, body.id);
            run('DELETE FROM sessions WHERE user_id=?', body.id);
          } else {
            const code = clean(body.student_code).toUpperCase();
            requireValue(body.role !== 'student' || code, 'Nhập mã số sinh viên.');
            saveUser(clean(body.email, 160).toLowerCase(), name, code || null, body.role, clean(body.password, 256));
          }
          break;
        }
        default: throw new Problem(404, 'Không tìm thấy mục quản trị.');
      }
      change();
      return { id };
    });
  }

  function upload(actor, target, id, mime, content) {
    requireValue(staff(actor), 'Chỉ nhân viên có quyền tải ảnh.', 403);
    const png = mime === 'image/png' && content.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
    const jpeg = mime === 'image/jpeg' && content.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'));
    const webp = mime === 'image/webp' && content.toString('ascii', 0, 4) === 'RIFF' && content.toString('ascii', 8, 12) === 'WEBP';
    requireValue(png || jpeg || webp, 'Chọn ảnh PNG, JPEG hoặc WebP hợp lệ.');
    requireValue(['seat','zone'].includes(target), 'Chọn chỗ hoặc khu vực cần thay ảnh.');
    const table = target === 'seat' ? 'seats' : 'zones';
    return transaction(() => {
      const item = target === 'seat'
        ? get('SELECT s.photo FROM seats s JOIN zones z ON z.id=s.zone_id WHERE s.id=? AND z.floor_id=?', id, floorId())
        : get('SELECT photo FROM zones WHERE id=? AND floor_id=?', id, floorId());
      requireValue(item, 'Lưu chỗ hoặc khu vực trước khi tải ảnh.', 404);
      const file = randomBytes(16).toString('hex');
      const photo = '/media/' + file;
      run('INSERT INTO photos VALUES(?,?,?)', file, mime, content);
      run(`UPDATE ${table} SET photo=? WHERE id=?`, photo, id);
      if (item.photo?.startsWith('/media/')) run('DELETE FROM photos WHERE id=?', item.photo.slice(7));
      change();
      return { photo };
    });
  }

  function catalog() {
    return {
      floors: all('SELECT * FROM floors WHERE id=?', floorId()),
      roomLayout: Boolean(get('SELECT 1 FROM floor_layouts WHERE floor_id=?', floorId())),
      zones: all('SELECT * FROM zones WHERE floor_id=? ORDER BY id', floorId()),
      rules: settings(),
      hours: all('SELECT * FROM hours ORDER BY day'),
      holidays: all('SELECT * FROM holidays ORDER BY date'),
      now: clock(), demo
    };
  }

  function history(actor, date, mine) {
    requireValue(actor, 'Đăng nhập để xem lịch.', 401);
    const now = clock();
    const decisions = `(SELECT reason FROM room_maintenance m WHERE m.booking_id=b.id) AS maintenance_reason,
      EXISTS(SELECT 1 FROM audit a WHERE a.booking_id=b.id AND a.action='deny') AS denied,
      EXISTS(SELECT 1 FROM booking_approvals p WHERE p.booking_id=b.id) AS approved,
      COALESCE(b.status='reserved' AND b.checkin_deadline<=? AND b.ends>?, 0) AS overdue`;
    if (mine) {
      return all(`SELECT b.*,z.floor_id,z.name AS zone_name,g.members,${decisions} FROM bookings b JOIN seats s ON s.id=b.seat_id
        JOIN zones z ON z.id=s.zone_id LEFT JOIN room_groups g ON g.booking_id=b.id WHERE b.user_id=?
        AND NOT EXISTS(SELECT 1 FROM waitlist WHERE booking_id=b.id AND state IN ('offered','expired','cancelled'))
        ORDER BY starts DESC LIMIT 150`, now, now, actor.id);
    }
    requireValue(staff(actor), 'Bạn không có quyền xem lịch điều phối.', 403);
    requireValue(validDate(date), 'Ngày xem lịch không hợp lệ.');
    return all(`SELECT b.*,z.floor_id,z.name AS zone_name,u.name,u.student_code,u.email,g.members,${decisions},
      EXISTS(SELECT 1 FROM waitlist w WHERE w.booking_id=b.id AND w.state='offered') AS awaiting_claim
      FROM bookings b JOIN seats s ON s.id=b.seat_id
      JOIN zones z ON z.id=s.zone_id LEFT JOIN users u ON u.id=b.user_id
      LEFT JOIN room_groups g ON g.booking_id=b.id
      WHERE b.starts<? AND b.ends>? ORDER BY starts`, now, now, dayStart(date) + day, dayStart(date));
  }

  function dispatchQueue(actor) {
    requireValue(staff(actor), 'Chỉ nhân viên có quyền xem hàng đợi tại quầy.', 403);
    const now = clock();
    return all(`SELECT b.id,b.seat_id,b.starts,b.ends,b.checkin_deadline,u.name,u.student_code,
      CASE WHEN b.checkin_deadline<=? THEN 'overdue'
        WHEN p.booking_id IS NULL THEN 'pending' ELSE 'due' END AS queue_group
      FROM bookings b JOIN users u ON u.id=b.user_id
      LEFT JOIN booking_approvals p ON p.booking_id=b.id
      WHERE b.kind='online' AND b.status='reserved' AND b.checkin_deadline IS NOT NULL AND b.ends>?
      AND (b.checkin_deadline<=? OR p.booking_id IS NULL OR b.starts<=?)
      AND NOT EXISTS(SELECT 1 FROM waitlist w WHERE w.booking_id=b.id AND w.state='offered')
      ORDER BY b.checkin_deadline,b.id`, now, now, now, now + earlyArrival);
  }

  function adminData(actor) {
    requireValue(staff(actor), 'Chỉ nhân viên có quyền quản lý chỗ ngồi.', 403);
    return {
      seats: all(`SELECT s.*,r.capacity,r.board,r.screen FROM seats s JOIN zones z ON z.id=s.zone_id
        LEFT JOIN rooms r ON r.seat_id=s.id WHERE z.floor_id=? ORDER BY s.id`, floorId()),
      users: actor.role === 'admin' ? all('SELECT id,name,email,role,enabled,student_code FROM users ORDER BY id') : [],
      audit: actor.role === 'admin' ? all(`SELECT a.id,a.booking_id,a.action,a.at,a.before_state,a.after_state,u.name FROM audit a
        JOIN users u ON u.id=a.actor ORDER BY a.id DESC LIMIT 100`) : []
    };
  }

  function findStudent(actor, code) {
    requireValue(staff(actor), 'Chỉ nhân viên có quyền tra cứu sinh viên.', 403);
    const result = get("SELECT name,student_code FROM users WHERE student_code=? AND role='student' AND enabled=1", clean(code).toUpperCase());
    requireValue(result, 'Không tìm thấy sinh viên theo mã đã nhập.', 404);
    return result;
  }

  function seatQR(actor, seatId) {
    requireValue(staff(actor), 'Chỉ nhân viên có quyền in mã check-in.', 403);
    requireValue(liveSeat(seatId), 'Chỗ chưa được đưa vào phục vụ.', 404);
    return transaction(() => {
      run('INSERT OR IGNORE INTO seat_qr VALUES(?,?)', seatId, randomBytes(20).toString('hex'));
      return get('SELECT token FROM seat_qr WHERE seat_id=?', seatId).token;
    });
  }

  return { db, demo, login, register, viewer, updateProfile, changePassword, sweep, available, booking, editBooking, admin, upload, catalog, history, adminData,
    findStudent, seatQR, dispatchQueue, roomMaintenance, extras,
    photo: id => get('SELECT mime,content FROM photos WHERE id=?', id),
    logout: token => run('DELETE FROM sessions WHERE token=?', token),
    revision: () => get('SELECT value FROM revision WHERE id=1').value
  };
}
