import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import { openLibrary } from '../library.mjs';
import { makeServer } from '../server.mjs';
import { provisionPilotAccounts } from '../scripts/provision-pilot-accounts.mjs';

const time = hhmm => Date.parse('2026-12-07T' + hhmm + ':00+07:00');
const start = time('09:00');
const end = time('10:00');
const seed = Array.from({ length: 12 }, () => randomInt(10)).join('');
const defaults = { starts: start, ends: end, seat_id: 'T1-A01' };

test('mật khẩu tài khoản thử được cấu hình riêng; đổi mật khẩu demo thu hồi phiên cũ', () => {
  const directory = mkdtempSync(join(tmpdir(), 'library-demo-password-'));
  const path = join(directory, 'test.sqlite');
  try {
    const previousPassword = Array.from({ length: 12 }, () => randomInt(10)).join('');
    const first = openLibrary(path, { demo: true, demoPassword: previousPassword, clock: () => start });
    const oldSession = first.login('thuthu@thu-vien.example', previousPassword);
    first.db.close();
    const reopened = openLibrary(path, { demo: true, demoPassword: seed, clock: () => start });
    assert.equal(reopened.viewer(oldSession), null);
    for (const email of ['sinhvien', 'sinhvien2', 'thuthu', 'admin', 'kythuat'])
      assert.ok(reopened.login(email + '@thu-vien.example', seed));
    assert.throws(() => reopened.login('thuthu@thu-vien.example', previousPassword));
    reopened.db.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('dữ liệu vận hành có đúng 35 ghế Phòng 512 và số lượng dụng cụ đã xác nhận', () => {
  const library = openLibrary(':memory:', { demo: false, adminEmail: 'quantri@vju.ac.vn',
    adminPassword: 'MatKhauQuanTriAnToan!', clock: () => start });
  try {
    assert.equal(library.db.prepare("SELECT COUNT(*) n FROM seats s JOIN space_zones z ON z.zone_id=s.zone_id WHERE z.space_id=512").get().n, 35);
    assert.equal(library.db.prepare('SELECT enabled FROM study_spaces WHERE id=512').get().enabled, 1);
    const inventory = library.db.prepare('SELECT t.name,COUNT(i.id) n FROM equipment_types t JOIN equipment_items i ON i.type_id=t.id GROUP BY t.name ORDER BY t.name').all();
    assert.deepEqual(Object.fromEntries(inventory.map(row => [row.name, row.n])),
      { 'Bút bảng': 20, 'Dây HDMI': 10, 'Mic': 10, 'Ổ sạc': 20 });
    assert.equal(library.db.prepare("SELECT COUNT(*) n FROM users WHERE email LIKE '%@thu-vien.example'").get().n, 0);
  } finally {
    library.db.close();
  }
});

test('năm tài khoản thử trên dữ liệu vận hành có mật khẩu riêng và quản trị đủ hai nhóm quyền', () => {
  const library = openLibrary(':memory:', { demo: false, adminEmail: 'quantri@vju.ac.vn',
    adminPassword: 'MatKhauQuanTriAnToan!', clock: () => start });
  try {
    const accounts = provisionPilotAccounts(library.db);
    assert.equal(accounts.length, 5);
    assert.equal(new Set(accounts.map(account => account.password)).size, 5);
    assert.ok(accounts.every(account => /^[0-9]{20}$/.test(account.password)));
    assert.throws(() => provisionPilotAccounts(library.db), /đã tồn tại/);
    for (const account of accounts) {
      const viewer = library.viewer(library.login(account.email, account.password));
      assert.equal(viewer.role, account.role);
    }
    const admin = accounts.find(account => account.role === 'admin');
    const session = library.login(admin.email, admin.password);
    const viewer = library.viewer(session);
    assert.ok(library.adminData(viewer).users.length >= 6);
    assert.ok(library.equipment.list(viewer).types.length >= 4);
    assert.ok(Array.isArray(library.history(viewer, '2026-12-07', false)));
    assert.ok(library.equipment.configure(viewer, { type: 'stock', name: 'Mic', quantity: 1 }));
    const rotated = provisionPilotAccounts(library.db, { rotate: true });
    assert.equal(library.viewer(session), null);
    assert.throws(() => library.login(admin.email, admin.password), /không đúng/);
    assert.equal(library.viewer(library.login(admin.email, rotated.find(account => account.role === 'admin').password)).role, 'admin');
    assert.deepEqual(library.db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally {
    library.db.close();
  }
});

test('đăng ký sinh viên trên dữ liệu vận hành chỉ mở khi bật tùy chọn chưa xác minh email', async t => {
  const closed = await fixture(t, { demo: false });
  assert.equal((await closed.api('/catalog')).body.registration.enabled, false);
  const body = { email: 'ban@st.vju.ac.vn', password: '9081726354', confirmPassword: '9081726354' };
  assert.equal((await closed.api('/register', { method: 'POST', body })).status, 403);

  const open = await fixture(t, { demo: false, serverOptions: { allowUnverifiedRegistration: true } });
  assert.deepEqual((await open.api('/catalog')).body.registration,
    { enabled: true, domain: 'st.vju.ac.vn', verify: false, unverified: true, passwordReset: false });
  assert.equal((await open.api('/register', { method: 'POST', body: { ...body, email: 'ban@gmail.com' } })).status, 400);
  const registered = await open.api('/register', { method: 'POST', body });
  assert.equal(registered.status, 200);
  assert.equal(registered.body.role, 'student');
  assert.equal((await open.api('/register', { method: 'POST', body })).status, 409);
});

async function fixture(t, { disk = false, legacy = false, demo = true, serverOptions = {} } = {}) {
  const directory = disk ? mkdtempSync(join(tmpdir(), 'library-test-')) : null;
  const path = directory ? join(directory, 'test.sqlite') : ':memory:';
  if (legacy) {
    const previous = new DatabaseSync(path);
    try {
      const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8')
        .replace('UNIQUE(zone_id,x,y)', 'CHECK(published = 0 OR photo IS NOT NULL), UNIQUE(zone_id,x,y)');
      previous.exec(schema);
      previous.exec(`INSERT INTO floors VALUES(1,'Tầng 1'),(2,'Tầng 2');
        INSERT INTO zones VALUES(1,1,'Khu yên tĩnh','quiet','/library.png'),(3,2,'Khu yên tĩnh','quiet','/library.png');
        INSERT INTO seats VALUES('T1-A01',1,0,0,1,1,1,'/library.png',1),
          ('T1-A02',1,1,0,1,1,0,'/media/real-photo',1),('T2-A01',3,0,0,0,0,0,'/library.png',1);`);
      previous.prepare("INSERT INTO bookings(seat_id,guest,kind,status,starts,ends,created) VALUES('T2-A01','Khách thử','walkin','completed',?,?,?)")
        .run(time('08:00'), time('08:30'), time('08:00'));
    } finally {
      previous.close();
    }
  }
  let now = start - 60_000;
  const library = openLibrary(path, { demo, demoPassword: demo ? seed : undefined, clock: () => now });
  const server = makeServer(library, { sweepMs: 25, ...serverOptions });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    server.closeStreams();
    await new Promise(resolve => server.close(resolve));
    library.db.close();
    if (directory) rmSync(directory, { recursive: true, force: true });
  });
  const host = 'http://127.0.0.1:' + server.address().port;
  async function api(url, { method = 'GET', body, cookie, bytes, type } = {}) {
    const response = await fetch(host + '/api' + url, { method, body: bytes || (body ? JSON.stringify(body) : undefined),
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { cookie } : {}),
        ...(type ? { 'Content-Type': type } : {}) } });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  const login = async name => {
    const response = await api('/login', { method: 'POST', body: { email: name + '@thu-vien.example', password: seed } });
    assert.equal(response.status, 200);
    return response.cookie;
  };
  const book = (cookie, body = defaults) => api('/bookings', { method: 'POST', cookie, body });
  const edit = (cookie, id, body) => api('/bookings/' + id, { method: 'PATCH', cookie, body });
  const admin = (cookie, type, body) => api('/admin/' + type, { method: 'POST', cookie, body });
  const availability = async (seat, starts = start, ends = end) => (await api('/availability?starts=' + starts + '&ends=' + ends)).body.seats.find(item => item.id === seat);
  return { host, path, library, api, login, book, edit, admin, availability, at: hhmm => { now = time(hhmm); } };
}

test('đăng ký tạo duy nhất một tài khoản sinh viên và phiên đăng nhập dùng được ngay', async t => {
  const app = await fixture(t);
  const body = { email: '  SINHVIEN3@ST.VJU.AC.VN ', password: '01234567', confirmPassword: '01234567', role: 'admin', student_code: 'SV001' };
  const submit = data => app.api('/register', { method: 'POST', body: data });
  for (const password of ['1234567', '1'.repeat(257), '1234567a', '90817263 ', 90817263]) {
    assert.equal((await submit({ ...body, password, confirmPassword: password })).status, 400);
  }
  for (const email of ['ban@vju.ac.vn', 'ban@st.vju.ac.vn.example', 'ban@sub.st.vju.ac.vn']) {
    assert.equal((await submit({ ...body, email })).status, 400);
  }
  for (const confirmPassword of [undefined, '11234567']) {
    assert.equal((await submit({ ...body, confirmPassword })).status, 400);
  }
  const results = await Promise.all([submit(body), submit(body)]);
  assert.deepEqual(results.map(item => item.status).sort(), [200, 409]);
  const user = results.find(item => item.status === 200);
  assert.equal(user.body.email, 'sinhvien3@st.vju.ac.vn');
  assert.equal(user.body.role, 'student');
  assert.match(user.body.student_code, /^TV-/);
  assert.equal((await app.api('/catalog', { cookie: user.cookie })).body.viewer.id, user.body.id);
  assert.equal((await app.api('/logout', { method: 'POST', cookie: user.cookie })).status, 200);
  assert.equal((await app.api('/catalog', { cookie: user.cookie })).body.viewer, null);
  assert.equal((await app.api('/login', { method: 'POST', body })).body.id, user.body.id);
});

test('cả ba vai trò sửa tên và mật khẩu của chính mình', async t => {
  const app = await fixture(t);
  const rename = (cookie, body) => app.api('/profile', { method: 'PATCH', cookie, body });
  assert.equal((await rename(undefined, { name: 'Bạn đọc' })).status, 401);
  for (const key of ['sinhvien', 'thuthu', 'admin']) {
    const cookie = await app.login(key);
    const otherSession = await app.login(key);
    const { viewer } = (await app.api('/catalog', { cookie })).body;
    assert.equal((await rename(cookie, { name: 'Người khác', id: viewer.id + 1 })).status, 400);
    assert.equal((await rename(cookie, { name: ' ', role: 'admin' })).status, 400);
    const name = 'Tên mới ' + key;
    assert.deepEqual((await rename(cookie, { name })).body, { ...viewer, name });
    const newPassword = key === 'sinhvien' ? '908172635' : 'MatKhauNhanVien!';
    const update = currentPassword => app.api('/profile/password', { method: 'POST', cookie,
      body: { currentPassword, newPassword, confirmPassword: newPassword } });
    assert.equal((await update('sai')).status, 403);
    assert.equal((await update(seed)).status, 200);
    assert.equal((await app.api('/catalog', { cookie: otherSession })).body.viewer, null);
    assert.equal((await app.api('/catalog', { cookie })).body.viewer.name, name);
    const login = password => app.api('/login', { method: 'POST', body: { email: viewer.email, password } });
    assert.equal((await login(seed)).status, 401);
    assert.equal((await login(newPassword)).body.name, name);
  }
});

test('tài khoản trường được cấp sau khi xác nhận mã gửi tới đúng miền', async t => {
  const closed = await fixture(t, { demo: false });
  const body = { email: 'an@st.vju.ac.vn', password: '023456789', confirmPassword: '023456789' };
  assert.equal((await closed.api('/register', { method: 'POST', body })).status, 403);
  let message;
  const gateway = createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    message = JSON.parse(text);
    res.end();
  });
  await new Promise(resolve => gateway.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => gateway.close(resolve)));
  const app = await fixture(t, { demo: false, serverOptions: {
    mailGateway: 'http://127.0.0.1:' + gateway.address().port, mailKey: 'test-key' } });
  const submit = data => app.api('/register', { method: 'POST', body: data });
  assert.equal((await submit({ ...body, email: 'an@other.example' })).status, 400);
  const started = await submit(body);
  assert.equal(started.status, 202);
  assert.equal(started.cookie, undefined);
  assert.equal(message.to, body.email);
  const code = message.text.match(/\b\d{6}\b/)[0];
  assert.equal((await submit({ ...body, code: 'x' })).status, 400);
  assert.equal((await submit({ ...body, code })).body.role, 'student');
  assert.equal((await submit({ ...body, code })).status, 400);
});

test('hai sinh viên tranh cùng ghế, API giữ danh tính riêng và cho phép lượt liền nhau', async t => {
  const app = await fixture(t);
  const [one, two] = await Promise.all([app.login('sinhvien'), app.login('sinhvien2')]);
  const results = await Promise.all([app.book(one), app.book(two)]);
  assert.deepEqual(results.map(item => item.status).sort(), [201, 409]);
  const winner = results[0].status === 201 ? one : two;
  const loser = winner === one ? two : one;
  const rejected = results.find(item => item.status === 409);
  assert.ok(rejected.body.suggestions.includes('T1-A02'));
  const booking = results.find(item => item.status === 201).body;
  assert.equal((await app.book(winner, { ...defaults, seat_id: 'T1-B01' })).status, 409);
  const seat = await app.availability(defaults.seat_id);
  assert.equal(seat.status, 'reserved');
  assert.equal(seat.user_id, undefined);
  assert.equal((await app.api('/bookings?date=2026-12-07', { cookie: loser })).status, 403);
  assert.deepEqual((await app.api('/bookings?mine=1', { cookie: loser })).body, []);
  assert.equal((await app.edit(loser, booking.id, { action: 'cancel' })).status, 404);
  assert.equal((await app.edit(winner, booking.id, { action: 'checkin' })).status, 403);
  assert.equal((await app.api('/student?code=SV001', { cookie: loser })).status, 403);
  assert.equal((await app.book(loser, { ...defaults, starts: end, ends: time('10:30') })).status, 201);
  assert.equal((await app.edit(winner, booking.id, { action: 'cancel' })).status, 200);
  assert.equal((await app.availability(defaults.seat_id)).status, 'free');
});

test('lượt trực tiếp cạnh tranh với lượt online và SSE báo thay đổi cho phiên xem sơ đồ', async t => {
  const app = await fixture(t);
  const [student, staff] = await Promise.all([app.login('sinhvien'), app.login('thuthu')]);
  const response = await fetch(app.host + '/api/events', { signal: AbortSignal.timeout(5000) });
  const reader = response.body.getReader();
  t.after(() => reader.cancel().catch(() => {}));
  assert.match(Buffer.from((await reader.read()).value).toString(), /event: change/);
  const online = app.book(student);
  const walkin = app.book(staff, { kind: 'walkin', minutes: 60, seat_id: 'T1-A01', student_code: 'SV002' });
  const results = await Promise.all([online, walkin]);
  assert.deepEqual(results.map(item => item.status).sort(), [201, 409]);
  assert.match(Buffer.from((await reader.read()).value).toString(), /event: change/);
  const direct = await app.book(staff, { kind: 'walkin', minutes: 60, seat_id: 'T1-A03', student_code: 'SV002' });
  if (results[1].status === 201) assert.equal(direct.status, 409);
  else assert.equal(direct.status, 201);
  const used = results[1].status === 201 ? 'T1-A01' : 'T1-A03';
  assert.equal((await app.availability(used)).status, 'active');
  assert.match(Buffer.from((await reader.read()).value).toString(), /event: change/);
  await reader.cancel();
  const reconnected = await fetch(app.host + '/api/events', { signal: AbortSignal.timeout(5000) });
  await reconnected.body.cancel();
  assert.equal((await app.availability(used)).status, 'active');
});

test('check-in, trả sớm, hủy lượt quá hạn, chặn gia hạn và đổi chỗ nguyên tử', async t => {
  const app = await fixture(t);
  const [one, two, staff, admin] = await Promise.all(['sinhvien','sinhvien2','thuthu','admin'].map(app.login));
  const first = (await app.book(one)).body;
  const next = await app.book(two, { ...defaults, starts: end, ends: time('11:00') });
  assert.equal(next.status, 201);
  assert.equal((await app.edit(one, first.id, { action: 'extend', minutes: 30 })).status, 409);
  app.at('09:02');
  assert.equal((await app.edit(staff, first.id, { action: 'approve' })).status, 200);
  assert.equal((await app.edit(staff, first.id, { action: 'checkin' })).body.status, 'active');
  const occupied = await app.book(staff, { kind: 'walkin', minutes: 60, seat_id: 'T1-A02' });
  assert.equal(occupied.status, 201);
  assert.equal((await app.edit(staff, first.id, { action: 'move', seat_id: 'T1-A02' })).status, 409);
  assert.equal((await app.availability('T1-A01')).status, 'active');
  assert.equal((await app.edit(staff, first.id, { action: 'move', seat_id: 'T1-A03' })).body.seat_id, 'T1-A03');
  assert.equal((await app.availability('T1-A01')).status, 'free');
  const moved = (await app.api('/bookings?mine=1', { cookie: one })).body.find(item => item.status === 'active');
  assert.equal((await app.edit(one, moved.id, { action: 'release' })).status, 200);
  assert.equal((await app.book(one, { seat_id: 'T1-A03', starts: time('09:30'), ends: end })).status, 201);
  const seen = (await app.api('/admin', { cookie: admin })).body.audit.map(row => row.action);
  assert.ok(seen.includes('move') && seen.includes('checkin'));
  app.at('09:45');
  const noShow = (await app.api('/bookings?mine=1', { cookie: one })).body.find(item => item.starts === time('09:30'));
  assert.equal((await app.edit(staff, noShow.id, { action: 'cancel-no-show' })).status, 200);
  assert.equal(app.library.db.prepare('SELECT status FROM bookings WHERE seat_id=? AND starts=?').get('T1-A03', time('09:30')).status, 'expired');
  const later = await app.book(one, { seat_id: 'T1-A04', starts: end, ends: time('11:00') });
  assert.equal(later.status, 201);
  app.at('10:16');
  assert.equal((await app.edit(staff, next.body.id, { action: 'cancel-no-show' })).status, 200);
  assert.equal((await app.book(two, { seat_id: 'T1-A04', starts: time('10:30'), ends: time('11:00') })).status, 409);
  assert.equal((await app.edit(staff, later.body.id, { action: 'cancel-no-show' })).status, 200);
  assert.equal((await app.book(two, { seat_id: 'T1-A04', starts: time('10:30'), ends: time('11:00') })).status, 201);
});

test('giờ mở cửa, ngày nghỉ, tạm ngưng, ảnh và quyền quản trị', async t => {
  const app = await fixture(t);
  const [student, staff, admin] = await Promise.all(['sinhvien','thuthu','admin'].map(app.login));
  assert.equal((await app.book(student, { ...defaults, starts: time('21:00'), ends: time('21:30') })).status, 400);
  assert.equal((await app.admin(staff, 'holiday', { name: 'Ngày nghỉ', date: '2026-12-07' })).status, 403);
  assert.equal((await app.admin(admin, 'holiday', { name: 'Ngày nghỉ', date: '2026-12-07' })).status, 200);
  assert.equal((await app.book(student)).status, 400);
  assert.equal((await app.admin(admin, 'holiday', { remove: true, date: '2026-12-07' })).status, 200);
  const block = await app.book(staff, { ...defaults, kind: 'block' });
  assert.equal(block.status, 201);
  assert.equal((await app.availability(defaults.seat_id)).status, 'blocked');
  assert.equal((await app.book(student)).status, 409);
  assert.equal((await app.edit(staff, block.body.id, { action: 'cancel' })).status, 200);
  const seat = { id: 'T1-A15', zone_id: 1, x: 10, y: 8, published: 1 };
  assert.equal((await app.admin(student, 'seat', seat)).status, 403);
  assert.equal((await app.admin(admin, 'seat', seat)).status, 200);
  assert.equal((await app.availability(seat.id)).photo, null);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYVsAAAAASUVORK5CYII=', 'base64');
  const upload = await app.api('/upload/seat/T1-A15', { method: 'PUT', cookie: staff, bytes: png, type: 'image/png' });
  assert.equal(upload.status, 201);
  assert.equal((await app.admin(staff, 'seat', seat)).status, 200);
  const published = await app.availability(seat.id);
  assert.equal(published.photo, upload.body.photo);
  assert.deepEqual(Buffer.from(await (await fetch(app.host + published.photo)).arrayBuffer()), png);
});

test('ràng buộc cơ sở dữ liệu chặn chèn và sửa xung đột từ kết nối độc lập', async t => {
  const app = await fixture(t, { disk: true });
  const student = await app.login('sinhvien');
  assert.equal((await app.book(student)).status, 201);
  const second = new DatabaseSync(app.path);
  try {
    const insert = second.prepare("INSERT INTO bookings(seat_id,user_id,guest,kind,status,starts,ends,created) VALUES(?,NULL,'Khách','walkin','active',?,?,?)");
    assert.throws(() => insert.run('T1-A01', start, end, start), /seat_overlap/);
    const adjacent = insert.run('T1-A01', end, time('11:00'), end).lastInsertRowid;
    assert.throws(() => second.prepare('UPDATE bookings SET starts=? WHERE id=?').run(time('09:30'), adjacent), /seat_overlap/);
  } finally {
    second.close();
  }
});

test('danh sách chờ giữ chỗ theo lượt, thông báo và bảo vệ quyền xác nhận', async t => {
  const app = await fixture(t);
  const [one, two, staff, admin] = await Promise.all(['sinhvien','sinhvien2','thuthu','admin'].map(app.login));
  const personal = (cookie, action, body) => app.api('/personal/' + action, { method: 'POST', cookie, body });
  for (let index = 2; index <= 11; index++) {
    const seat_id = 'T1-A' + String(index).padStart(2, '0');
    assert.equal((await app.book(staff, { ...defaults, kind: 'block', seat_id })).status, 201);
  }
  const booking = await app.book(one);
  assert.equal(booking.status, 201);
  assert.equal((await personal(two, 'wait', { starts: start, ends: end, zone_id: 1 })).status, 200);
  assert.equal((await app.edit(one, booking.body.id, { action: 'cancel' })).status, 200);
  const second = await personal(one, 'wait', { starts: start, ends: end, zone_id: 1 });
  assert.equal(second.status, 200);
  const { notifications, waitlist } = (await app.api('/personal', { cookie: two })).body;
  const offer = waitlist[0];
  assert.equal(offer.state, 'offered');
  assert.equal(offer.seat_id, 'T1-A01');
  assert.ok(notifications.some(item => item.title === 'Có chỗ từ danh sách chờ'));
  assert.equal((await personal(one, 'confirm-wait', { id: offer.id })).status, 404);
  const rules = app.library.catalog().rules;
  assert.equal((await app.admin(admin, 'rules', { ...rules, grace_minutes: 20 })).status, 200);
  assert.equal((await personal(two, 'confirm-wait', { id: offer.id })).status, 200);
  const accepted = (await app.api('/bookings?mine=1', { cookie: two })).body[0];
  assert.equal(accepted.seat_id, offer.seat_id);
  assert.equal(accepted.checkin_deadline, time('09:15'));
  assert.equal((await personal(two, 'favorite', { seat_id: 'T1-A04' })).status, 200);
  assert.equal((await app.api('/personal', { cookie: two })).body.favorites[0].seat_id, 'T1-A04');
});

test('thủ thư và quản trị viên xem người đặt và duyệt hoặc từ chối tại quầy', async t => {
  const app = await fixture(t);
  const [student, staff, admin] = await Promise.all(['sinhvien', 'thuthu', 'admin'].map(app.login));
  app.at('08:40');
  const booking = (await app.book(student)).body;
  const second = (await app.book(student, { ...defaults, starts: end, ends: time('11:00') })).body;
  const agenda = cookie => app.api('/bookings?date=2026-12-07', { cookie });
  for (const cookie of [staff, admin]) {
    const row = (await agenda(cookie)).body.find(item => item.id === booking.id);
    assert.equal(row.email, 'sinhvien@thu-vien.example');
    assert.equal(row.student_code, 'SV001');
    assert.ok(row.name);
  }
  assert.equal((await agenda(student)).status, 403);
  assert.equal((await app.edit(student, booking.id, { action: 'approve' })).status, 403);
  assert.equal((await app.edit(student, booking.id, { action: 'deny' })).status, 403);
  for (const cookie of [staff, admin]) {
    const inbox = (await app.api('/personal', { cookie })).body;
    assert.ok(inbox.unread >= 2);
    assert.ok(inbox.notifications.some(item => item.title === 'Có lượt đặt chờ duyệt'));
  }
  assert.equal((await app.edit(staff, booking.id, { action: 'checkin' })).status, 409);
  const approved = await app.edit(staff, booking.id, { action: 'approve' });
  assert.equal(approved.body.approved, true);
  assert.equal(approved.body.status, 'reserved');
  assert.equal(approved.body.starts, start);
  assert.equal((await app.edit(staff, booking.id, { action: 'checkin' })).status, 400);
  assert.equal(app.library.db.prepare('SELECT 1 FROM visits WHERE booking_id=?').get(booking.id), undefined);
  assert.equal((await app.edit(admin, second.id, { action: 'deny' })).status, 200);
  assert.equal((await app.availability(defaults.seat_id, end, time('11:00'))).status, 'free');
  const personal = (await app.api('/bookings?mine=1', { cookie: student })).body;
  assert.equal(personal.find(item => item.id === second.id).denied, 1);
  const inbox = (await app.api('/personal', { cookie: student })).body;
  assert.ok(inbox.notifications.some(item => item.title === 'Đã duyệt nhận chỗ'));
  assert.ok(inbox.notifications.some(item => item.title === 'Đã từ chối nhận chỗ'));
  assert.ok(inbox.notifications.every(item => item.title !== 'Có lượt đặt chờ duyệt'));
  await app.api('/personal/read', { method: 'POST', cookie: student, body: {} });
  assert.equal((await app.api('/personal', { cookie: student })).body.unread, 0);
  app.at('09:16');
  await new Promise(resolve => setTimeout(resolve, 100));
  const expired = (await agenda(staff)).body.find(item => item.id === booking.id);
  assert.equal(expired.status, 'reserved');
  assert.equal(expired.overdue, 1);
  assert.equal((await app.availability(defaults.seat_id, time('09:30'), end)).status, 'reserved');
  const rules = app.library.catalog().rules;
  for (const grace_minutes of [30, 45]) {
    const result = await app.admin(admin, 'rules', { ...rules, grace_minutes });
    assert.equal(result.status, 400);
    assert.match(result.body.error, /ngắn hơn thời lượng đặt tối thiểu/);
  }
  assert.equal((await app.admin(admin, 'rules', { ...rules, grace_minutes: 25 })).status, 200);
  app.library.sweep();
  app.library.sweep();
  assert.equal((await agenda(staff)).body.find(item => item.id === booking.id).overdue, 1);
  for (const cookie of [staff, admin]) {
    const { notifications } = (await app.api('/personal', { cookie })).body;
    const alerts = notifications.filter(item => item.title === 'Lượt đặt quá hạn check-in');
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].booking_id, booking.id);
    assert.equal(alerts[0].booking_starts, start);
  }
  assert.equal((await app.edit(student, booking.id, { action: 'cancel-no-show' })).status, 403);
  assert.equal((await app.edit(admin, booking.id, { action: 'checkin' })).status, 409);
  assert.equal((await app.edit(admin, booking.id, { action: 'cancel-no-show' })).body.status, 'expired');
  const handled = (await app.api('/personal', { cookie: staff })).body.notifications.find(item => item.title === 'Lượt đặt quá hạn check-in');
  assert.equal(handled.booking_id, null);
  assert.equal((await app.availability(defaults.seat_id, time('09:30'), end)).status, 'free');
  const cancelled = (await app.api('/personal', { cookie: student })).body.notifications;
  assert.ok(cancelled.some(item => item.title === 'Đã hủy chỗ do quá hạn check-in'));
  const report = (await app.api('/report?from=2026-12-07&to=2026-12-07', { cookie: staff })).body;
  assert.equal(report.reduce((sum, row) => sum + row.no_show, 0), 1);
  assert.equal(report.reduce((sum, row) => sum + row.used_minutes, 0), 0);
  const fallback = await app.book(student, { ...defaults, starts: end, ends: time('11:00') });
  assert.equal(fallback.status, 201);
  assert.equal(fallback.body.checkin_deadline, time('10:25'));
  app.at('10:24');
  assert.equal((await agenda(staff)).body.find(item => item.id === fallback.body.id).overdue, 0);
  app.at('10:25');
  app.library.sweep();
  assert.equal((await agenda(staff)).body.find(item => item.id === fallback.body.id).overdue, 1);
  app.at('11:00');
  app.library.sweep();
  assert.equal((await agenda(staff)).body.find(item => item.id === fallback.body.id).status, 'expired');
});

test('migration giữ cảnh báo cũ còn xử lý được và giới hạn hạn của lượt ngắn', async t => {
  const app = await fixture(t, { disk: true });
  const [student, staffCookie] = await Promise.all(['sinhvien', 'thuthu'].map(app.login));
  const old = (await app.book(student)).body;
  const short = (await app.book(student, { ...defaults, starts: end, ends: time('10:30') })).body;
  app.at('09:16');
  app.library.sweep();
  const db = app.library.db;
  const staff = app.library.viewer(staffCookie.split('=')[1]);
  db.exec('ALTER TABLE bookings DROP COLUMN checkin_deadline');
  db.exec('UPDATE rules SET grace_minutes=45');
  const reopened = openLibrary(app.path, { clock: () => time('09:17') });
  try {
    const lookup = id => reopened.history(staff, '2026-12-07', false).find(item => item.id === id);
    assert.equal(lookup(old.id).checkin_deadline, time('09:16'));
    assert.equal(lookup(old.id).overdue, 1);
    assert.equal(lookup(short.id).checkin_deadline, time('10:29'));
    assert.equal(reopened.catalog().rules.grace_minutes, 29);
    const alert = reopened.extras.personal(staff).notifications.find(item => item.title === 'Lượt đặt quá hạn check-in');
    assert.equal(alert.booking_id, old.id);
    assert.equal(reopened.editBooking(staff, old.id, { action: 'cancel-no-show' }).status, 'expired');
    assert.deepEqual(reopened.db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally {
    reopened.db.close();
  }
});

test('hàng đợi tại quầy chuyển nhóm theo đồng hồ và dùng đúng quyền xử lý', async t => {
  const app = await fixture(t);
  const [student, other, staff, admin] = await Promise.all(['sinhvien','sinhvien2','thuthu','admin'].map(app.login));
  app.at('08:40');
  const first = (await app.book(student)).body;
  const later = (await app.book(student, { ...defaults, starts: end, ends: time('11:00') })).body;
  const queue = cookie => app.api('/dispatch-queue', { cookie });
  assert.equal((await queue(student)).status, 403);
  const groups = async () => (await queue(staff)).body.map(row => [row.id,row.queue_group]);
  assert.deepEqual(await groups(), [[first.id,'pending'],[later.id,'pending']]);
  assert.equal((await app.edit(staff, first.id, { action: 'approve' })).status, 200);
  assert.deepEqual(await groups(), [[later.id,'pending']]);
  app.at('08:50');
  assert.deepEqual(await groups(), [[first.id,'due'],[later.id,'pending']]);
  app.at('09:15');
  assert.deepEqual(await groups(), [[first.id,'overdue'],[later.id,'pending']]);
  assert.equal((await app.edit(admin, first.id, { action: 'cancel-no-show' })).status, 200);
  assert.deepEqual(await groups(), [[later.id,'pending']]);
  assert.equal((await app.book(other, { ...defaults, starts: time('09:30') })).status, 201);
});

test('hai sinh viên đổi ghế đồng thời, giữ lượt khi xung đột và duyệt lại khi đổi giờ', async t => {
  const app = await fixture(t);
  const [one,two,staff,admin] = await Promise.all(['sinhvien','sinhvien2','thuthu','admin'].map(app.login));
  const first = (await app.book(one)).body;
  const second = (await app.book(two, { ...defaults, seat_id: 'T1-A02' })).body;
  for (const item of [first, second]) assert.equal((await app.edit(staff, item.id, { action: 'approve' })).status, 200);
  const change = (cookie, id, seat_id, starts = start) => app.edit(cookie, id, { action: 'reschedule', seat_id, starts });
  assert.equal((await change(two,first.id,'T1-A03')).status, 404);
  assert.equal((await change(staff,first.id,'T1-A03')).status, 403);
  const sessions = [one,two];
  const rows = [first,second];
  const outcomes = await Promise.all(rows.map((item,index) => change(sessions[index],item.id,'T1-A03')));
  assert.deepEqual(outcomes.map(item => item.status).sort(), [200,409]);
  const winner = outcomes.findIndex(item => item.status === 200);
  const loser = 1 - winner;
  const mine = async index => (await app.api('/bookings?mine=1', { cookie: sessions[index] })).body[0];
  assert.equal((await mine(loser)).seat_id, rows[loser].seat_id);
  assert.equal((await mine(loser)).starts, start);
  assert.equal((await mine(loser)).ends, end);
  assert.equal((await mine(loser)).approved, 1);
  assert.equal((await mine(loser)).checkin_deadline, time('09:15'));
  assert.equal((await mine(winner)).approved, 1);
  assert.equal((await mine(winner)).checkin_deadline, time('09:15'));
  assert.equal((await app.admin(admin, 'rules', { ...app.library.catalog().rules, grace_minutes: 20 })).status, 200);
  const moved = await change(sessions[winner],rows[winner].id,'T1-A03',time('09:30'));
  assert.equal(moved.status, 200);
  assert.equal(moved.body.id, rows[winner].id);
  assert.equal(moved.body.ends, time('10:30'));
  assert.equal((await mine(winner)).checkin_deadline, time('09:50'));
  assert.equal((await mine(winner)).approved, 0);
  assert.ok((await app.api('/dispatch-queue', { cookie: staff })).body.some(item => item.id === moved.body.id && item.queue_group === 'pending'));
  const log = (await app.api('/admin', { cookie: admin })).body.audit.find(item => item.action === 'reschedule-time');
  assert.equal(JSON.parse(log.before_state).starts, start);
  assert.equal(JSON.parse(log.after_state).starts, time('09:30'));
  assert.equal((await app.edit(staff, moved.body.id, { action: 'approve' })).status, 200);
  const notices = (await app.api('/personal', { cookie: sessions[winner] })).body.notifications;
  assert.equal(notices.filter(item => item.title === 'Đã duyệt nhận chỗ').length, 2);
  app.at('09:30');
  assert.equal((await change(sessions[winner], moved.body.id,'T1-A04',end)).status, 409);
});

test('dữ liệu cũ chuyển lượt duyệt quá sớm còn hiệu lực về chờ có mặt', async t => {
  const app = await fixture(t, { disk: true });
  app.at('08:40');
  const student = await app.login('sinhvien');
  const staff = app.library.viewer(app.library.login('thuthu@thu-vien.example', seed));
  const booking = (await app.book(student)).body;
  const db = app.library.db;
  db.prepare("UPDATE bookings SET status='active' WHERE id=?").run(booking.id);
  db.prepare('INSERT INTO visits VALUES(?,?)').run(booking.id, time('08:40'));
  db.prepare("INSERT INTO audit(actor,booking_id,action,at) VALUES(?,?,'checkin',?)")
    .run(staff.id, booking.id, time('08:40'));
  const reopened = openLibrary(app.path, { clock: () => time('08:45') });
  try {
    const row = reopened.history(staff, '2026-12-07', false).find(item => item.id === booking.id);
    assert.equal(row.status, 'reserved');
    assert.equal(row.approved, 1);
    assert.equal(reopened.db.prepare('SELECT 1 FROM visits WHERE booking_id=?').get(booking.id), undefined);
  } finally {
    reopened.db.close();
  }
});

test('Phòng 512 cho đặt ghế riêng, chống trùng và giữ Phòng 501', async t => {
  const app = await fixture(t);
  const [one,two,staff] = await Promise.all(['sinhvien','sinhvien2','thuthu'].map(app.login));
  const catalog = (await app.api('/catalog')).body;
  assert.deepEqual(catalog.spaces.map(item => item.id),[501,512]);
  const view = async id => (await app.api('/availability?starts='+start+'&ends='+end+'&space_id='+id)).body.seats;
  assert.equal((await view(501)).length,33);
  const canteen = await view(512);
  assert.equal(canteen.length,35);
  assert.equal(canteen.filter(item=>item.id.includes('-W')).length,11);
  assert.equal(canteen.filter(item=>item.id.includes('-T')).length,24);
  const seat1='T1-512-T01-1',seat2='T1-512-T01-2';
  const results=await Promise.all([app.book(one,{...defaults,seat_id:seat1}),app.book(two,{...defaults,seat_id:seat1})]);
  assert.deepEqual(results.map(item=>item.status).sort(),[201,409]);
  const loser=results[0].status===409?one:two;
  assert.equal((await app.book(loser,{...defaults,seat_id:seat2})).status,201);
  assert.equal((await app.book(staff,{kind:'walkin',seat_id:seat1,minutes:60})).status,409);
  assert.equal((await app.api('/bookings?mine=1',{cookie:loser})).body[0].space_name,'Phòng căn tin 512');
});

test('tạm ngưng Phòng 512 xử lý lượt ảnh hưởng và giữ lượt Phòng 501', async t => {
  const app=await fixture(t);
  const [one,two,staff]=await Promise.all(['sinhvien','sinhvien2','thuthu'].map(app.login));
  const room=(await app.book(one,{...defaults,seat_id:'T1-512-T01-1'})).body;
  const chair=(await app.book(two,{...defaults,seat_id:'T1-A01'})).body;
  const body={space_id:512,starts:start,ends:end,reason:'Sửa điện'};
  const preview=(await app.api('/space-block',{method:'POST',cookie:staff,body:{...body,preview:true}})).body;
  assert.deepEqual(preview.affected.map(item=>item.id),[room.id]);
  const changed=await app.edit(one,room.id,{action:'reschedule',seat_id:room.seat_id,starts:time('09:30')});
  assert.equal(changed.status,200);
  const stale={ [room.id]:{action:'cancel',seat_id:room.seat_id,starts:start,ends:end} };
  assert.equal((await app.api('/space-block',{method:'POST',cookie:staff,body:{...body,decisions:stale}})).status,409);
  const fresh=(await app.api('/space-block',{method:'POST',cookie:staff,body:{...body,preview:true}})).body.affected[0];
  const decisions={ [room.id]:{action:'cancel',seat_id:fresh.seat_id,starts:fresh.starts,ends:fresh.ends} };
  const applied=await app.api('/space-block',{method:'POST',cookie:staff,body:{...body,decisions}});
  assert.equal(applied.status,200);
  assert.equal(applied.body.blocked,35);
  assert.equal((await app.api('/bookings?mine=1',{cookie:one})).body[0].status,'cancelled');
  assert.equal((await app.api('/bookings?mine=1',{cookie:two})).body[0].id,chair.id);
  assert.equal((await app.api('/availability?starts='+start+'&ends='+end+'&space_id=512')).body.seats[0].status,'blocked');
});

test('dụng cụ chống mượn trùng, bàn giao, trả hỏng và kiểm quyền', async t => {
  const app=await fixture(t);
  const [one,two,staff,admin,technical]=await Promise.all(['sinhvien','sinhvien2','thuthu','admin','kythuat'].map(app.login));
  const first=(await app.book(one)).body;
  const second=(await app.book(two,{...defaults,seat_id:'T1-A02'})).body;
  const send=(cookie,path,body)=>app.api('/equipment/'+path,{method:'POST',cookie,body});
  assert.equal((await app.api('/equipment',{cookie:one})).body.types.length,4);
  assert.equal((await send(one,'request',{item_id:'DEMO-HDMI-01',booking_id:first.id})).status,201);
  assert.equal((await send(two,'request',{item_id:'DEMO-HDMI-01',booking_id:second.id})).status,409);
  assert.equal((await send(one,'request',{item_id:'DEMO-BUT-01',starts:start,ends:end})).status,403);
  assert.equal((await app.api('/equipment',{cookie:two})).body.loans.length,0);
  const loan=(await app.api('/equipment',{cookie:one})).body.loans[0];
  assert.equal((await send(two,'action',{id:loan.id,action:'cancel'})).status,404);
  assert.equal((await send(one,'action',{id:loan.id,action:'approve'})).status,403);
  assert.equal((await send(staff,'action',{id:loan.id,action:'approve'})).status,404);
  assert.equal((await send(technical,'action',{id:loan.id,action:'approve'})).status,200);
  assert.equal((await send(technical,'action',{id:loan.id,action:'hand'})).status,200);
  assert.equal((await send(technical,'action',{id:loan.id,action:'return',damaged:true,note:'Cần kiểm tra'})).status,200);
  assert.equal((await app.api('/equipment',{cookie:one})).body.loans[0].state,'returned');
  assert.equal((await send(two,'request',{item_id:'DEMO-HDMI-01',booking_id:second.id})).status,409);
  assert.equal((await send(staff,'state',{id:'DEMO-HDMI-01',state:'ready'})).status,403);
  assert.equal((await send(technical,'state',{id:'DEMO-HDMI-01',state:'ready'})).status,200);
  assert.equal((await send(two,'request',{item_id:'DEMO-HDMI-01',booking_id:second.id})).status,201);
  assert.equal((await send(staff,'configure',{type:'category',name:'Bộ chuyển cổng'})).status,403);
  assert.equal((await send(technical,'configure',{type:'category',name:'Bộ chuyển cổng'})).status,200);
  assert.equal((await send(technical,'configure',{type:'settings',allow_standalone:1})).status,403);
  assert.equal((await send(admin,'configure',{type:'settings',allow_standalone:1})).status,200);
  assert.ok(app.library.db.prepare('SELECT COUNT(*) n FROM equipment_audit').get().n>=3);
  assert.deepEqual(app.library.db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('dụng cụ nhắc trả và báo quá hạn cho phòng kỹ thuật một lần', async t => {
  const app=await fixture(t);
  const [student,staff]=await Promise.all(['sinhvien','kythuat'].map(app.login));
  const booking=(await app.book(student)).body;
  const send=(cookie,path,body)=>app.api('/equipment/'+path,{method:'POST',cookie,body});
  const loan=(await send(student,'request',{item_id:'DEMO-HDMI-01',booking_id:booking.id})).body;
  await send(staff,'action',{id:loan.id,action:'approve'});
  await send(staff,'action',{id:loan.id,action:'hand'});
  app.at('09:51');
  app.library.equipment.sweep();
  assert.equal((await app.api('/personal',{cookie:student})).body.notifications
    .filter(item=>item.title==='Sắp đến hạn trả dụng cụ').length,1);
  app.at('10:01');
  app.library.equipment.sweep();
  app.library.equipment.sweep();
  assert.equal((await app.api('/personal',{cookie:staff})).body.notifications
    .filter(item=>item.title==='Dụng cụ quá hạn trả').length,1);
  assert.equal((await send(staff,'action',{id:loan.id,action:'return'})).status,200);
});

test('mượn một chạm giữ từng món, đếm số còn và cách ly quyền phòng kỹ thuật', async t => {
  const app=await fixture(t);
  const [one,two,technical,staff]=await Promise.all(['sinhvien','sinhvien2','kythuat','thuthu'].map(app.login));
  const send=(cookie,path,body)=>app.api('/equipment/'+path,{method:'POST',cookie,body});
  const before=(await app.api('/equipment',{cookie:one})).body;
  const mic=before.types.find(type=>type.name==='Mic');
  assert.equal(mic.total,2);
  assert.equal(mic.available,2);
  const [first,second]=await Promise.all([send(one,'request',{type_id:mic.id}),send(two,'request',{type_id:mic.id})]);
  assert.equal(first.status,201);
  assert.equal(second.status,201);
  assert.notEqual(first.body.item_id,second.body.item_id);
  assert.equal((await send(one,'request',{type_id:mic.id})).status,409);
  assert.equal((await app.api('/equipment',{cookie:one})).body.types.find(type=>type.id===mic.id).available,0);
  assert.equal((await app.api('/equipment',{cookie:technical})).body.loans.length,2);
  assert.equal((await app.api('/equipment',{cookie:staff})).body.loans.length,0);
  assert.equal((await send(staff,'action',{id:first.body.id,action:'approve'})).status,404);
  assert.equal((await send(technical,'action',{id:first.body.id,action:'approve'})).status,200);
  assert.equal((await send(technical,'action',{id:first.body.id,action:'hand'})).status,200);
  app.at('11:01');
  app.library.equipment.sweep();
  assert.equal((await app.api('/equipment',{cookie:one})).body.types.find(type=>type.id===mic.id).available,1);
  assert.equal((await send(one,'request',{type_id:mic.id})).body.item_id,second.body.item_id);
  assert.equal((await app.api('/dispatch-queue',{cookie:technical})).status,403);
  assert.equal((await app.api('/admin',{cookie:technical})).status,403);
  assert.equal((await app.api('/bookings',{cookie:technical,method:'POST',body:defaults})).status,403);
  assert.deepEqual(app.library.db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('migration vai trò kỹ thuật giữ ID tài khoản và thông báo cũ', t => {
  const folder=mkdtempSync(join(tmpdir(),'technical-migration-'));
  const path=join(folder,'library.sqlite');
  const old=new DatabaseSync(path);
  old.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8')
    .replace("'student','staff','admin','technical'","'student','staff','admin'"));
  old.exec(`INSERT INTO users(id,email,name,student_code,role,password) VALUES(42,'old@example.test','Sinh viên cũ','OLD42','student','legacy');
    INSERT INTO sessions(token,user_id,expires) VALUES('old-session',42,9999999999999);
    INSERT INTO notifications(user_id,event_key,title,detail,created) VALUES(42,'old-event','Cũ','Giữ lại',1);`);
  old.close();
  const library=openLibrary(path,{demo:false,clock:()=>start});
  t.after(()=>{library.db.close();rmSync(folder,{recursive:true,force:true});});
  assert.equal(library.db.prepare('SELECT id FROM users WHERE email=?').get('old@example.test').id,42);
  assert.equal(library.db.prepare('SELECT user_id FROM sessions WHERE token=?').get('old-session').user_id,42);
  assert.equal(library.db.prepare('SELECT user_id FROM notifications WHERE event_key=?').get('old-event').user_id,42);
  assert.deepEqual(library.db.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.match(library.db.prepare("SELECT sql FROM sqlite_schema WHERE name='users'").get().sql,/technical/);
});

test('ghế cá nhân bỏ hạn mức theo ngày nhưng vẫn kiểm tra thời lượng, ngày và lịch trùng', async t => {
  const app = await fixture(t);
  const [student, staff, admin] = await Promise.all(['sinhvien','thuthu','admin'].map(app.login));
  const morning = await app.book(student, { ...defaults, ends: time('12:00') });
  assert.equal(morning.status, 201);
  assert.equal((await app.book(student, { ...defaults, seat_id: 'T1-A02', starts: time('11:30'), ends: time('12:30') })).status, 409);
  assert.equal((await app.book(student, { ...defaults, starts: time('12:00'), ends: time('14:00') })).status, 201);
  assert.equal((await app.book(student, { ...defaults, starts: time('14:00'), ends: time('19:00') })).status, 400);
  const day = 24 * 60 * 60_000;
  assert.equal((await app.book(student, { ...defaults, starts: start + 8 * day, ends: end + 8 * day })).status, 400);
  assert.equal((await app.book(student, { ...defaults, seat_id: 'T1-B01', members: 4 })).status, 400);
  app.at('14:00');
  assert.equal((await app.book(staff, { seat_id: 'T1-B01', kind: 'walkin', student_code: 'SV001', minutes: 60 })).status, 201);
  assert.equal((await app.admin(admin, 'seat', { id: 'T1-P02', x: 0, y: 3, zone_id: 2, capacity: 6 })).status, 400);
  assert.equal((await app.api('/room-maintenance', { method: 'POST', cookie: staff, body: { preview: true } })).status, 404);
});

test('ghế quá hạn tự giải phóng sau 5 phút và cấp phần giờ còn lại cho danh sách chờ', async t => {
  const app = await fixture(t);
  const [one, two, staff, admin] = await Promise.all(['sinhvien','sinhvien2','thuthu','admin'].map(app.login));
  for (let index = 2; index <= 11; index++) {
    const seat_id = 'T1-A' + String(index).padStart(2, '0');
    assert.equal((await app.book(staff, { ...defaults, kind: 'block', seat_id })).status, 201);
  }
  const reserved = (await app.book(one)).body;
  const personal = (cookie, action, body) => app.api('/personal/' + action, { method:'POST', cookie, body });
  const own = async cookie => (await app.api('/personal', { cookie })).body;
  assert.equal((await personal(two,'wait',{ starts:start, ends:end, zone_id:1 })).status, 200);
  app.at('09:15');
  app.library.sweep();
  assert.equal((await own(two)).waitlist[0].state, 'waiting');
  const queue = (await app.api('/dispatch-queue', { cookie:staff })).body[0];
  assert.equal(queue.queue_group, 'overdue');
  assert.equal(queue.auto_release_at, time('09:20'));
  assert.equal((await own(staff)).notifications.find(item => item.title === 'Lượt đặt quá hạn check-in').booking_id, reserved.id);
  app.at('09:19');
  app.library.sweep();
  assert.equal((await app.availability(defaults.seat_id, time('09:30'), end)).status, 'reserved');
  app.at('09:20');
  app.library.sweep();
  app.library.extras.waiting();
  app.library.sweep();
  assert.deepEqual((await app.api('/dispatch-queue', { cookie:staff })).body, []);
  assert.equal((await app.api('/bookings?mine=1', { cookie:one })).body[0].status, 'expired');
  assert.equal((await own(one)).notifications.filter(item => item.title === 'Đã tự giải phóng ghế do quá hạn check-in').length, 1);
  for (const cookie of [staff, admin]) {
    const { notifications } = await own(cookie);
    assert.equal(notifications.find(item => item.title === 'Lượt đặt quá hạn check-in').booking_id, null);
    assert.equal(notifications.filter(item => item.title === 'Đã tự giải phóng ghế quá hạn').length, 1);
  }
  const offer = (await own(two)).waitlist[0];
  assert.equal(offer.state, 'offered');
  assert.equal(offer.starts, time('09:30'));
  assert.equal(offer.ends, end);
  assert.equal((await personal(two,'confirm-wait',{ id:offer.id })).status, 200);
  assert.equal((await app.api('/bookings?mine=1', { cookie:two })).body[0].checkin_deadline, time('09:45'));
});

test('danh sách chờ ghi lý do một lần khi phần giờ còn lại quá ngắn', async t => {
  const app = await fixture(t);
  const [student, staff] = await Promise.all(['sinhvien','thuthu'].map(app.login));
  const ends = time('09:30');
  for (let index = 1; index <= 11; index++) {
    const seat_id = 'T1-A' + String(index).padStart(2, '0');
    assert.equal((await app.book(staff, { ...defaults, ends, kind: 'block', seat_id })).status, 201);
  }
  assert.equal((await app.api('/personal/wait', { method:'POST', cookie:student,
    body:{ starts:start, ends, zone_id:1 } })).status, 200);
  app.at('09:15');
  app.library.extras.waiting();
  app.library.extras.waiting();
  const { waitlist, notifications } = (await app.api('/personal', { cookie:student })).body;
  assert.equal(waitlist[0].state, 'expired');
  assert.match(waitlist[0].end_reason, /không đủ để đặt ghế/);
  assert.equal(notifications.filter(item => item.title === 'Đã kết thúc lượt chờ ghế').length, 1);
  assert.equal((await app.api('/personal/confirm-wait', { method:'POST', cookie:student,
    body:{ id:waitlist[0].id } })).status, 404);
});

test('khởi động lại xử lý ngay lượt vắng mặt và cấp ghế chờ trước lần quét định kỳ', async t => {
  const app = await fixture(t, { disk: true });
  const [one, two, staff] = await Promise.all(['sinhvien','sinhvien2','thuthu'].map(app.login));
  for (let index = 2; index <= 11; index++) {
    const seat_id = 'T1-A' + String(index).padStart(2, '0');
    assert.equal((await app.book(staff, { ...defaults, kind:'block', seat_id })).status, 201);
  }
  const before = (await app.book(one)).body;
  await app.api('/personal/wait', { method:'POST', cookie:two, body:{ starts:start, ends:end, zone_id:1 } });
  const reopened = openLibrary(app.path, { clock: () => time('09:20') });
  const restarted = makeServer(reopened, { sweepMs: 60_000 });
  await new Promise(resolve => restarted.listen(0,'127.0.0.1',resolve));
  try {
    const status = reopened.db.prepare('SELECT status FROM bookings WHERE id=?').get(before.id).status;
    const offer = reopened.extras.personal(reopened.viewer(two.split('=')[1])).waitlist[0];
    assert.equal(status, 'expired');
    assert.equal(offer.state, 'offered');
    assert.equal(offer.starts, time('09:30'));
    assert.deepEqual(reopened.db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally {
    await new Promise(resolve => restarted.close(resolve));
    reopened.db.close();
  }
});

test('nâng cấp ẩn phòng nhóm, giữ lịch sử và thông báo lượt bị hủy', async t => {
  const app = await fixture(t, { disk:true, serverOptions:{ sweepMs:60_000 } });
  const [student, other, staff] = await Promise.all(['sinhvien','sinhvien2','thuthu'].map(app.login));
  const actor = cookie => app.library.viewer(cookie.split('=')[1]);
  const db = app.library.db;
  const room = 'T1-P01';
  db.prepare('INSERT INTO seats VALUES(?,2,0,3,0,0,0,NULL,1)').run(room);
  db.prepare('INSERT INTO rooms VALUES(?,6,1,0)').run(room);
  const insert = db.prepare("INSERT INTO bookings(seat_id,user_id,kind,status,starts,ends,created,checkin_deadline) VALUES(?,?,'online',?,?,?,?,?)");
  const future = insert.run(room, actor(student).id, 'reserved', start, end, time('08:00'), time('09:15')).lastInsertRowid;
  const history = insert.run(room, actor(student).id, 'completed', time('08:00'), time('08:30'), time('08:00'), time('08:15')).lastInsertRowid;
  db.prepare('INSERT INTO room_groups VALUES(?,?)').run(future, 3);
  db.prepare('INSERT INTO room_groups VALUES(?,?)').run(history, 3);
  db.prepare('INSERT INTO visits VALUES(?,?)').run(history, time('08:00'));
  db.prepare("INSERT INTO audit(actor,booking_id,action,at) VALUES(?,?,'checkin',?)").run(actor(staff).id, history, time('08:00'));
  db.prepare("INSERT INTO waitlist(user_id,zone_id,starts,ends,state,room_id,members) VALUES(?,2,?,?,'waiting',?,3)")
    .run(actor(other).id, start, end, room);
  const chair = (await app.book(student, { ...defaults, starts:end, ends:time('11:00') })).body;
  const reopened = openLibrary(app.path, { clock: () => time('08:59') });
  try {
    const mine = reopened.history(actor(student), null, true);
    assert.equal(mine.find(item => item.id === future).status, 'cancelled');
    assert.equal(mine.find(item => item.id === history).status, 'completed');
    assert.equal(mine.find(item => item.id === chair.id).status, 'reserved');
    assert.equal(reopened.db.prepare('SELECT members FROM room_groups WHERE booking_id=?').get(history).members, 3);
    assert.equal(reopened.db.prepare('SELECT COUNT(*) AS count FROM audit WHERE booking_id=?').get(history).count, 1);
    assert.equal(reopened.available({ starts:start, ends:end }).seats.length, 33);
    assert.equal(reopened.adminData(actor(staff)).seats.some(item => item.id === room), false);
    assert.throws(() => reopened.booking(actor(student), { ...defaults, seat_id:room }), /chưa được đưa vào phục vụ/);
    assert.equal(reopened.extras.report(actor(staff),'2026-12-07','2026-12-07').find(row => row.zone_id === 2 && row.hour === 8).used_minutes, 0);
    assert.ok(reopened.extras.personal(actor(student)).notifications.some(item => item.title === 'Thư viện đã ngừng đặt phòng nhóm'));
    assert.ok(reopened.extras.personal(actor(other)).notifications.some(item => item.title === 'Đã kết thúc chờ phòng nhóm'));
    assert.deepEqual(reopened.db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally {
    reopened.db.close();
  }
});

test('ghế cá nhân, QR hướng dẫn nhận chỗ tại quầy, báo sự cố và xuất CSV', async t => {
  const app = await fixture(t);
  const [one, two, staff] = await Promise.all(['sinhvien','sinhvien2','thuthu'].map(app.login));
  const seat = { ...defaults, seat_id: 'T1-B01' };
  const reserved = await app.book(one, seat);
  assert.equal(reserved.status, 201);
  const qr = await fetch(app.host + '/api/qr/' + seat.seat_id, { method: 'POST', headers: { cookie: staff } });
  assert.equal(qr.status, 200);
  assert.equal(qr.headers.get('content-type'), 'image/gif');
  assert.match(Buffer.from(await qr.arrayBuffer()).toString('ascii', 0, 6), /^GIF8[79]a$/);
  const token = app.library.db.prepare('SELECT token FROM seat_qr WHERE seat_id=?').get(seat.seat_id).token;
  const checkin = cookie => app.api('/check-in', { method: 'POST', cookie, body: { token } });
  assert.equal((await checkin(one)).status, 403);
  assert.equal((await app.edit(staff, reserved.body.id, { action: 'approve' })).status, 200);
  assert.equal((await app.edit(staff, reserved.body.id, { action: 'checkin' })).status, 200);
  app.at('09:02');
  assert.equal((await checkin(two)).status, 403);
  assert.equal((await checkin(one)).status, 403);
  assert.equal((await app.edit(staff, reserved.body.id, { action: 'checkin' })).status, 409);
  assert.equal((await app.availability(seat.seat_id)).status, 'active');
  assert.equal((await app.api('/personal/issue', { method: 'POST', cookie: one, body: {
    seat_id: seat.seat_id, category: 'photo', detail: 'Ảnh cần cập nhật' } })).status, 200);
  assert.equal((await app.api('/issues', { cookie: two })).status, 403);
  const issue = (await app.api('/issues', { cookie: staff })).body[0];
  assert.equal(issue.category, 'photo');
  assert.equal((await app.api('/personal/resolve', { method: 'POST', cookie: staff, body: { id: issue.id } })).status, 200);
  app.at('09:30');
  const query = 'from=2026-12-07&to=2026-12-07';
  assert.equal((await app.api('/report?' + query, { cookie: one })).status, 403);
  const report = (await app.api('/report?' + query, { cookie: staff })).body;
  const group = report.find(item => item.floor === 'Tầng 1' && item.zone === 'Dãy B · Trong phòng' && item.hour === 9);
  assert.equal(group.used_minutes, 30);
  assert.equal(report.find(item => item.zone === 'Dãy B · Trong phòng' && item.hour === 8).used_minutes, 0);
  const csv = await fetch(app.host + '/api/report?' + query + '&format=csv', { headers: { cookie: staff } });
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(await csv.text(), /Tỷ lệ/);
});

test('giờ bắt đầu được gợi ý theo toàn bộ thời lượng đang chọn', async t => {
  const app = await fixture(t);
  const student = await app.login('sinhvien');
  const admin = await app.login('admin');
  assert.equal((await app.book(student, { ...defaults, starts: end, ends: time('11:00') })).status, 201);

  const hour = await app.availability(defaults.seat_id);
  assert.ok(hour.slots.includes(time('09:00')));
  assert.ok(!hour.slots.includes(time('09:30')));
  assert.ok(hour.slots.includes(time('11:00')));
  assert.ok(!hour.slots.includes(time('20:30')));

  const halfHour = await app.availability(defaults.seat_id, start, time('09:30'));
  assert.ok(halfHour.slots.includes(time('09:30')));
  assert.ok(halfHour.slots.includes(time('20:30')));
  assert.equal((await app.admin(admin, 'holiday', { date: '2026-12-07', name: 'Nghỉ thử' })).status, 200);
  assert.deepEqual((await app.availability(defaults.seat_id)).slots, []);
});

test('dữ liệu mới chỉ có một tầng và dữ liệu cũ giữ lịch sử khi bỏ ảnh minh họa', async t => {
  const fresh = await fixture(t);
  assert.equal(fresh.library.catalog().floors.length, 1);
  const freshSeats = fresh.library.available({ starts: start, ends: end }).seats;
  assert.equal(fresh.library.catalog().roomLayout, true);
  assert.equal(freshSeats.length, 33);
  assert.deepEqual([0, 1, 2].map(y => freshSeats.filter(seat => seat.y === y).length), [11, 11, 11]);
  assert.deepEqual(freshSeats.filter(seat => seat.y === 2).map(seat => seat.id),
    Array.from({ length: 11 }, (_, index) => 'T1-B' + (index + 12)));
  assert.equal(freshSeats.some(seat => seat.id === 'T1-P01'), false);
  assert.ok(freshSeats.every(seat => seat.floor_id === 1 && seat.photo === null));
  assert.equal((await fetch(fresh.host + '/library.png')).status, 404);

  const old = await fixture(t, { disk: true, legacy: true });
  const [student, staff, admin] = await Promise.all(['sinhvien','thuthu','admin'].map(old.login));
  assert.deepEqual(old.library.catalog().floors.map(floor => floor.id), [1]);
  assert.equal(old.library.catalog().zones[0].photo, null);
  assert.equal((await old.availability('T1-A01')).photo, null);
  assert.equal((await old.availability('T1-A02')).photo, '/media/real-photo');
  assert.equal(await old.availability('T2-A01'), undefined);
  assert.equal((await old.book(student, { ...defaults, seat_id: 'T2-A01' })).status, 404);
  assert.equal((await old.admin(admin, 'floor', { name: 'Tầng mới' })).status, 400);
  const staffSchedule = await old.api('/bookings?date=2026-12-07', { cookie: staff });
  assert.ok(staffSchedule.body.some(booking => booking.seat_id === 'T2-A01' && booking.status === 'completed'));
  assert.equal((await old.book(student)).status, 201);
  assert.deepEqual(old.library.db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('khôi phục mật khẩu bằng mã email thu hồi phiên cũ và không lộ email chưa đăng ký', async t => {
  let delivered = [];
  const mail = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    delivered.push(JSON.parse(body));
    response.writeHead(200).end();
  });
  await new Promise(resolve => mail.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => mail.close(resolve)));
  const app = await fixture(t, { serverOptions: { mailGateway: 'http://127.0.0.1:' + mail.address().port,
    mailKey: 'test-key' } });
  const old = await app.login('sinhvien');
  const email = 'sinhvien@thu-vien.example';
  assert.equal((await app.api('/password-reset/request', { method: 'POST', body: { email: 'absent@st.vju.ac.vn' } })).status, 200);
  assert.equal(delivered.length, 0);
  assert.equal((await app.api('/password-reset/request', { method: 'POST', body: { email } })).status, 200);
  const code = /([0-9]{6})/.exec(delivered[0].text)[1];
  assert.equal((await app.api('/password-reset/confirm', { method: 'POST', body: {
    email, code: '000000', password: '87654321', confirmPassword: '87654321' } })).status, 400);
  assert.equal((await app.api('/password-reset/confirm', { method: 'POST', body: {
    email, code, password: '87654321', confirmPassword: '87654321' } })).status, 200);
  assert.equal((await app.api('/catalog', { cookie: old })).body.viewer, null);
  assert.equal((await app.api('/password-reset/confirm', { method: 'POST', body: {
    email, code, password: '11111111', confirmPassword: '11111111' } })).status, 400);
  assert.equal((await app.api('/login', { method: 'POST', body: { email, password: '87654321' } })).status, 200);
});


test('phòng kỹ thuật thêm số lượng theo loại và xem lịch chỗ ngồi chỉ đọc', async t => {
  const app = await fixture(t);
  const [student, librarian, technical] = await Promise.all(['sinhvien','thuthu','kythuat'].map(app.login));
  const before = (await app.api('/equipment', { cookie: technical })).body;
  const mic = before.types.find(type => type.name === 'Mic');
  assert.equal((await app.api('/equipment/configure', { method:'POST', cookie: student,
    body:{ type:'stock', name:'Mic', quantity:3 } })).status, 403);
  assert.equal((await app.api('/equipment/configure', { method:'POST', cookie: technical,
    body:{ type:'stock', name:'Mic', quantity:3 } })).status, 200);
  assert.equal((await app.api('/equipment', { cookie: technical })).body.types.find(type => type.id === mic.id).total, mic.total + 3);
  assert.equal((await app.api('/equipment/configure', { method:'POST', cookie: technical,
    body:{ type:'stock', name:'Bảng vẽ', quantity:2 } })).status, 200);
  assert.equal((await app.api('/equipment', { cookie: technical })).body.types.find(type => type.name === 'Bảng vẽ').total, 2);
  assert.equal((await app.api('/equipment/configure', { method:'POST', cookie: technical,
    body:{ type:'stock', name:'Mic', quantity:101 } })).status, 400);
  assert.equal((await app.book(student)).status, 201);
  const query='/bookings?date=2026-12-07';
  const librarianHistory=await app.api(query,{cookie:librarian});
  const technicalHistory=await app.api(query,{cookie:technical});
  assert.equal(technicalHistory.status,200);
  assert.equal(technicalHistory.body[0].id,librarianHistory.body[0].id);
  assert.equal(technicalHistory.body[0].student_code,'SV001');
  assert.equal((await app.edit(technical,technicalHistory.body[0].id,{action:'cancel'})).status,404);
  assert.equal((await app.api('/dispatch-queue',{cookie:technical})).status,403);
});
