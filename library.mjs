import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { addExtras } from './extras.mjs';
import { equipmentService } from './equipment.mjs';

const minute = 60_000;
const earlyArrival = 10 * minute;
const staffResponseTime = 5 * minute;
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
const staff = user => user && ['staff','admin'].includes(user.role);

export function openLibrary(path, { demo = false, demoPassword, adminEmail, adminPassword, clock = Date.now } = {}) {
  if (demo) requireValue(typeof demoPassword === 'string' && /^[0-9]{8,256}$/.test(demoPassword),
    'Chế độ demo cần mật khẩu riêng gồm ít nhất 8 chữ số.');
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;');
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  // SQLite cannot alter a CHECK constraint. Rebuild users once, preserving IDs and
  // every reference from sessions, bookings, notifications and audit records.
  if (!db.prepare("SELECT sql FROM sqlite_schema WHERE name='users'").get().sql.includes("'technical'")) {
    db.exec('PRAGMA foreign_keys=OFF');
    try {
      db.exec(`BEGIN IMMEDIATE;
        CREATE TABLE users_with_technical (
          id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
          student_code TEXT UNIQUE,
          role TEXT NOT NULL CHECK(role IN ('student','staff','admin','technical')),
          password TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1
        );
        INSERT INTO users_with_technical SELECT * FROM users;
        DROP TABLE users;
        ALTER TABLE users_with_technical RENAME TO users;
        COMMIT;`);
      if (db.prepare('PRAGMA foreign_key_check').get()) throw new Error('User role migration broke a reference.');
    } finally { db.exec('PRAGMA foreign_keys=ON'); }
  }
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const settings = () => get('SELECT * FROM rules WHERE id=1');
  const checkinDeadline = starts => starts + settings().grace_minutes * minute;
  const change = () => run('UPDATE revision SET value=value+1 WHERE id=1');
  const floorId = () => get('SELECT MIN(id) AS id FROM floors').id;
  const liveSeat = id => get(`SELECT s.* FROM seats s JOIN zones z ON z.id=s.zone_id
    WHERE s.id=? AND s.published=1 AND z.floor_id=?
    AND EXISTS(SELECT 1 FROM space_zones sz JOIN study_spaces sp ON sp.id=sz.space_id WHERE sz.zone_id=z.id AND sp.enabled=1)
    AND NOT EXISTS(SELECT 1 FROM rooms r WHERE r.seat_id=s.id)`, id, floorId());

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
    enforceSlot, opening, settings, checkinDeadline, floorId, liveSeat });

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

  function retireGroupRooms(now) {
    for (const booking of all(`SELECT b.* FROM bookings b JOIN rooms r ON r.seat_id=b.seat_id
      WHERE b.status IN ('reserved','active','blocked')`)) {
      const ended = booking.ends <= now;
      const status = ended ? (booking.status === 'reserved' ? 'expired' : 'completed')
        : booking.status === 'active' && now > booking.starts ? 'released' : 'cancelled';
      const ends = status === 'released' ? now : booking.ends;
      run('UPDATE bookings SET status=?,ends=? WHERE id=?', status, ends, booking.id);
      if (!ended && !get("SELECT 1 FROM waitlist WHERE booking_id=? AND state='offered'", booking.id)) {
        extras.bookingNotice(booking, 'room-retired');
      }
    }
    for (const item of all("SELECT * FROM waitlist WHERE room_id IS NOT NULL AND state IN ('waiting','offered')")) {
      run("UPDATE waitlist SET state='cancelled' WHERE id=?", item.id);
      extras.waitNotice(item, 'room-retired', 'Đã kết thúc chờ phòng nhóm',
        'Thư viện chuyển sang đặt ghế cá nhân. Vui lòng chọn ghế trên sơ đồ.');
    }
    const hidden = run('UPDATE seats SET published=0 WHERE published=1 AND id IN (SELECT seat_id FROM rooms)');
    if (hidden.changes) change();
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
    retireGroupRooms(clock());
    run("INSERT OR IGNORE INTO study_spaces VALUES(501,'Phòng 501','library',1)");
    run("INSERT OR IGNORE INTO study_spaces VALUES(512,'Phòng căn tin 512','canteen',1)");
    for (const zone of all('SELECT id FROM zones WHERE floor_id=?', floorId()))
      run("INSERT OR IGNORE INTO space_zones VALUES(?,501)",zone.id);
    const canteenZone = get("SELECT zone_id FROM space_zones WHERE space_id=512 LIMIT 1")?.zone_id
      ?? run("INSERT INTO zones(floor_id,name,kind) VALUES(?,?,?)", floorId(), 'Phòng căn tin 512', 'group').lastInsertRowid;
    run("INSERT OR IGNORE INTO space_zones VALUES(?,512)", canteenZone);
    if (!get('SELECT 1 FROM seats WHERE zone_id=? LIMIT 1', canteenZone)) {
      const put = db.prepare('INSERT INTO seats VALUES(?,?,?,?,0,0,0,NULL,1)');
      for (let x=0; x<11; x++) put.run('T1-512-W' + String(x+1).padStart(2,'0'),canteenZone,x,0);
      for (let table=0; table<6; table++) {
        const left=(table%3)*4, top=3+Math.floor(table/3)*3;
        for (let place=0; place<4; place++)
          put.run('T1-512-T' + String(table+1).padStart(2,'0') + '-' + (place+1),
            canteenZone,left+place%2,top+Math.floor(place/2));
      }
    }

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
    if (demo) {
      const accounts = [
        ['sinhvien@thu-vien.example', 'Nguyễn Minh Anh', 'SV001', 'student'],
        ['sinhvien2@thu-vien.example', 'Trần Gia Huy', 'SV002', 'student'],
        ['thuthu@thu-vien.example', 'Lê Thu Hà', null, 'staff'],
        ['admin@thu-vien.example', 'Quản trị thư viện', null, 'admin'],
        ['kythuat@thu-vien.example', 'Nhân viên phòng kỹ thuật', null, 'technical']
      ];
      for (const [email, name, code, role] of accounts) {
        const existing = get('SELECT id,password FROM users WHERE email=?', email);
        if (!existing) insertUser(email, name, code, role, demoPassword);
        else if (!matchesPassword(demoPassword, existing.password)) {
          run('UPDATE users SET password=? WHERE id=?', hashPassword(demoPassword), existing.id);
          run('DELETE FROM sessions WHERE user_id=?', existing.id);
        }
      }
    }
    if (!demo && adminEmail && !get('SELECT id FROM users WHERE role=?', 'admin')) {
      saveUser(adminEmail.toLowerCase().trim(), 'Quản trị thư viện', null, 'admin', adminPassword || '');
    }
  });

  const equipment = equipmentService(db,{clock,enforceSlot,change,demo});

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

  function resetPassword(email, password, confirmation) {
    return transaction(() => {
      const user = get('SELECT id,role FROM users WHERE email=? AND enabled=1', clean(email, 160).toLowerCase());
      requireValue(user, 'Yêu cầu không hợp lệ.', 400);
      if (user.role === 'student') validateStudentPassword(password, confirmation);
      else {
        requireValue(typeof password === 'string' && password.length >= 10 && password.length <= 256,
          'Mật khẩu mới phải có từ 10 đến 256 ký tự.');
        requireValue(password === confirmation, 'Mật khẩu nhập lại chưa khớp.');
      }
      run('UPDATE users SET password=? WHERE id=?', hashPassword(password), user.id);
      run('DELETE FROM sessions WHERE user_id=?', user.id);
      change();
      return { ok: true };
    });
  }

  function resetAccount(email) {
    return get('SELECT email,role FROM users WHERE email=? AND enabled=1', clean(email, 160).toLowerCase());
  }

  function sweep(now = clock()) {
    transaction(() => {
      const missed = all(`UPDATE bookings SET status='expired'
        WHERE kind='online' AND status='reserved' AND MIN(checkin_deadline+?,ends)<=?
        AND NOT EXISTS(SELECT 1 FROM waitlist w WHERE w.booking_id=bookings.id AND w.state='offered')
        RETURNING id,user_id,seat_id,starts`, staffResponseTime, now);
      for (const booking of missed) extras.autoReleaseNotice(booking);
      run(`UPDATE bookings SET status=CASE status WHEN 'reserved' THEN 'expired' ELSE 'completed' END
         WHERE status IN ('reserved','active','blocked') AND ends<=?`, now);
      extras.alertOverdue(now, staffResponseTime);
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
    const seats = all(`SELECT s.*,z.floor_id,sp.id AS space_id FROM seats s JOIN zones z ON z.id=s.zone_id
      JOIN space_zones sz ON sz.zone_id=z.id JOIN study_spaces sp ON sp.id=sz.space_id
      WHERE s.published=1 AND z.floor_id=? AND sp.enabled=1
      AND (? IS NULL OR sp.id=?) AND NOT EXISTS(SELECT 1 FROM rooms r WHERE r.seat_id=s.id)
      ORDER BY s.y,s.x,s.id`, floorId(), params.space_id ?? 501, params.space_id ?? 501);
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

    const starts = body.starts;
    const ends = starts + (before.ends - before.starts);
    const timeChanged = starts !== before.starts;
    requireValue(timeChanged || target.id !== before.seat_id, 'Chọn ghế hoặc giờ khác.');
    if (timeChanged) {
      enforceSlot(starts, ends, now, 'online');
      requireValue(starts > now, 'Chọn giờ bắt đầu sau thời điểm hiện tại.');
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
    requireValue(actor.role !== 'technical','Phòng kỹ thuật không có quyền đặt chỗ ngồi.',403);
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
    requireValue(body.members == null || body.members === 0 || body.members === 1, 'Mỗi lượt chỉ đặt một ghế cá nhân.');
    const status = { online: 'reserved', walkin: 'active', block: 'blocked' }[kind];
    try {
      sweep(now);
      extras.waiting();
      return transaction(() => {
        const id = run('INSERT INTO bookings(seat_id,user_id,guest,kind,status,starts,ends,created,checkin_deadline) VALUES(?,?,?,?,?,?,?,?,?)',
          seat.id, userId, guest, kind, status, start, end, now, kind === 'online' ? checkinDeadline(start) : null).lastInsertRowid;
        const result = get('SELECT * FROM bookings WHERE id=?', id);
        if (kind === 'walkin') run('INSERT INTO visits VALUES(?,?)', id, now);
        audit(actor, id, kind, null, result);
        extras.bookingNotice(result, kind);
        return result;
      });
    } catch (error) {
      if (!error.message.includes('seat_overlap')) throw error;
      const suggestions = kind === 'block' ? [] : available({ starts: start, ends: end }).seats
        .filter(candidate => candidate.zone_id === seat.zone_id && candidate.status === 'free')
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
          run('UPDATE bookings SET ends=? WHERE id=?', nextEnd, id);
          break;
        }
        case 'move': {
          requireValue(staff(actor), 'Chỉ thủ thư có thể chuyển chỗ.', 403);
          requireValue(status === 'active' || status === 'reserved', 'Lượt này không thể chuyển chỗ.');
          const target = liveSeat(clean(body.seat_id));
          requireValue(target && target.id !== before.seat_id, 'Chọn một chỗ khác đang phục vụ.');
          if (status === 'active' && now > starts) {
            // Clip the original row and create the replacement within the same write transaction.
            // If the replacement conflicts, rollback restores the original booking and seat.
            run("UPDATE bookings SET status='released',ends=? WHERE id=?", now, id);
            const replacement = run(`INSERT INTO bookings(seat_id,user_id,guest,kind,status,starts,ends,created,first_start,checkin_deadline)
              VALUES(?,?,?,?,?,?,?,?,?,?)`, target.id, before.user_id, before.guest, kind, status, now, ends, before.created,
            before.first_start ?? starts, before.checkin_deadline).lastInsertRowid;
            const moved = get('SELECT * FROM bookings WHERE id=?', replacement);
            run('INSERT INTO visits VALUES(?,?)', replacement, now);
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

  function blockSpace(actor, body) {
    requireValue(staff(actor),'Chỉ nhân viên được tạm ngưng phòng.',403);
    const space=get('SELECT * FROM study_spaces WHERE id=?',body.space_id);
    requireValue(space,'Không tìm thấy phòng.',404);
    const now=clock();
    enforceSlot(body.starts,body.ends,now,'block');
    return transaction(() => {
      const seats=all(`SELECT s.id FROM seats s JOIN space_zones sz ON sz.zone_id=s.zone_id
        WHERE sz.space_id=? AND s.published=1 AND NOT EXISTS(SELECT 1 FROM rooms r WHERE r.seat_id=s.id)`,
        space.id);
      requireValue(seats.length,'Phòng chưa có ghế phục vụ.',409);
      const ids=seats.map(seat=>seat.id);
      const affected=all(`SELECT b.* FROM bookings b JOIN seats s ON s.id=b.seat_id
        JOIN space_zones sz ON sz.zone_id=s.zone_id WHERE sz.space_id=?
        AND b.status IN ('reserved','active','blocked') AND b.starts<? AND b.ends>?
        ORDER BY b.starts,b.id`,space.id,body.ends,body.starts);
      requireValue(!affected.some(item=>item.status==='blocked'),
        'Phòng đã có ghế tạm ngưng trong khung này.',409);
      const options=all(`SELECT s.id FROM seats s JOIN space_zones sz ON sz.zone_id=s.zone_id
        JOIN study_spaces sp ON sp.id=sz.space_id WHERE sz.space_id<>? AND sp.enabled=1 AND s.published=1
        AND NOT EXISTS(SELECT 1 FROM rooms r WHERE r.seat_id=s.id) ORDER BY s.id`,space.id);
      const preview=affected.map(item=>({...item,alternatives: item.status==='reserved'
        ? options.filter(other=>!get(`SELECT 1 FROM bookings WHERE seat_id=? AND ${busy} AND starts<? AND ends>?`,
          other.id,item.ends,item.starts)).map(other=>other.id) : []}));
      if (body.preview) return {affected:preview};
      requireValue(!affected.some(item=>item.status==='active'),
        'Kết thúc lượt đang sử dụng trước khi tạm ngưng phòng.',409);
      const decisions=body.decisions||{};
      requireValue(Object.keys(decisions).length===affected.length,'Danh sách lượt đặt đã đổi. Hãy xem lại.',409);
      for (const item of preview) {
        const choice=decisions[item.id];
        requireValue(choice && choice.seat_id===item.seat_id && choice.starts===item.starts
          && choice.ends===item.ends && (choice.action==='cancel'
          || item.alternatives.includes(choice.action)),'Lịch hoặc phương án đã đổi. Hãy xem lại.',409);
        if (choice.action==='cancel') {
          run("UPDATE bookings SET status='cancelled' WHERE id=?",item.id);
          run("UPDATE waitlist SET state='cancelled' WHERE booking_id=? AND state='offered'",item.id);
        } else run('UPDATE bookings SET seat_id=? WHERE id=?',choice.action,item.id);
        const after=get('SELECT * FROM bookings WHERE id=?',item.id);
        audit(actor,item.id,'space-maintenance',item,after);
        extras.bookingNotice(after,choice.action==='cancel'?'cancel':'move',item.id,
          'Phòng '+space.name+' tạm ngưng. '+clean(body.reason,300));
      }
      for (const seat of ids) run("INSERT INTO bookings(seat_id,kind,status,starts,ends,created) VALUES(?,'block','blocked',?,?,?)",
        seat,body.starts,body.ends,now);
      change();
      return {processed:affected.length,blocked:ids.length};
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
        case 'space': {
          const space = get('SELECT * FROM study_spaces WHERE id=?', body.id);
          requireValue(space && name && ['library','canteen','grid'].includes(body.layout), 'Phòng không hợp lệ.', 404);
          if (!flag(body.enabled)) requireValue(!get(`SELECT 1 FROM bookings b JOIN seats s ON s.id=b.seat_id
            JOIN space_zones sz ON sz.zone_id=s.zone_id WHERE sz.space_id=? AND b.ends>? AND ${busy}`, body.id, clock()),
            'Phòng còn lượt đặt hiệu lực.', 409);
          run('UPDATE study_spaces SET name=?,layout=?,enabled=? WHERE id=?', name, body.layout, flag(body.enabled), body.id);
          break;
        }
        case 'zone': {
          const floor = floorId();
          requireValue(get('SELECT id FROM study_spaces WHERE id=?', body.space_id), 'Chọn phòng hợp lệ.');
          requireValue(name && ['quiet', 'group'].includes(body.kind) && (body.floor_id == null || body.floor_id === floor),
            'Nhập tên khu và loại khu trên tầng đang phục vụ.');
          if (body.id) {
            const updated = run('UPDATE zones SET name=?,kind=? WHERE id=? AND floor_id=?', name, body.kind, body.id, floor);
            requireValue(updated.changes, 'Khu vực không tồn tại trên tầng đang phục vụ.', 404);
            requireValue(!get(`SELECT 1 FROM bookings b JOIN seats s ON s.id=b.seat_id WHERE s.zone_id=?
              AND b.ends>? AND ${busy}`, body.id, clock()) ||
              get('SELECT space_id FROM space_zones WHERE zone_id=?',body.id).space_id===body.space_id,
              'Xử lý các lượt đặt trước khi chuyển khu sang phòng khác.',409);
            run('UPDATE space_zones SET space_id=? WHERE zone_id=?',body.space_id,body.id);
          } else {
            id = run('INSERT INTO zones(floor_id,name,kind) VALUES(?,?,?)', floor, name, body.kind).lastInsertRowid;
            run('INSERT INTO space_zones VALUES(?,?)',id,body.space_id);
          }
          break;
        }
        case 'seat': {
          const code = clean(body.id, 24).toUpperCase();
          requireValue(/^[A-Z0-9]+(?:-[A-Z0-9]+)+$/.test(code) && integer(body.x, 0, 11)
            && integer(body.y, 0, 11) && integer(body.zone_id, 1, 1_000_000), 'Mã ghế, khu hoặc vị trí không hợp lệ.');
          const zone = get('SELECT z.kind,sz.space_id FROM zones z JOIN space_zones sz ON sz.zone_id=z.id WHERE z.id=? AND z.floor_id=?', body.zone_id, floorId());
          requireValue(zone, 'Khu vực không tồn tại trên tầng đang phục vụ.', 404);
          const existing = get('SELECT s.photo,s.published,z.floor_id FROM seats s JOIN zones z ON z.id=s.zone_id WHERE s.id=?', code);
          requireValue(!existing || existing.floor_id === floorId(), 'Mã ghế đã được dùng trong lịch sử ở tầng khác.', 409);
          requireValue(body.capacity == null || body.capacity === 0, 'Chỉ có thể quản lý ghế cá nhân.');
          requireValue(!get('SELECT 1 FROM rooms WHERE seat_id=?', code),
            'Mã này thuộc phòng nhóm đã lưu trong lịch sử. Hãy dùng mã ghế khác.', 409);
          if (flag(body.published) && get('SELECT 1 FROM floor_layouts WHERE floor_id=?', floorId())) {
            requireValue(!get(`SELECT 1 FROM seats s JOIN zones z ON z.id=s.zone_id
              WHERE z.id=? AND s.id<>? AND s.published=1 AND s.x=? AND s.y=?`, body.zone_id, code, body.x, body.y),
            'Vị trí trên sơ đồ đã có ghế khác.', 409);
          }
          if (!flag(body.published) && existing?.published) {
            requireValue(!get(`SELECT id FROM bookings WHERE seat_id=? AND ends>? AND ${busy} LIMIT 1`, code, clock()),
              'Chỗ còn lượt sử dụng hoặc khung tạm ngưng. Xử lý các lượt này trước khi ẩn chỗ.');
          }
          run(`INSERT INTO seats VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET zone_id=excluded.zone_id,
            x=excluded.x,y=excluded.y,published=excluded.published`,
          code, body.zone_id, body.x, body.y, 0, 0, 0, existing?.photo || null, flag(body.published));
          break;
        }
        case 'account': {
          requireValue(['student', 'staff', 'admin', 'technical'].includes(body.role), 'Chọn vai trò hợp lệ.');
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
      spaces: all('SELECT * FROM study_spaces ORDER BY id'),
      zones: all('SELECT z.*,sz.space_id FROM zones z JOIN space_zones sz ON sz.zone_id=z.id WHERE z.floor_id=? ORDER BY z.id', floorId()),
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
      return all(`SELECT b.*,z.floor_id,z.name AS zone_name,sp.name AS space_name,sp.id AS space_id,g.members,${decisions} FROM bookings b JOIN seats s ON s.id=b.seat_id
        JOIN zones z ON z.id=s.zone_id LEFT JOIN space_zones sz ON sz.zone_id=z.id LEFT JOIN study_spaces sp ON sp.id=sz.space_id LEFT JOIN room_groups g ON g.booking_id=b.id WHERE b.user_id=?
        AND NOT EXISTS(SELECT 1 FROM waitlist WHERE booking_id=b.id AND state IN ('offered','expired','cancelled'))
        ORDER BY starts DESC LIMIT 150`, now, now, actor.id);
    }
    requireValue(staff(actor) || actor.role === 'technical', 'Bạn không có quyền xem lịch sử dụng.', 403);
    requireValue(validDate(date), 'Ngày xem lịch không hợp lệ.');
    return all(`SELECT b.*,z.floor_id,z.name AS zone_name,sp.name AS space_name,sp.id AS space_id,u.name,u.student_code,u.email,g.members,${decisions},
      EXISTS(SELECT 1 FROM waitlist w WHERE w.booking_id=b.id AND w.state='offered') AS awaiting_claim
      FROM bookings b JOIN seats s ON s.id=b.seat_id
      JOIN zones z ON z.id=s.zone_id LEFT JOIN space_zones sz ON sz.zone_id=z.id LEFT JOIN study_spaces sp ON sp.id=sz.space_id LEFT JOIN users u ON u.id=b.user_id
      LEFT JOIN room_groups g ON g.booking_id=b.id
      WHERE b.starts<? AND b.ends>? ORDER BY starts`, now, now, dayStart(date) + day, dayStart(date));
  }

  function dispatchQueue(actor) {
    requireValue(staff(actor), 'Chỉ nhân viên có quyền xem hàng đợi tại quầy.', 403);
    const now = clock();
    return all(`SELECT b.id,b.seat_id,b.starts,b.ends,b.checkin_deadline,sz.space_id,u.name,u.student_code,
      MIN(b.checkin_deadline+?,b.ends) AS auto_release_at,
      CASE WHEN b.checkin_deadline<=? THEN 'overdue'
        WHEN p.booking_id IS NULL THEN 'pending' ELSE 'due' END AS queue_group
      FROM bookings b JOIN users u ON u.id=b.user_id
      JOIN seats s ON s.id=b.seat_id JOIN space_zones sz ON sz.zone_id=s.zone_id
      LEFT JOIN booking_approvals p ON p.booking_id=b.id
      WHERE b.kind='online' AND b.status='reserved' AND b.checkin_deadline IS NOT NULL AND b.ends>?
      AND (b.checkin_deadline<=? OR p.booking_id IS NULL OR b.starts<=?)
      AND NOT EXISTS(SELECT 1 FROM waitlist w WHERE w.booking_id=b.id AND w.state='offered')
      ORDER BY b.checkin_deadline,b.id`, staffResponseTime, now, now, now, now + earlyArrival);
  }

  function adminData(actor) {
    requireValue(staff(actor), 'Chỉ nhân viên có quyền quản lý chỗ ngồi.', 403);
    return {
      seats: all(`SELECT s.* FROM seats s JOIN zones z ON z.id=s.zone_id
        WHERE z.floor_id=? AND NOT EXISTS(SELECT 1 FROM rooms r WHERE r.seat_id=s.id) ORDER BY s.id`, floorId()),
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

  return { db, demo, login, register, viewer, updateProfile, changePassword, resetPassword, resetAccount, sweep, available, booking, editBooking, admin, upload, catalog, history, adminData,
    findStudent, seatQR, dispatchQueue, extras, equipment, blockSpace,
    photo: id => get('SELECT mime,content FROM photos WHERE id=?', id),
    logout: token => run('DELETE FROM sessions WHERE token=?', token),
    revision: () => get('SELECT value FROM revision WHERE id=1').value
  };
}
