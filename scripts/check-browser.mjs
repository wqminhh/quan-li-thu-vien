import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomInt } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { openLibrary } from '../library.mjs';
import { makeServer } from '../server.mjs';

const fixed = Date.parse('2026-12-07T08:59:00+07:00');
let now = fixed;
const evidence = process.env.EVIDENCE_DIR || 'shots';
await mkdir(evidence, { recursive: true });
const demoPassword = Array.from({ length: 12 }, () => randomInt(10)).join('');
const library = openLibrary(':memory:', { demo: true, demoPassword, clock: () => now });
const staffFixture = library.viewer(library.login('thuthu@thu-vien.example', demoPassword));
library.booking(staffFixture, { kind: 'block', seat_id: 'T1-A03',
  starts: Date.parse('2026-12-07T10:00:00+07:00'), ends: Date.parse('2026-12-07T11:00:00+07:00') });
const server = makeServer(library);
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const profile = await mkdtemp(join(tmpdir(), 'thu-vien-browser-'));
const chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new','--user-data-dir=' + profile,'--remote-debugging-port=0','--disable-gpu','--no-first-run','about:blank'],
  { stdio: 'ignore', windowsHide: true });
let socket;
const errors = [];

async function ready(callback, description) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const value = await callback();
    if (value) return value;
    await wait(125);
  }
  throw new Error('Hết thời gian chờ ' + description + ' · ' + errors.join(' | '));
}

try {
  const [port, path] = (await ready(() => readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => ''), 'Chrome')).trim().split(/\r?\n/);
  socket = new WebSocket('ws://127.0.0.1:' + port + path);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let serial = 0;
  const requests = new Map();
  socket.addEventListener('message', event => {
    const result = JSON.parse(event.data);
    if (result.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(result.params.exceptionDetails));
    if (!requests.has(result.id)) return;
    const { resolve, reject } = requests.get(result.id);
    requests.delete(result.id);
    if (result.error) reject(new Error(result.error.message));
    else resolve(result.result);
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++serial;
    requests.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  async function tab(width, height, mobile, url = base) {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    const evaluate = async expression => {
      const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.result.description);
      return result.result.value;
    };
    const click = selector => evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()');
    const until = (expression, label) => ready(() => evaluate(expression), label);
    const screenshot = async name => {
      const result = await call('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(evidence, name), Buffer.from(result.data, 'base64'));
    };
    await call('Runtime.enable');
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await call('Page.navigate', { url });
    try { await until('!!document.querySelector("[data-seat]")', 'sơ đồ'); }
    catch (error) { throw new Error(error.message + ' · ' + await evaluate('document.querySelector("#toast")?.textContent + " | " + document.querySelector("#map-content")?.textContent + " | " + document.querySelector("#space")?.innerHTML')); }
    return { evaluate, click, until, screenshot };
  }
  async function login(page, key) {
    await page.click('#account');
    await page.click('.auth-demo summary');
    await page.click('[data-demo="' + key + '"]');
    await page.evaluate('document.querySelector("#auth-password").value = ' + JSON.stringify(demoPassword));
    await page.evaluate('document.querySelector(".auth-form").requestSubmit()');
    await page.until('!document.querySelector("dialog").open && !document.querySelector("#account").textContent.includes("Đăng nhập")', 'đăng nhập');
  }
  const mobile = await tab(390, 844, true);
  const staff = await tab(1440, 900, false);
  assert.equal(await mobile.evaluate('document.documentElement.scrollWidth'), 390);
  assert.equal(await staff.evaluate('document.documentElement.scrollWidth === document.documentElement.clientWidth'), true);
  assert.equal(await mobile.evaluate('document.querySelector("#floor-label").textContent.trim()'), 'Phòng 501');
  assert.equal(await mobile.evaluate('document.querySelector(".room-wall").textContent'), 'Cửa sổ · Dãy A');
  assert.equal(await mobile.evaluate('document.querySelector(".amenity-filters") === null'), true);
  assert.equal(await staff.evaluate('document.querySelector("[data-seat=T1-B22] span").textContent'), 'B22');
  assert.equal(await staff.evaluate('document.querySelectorAll(".room-seats [data-seat]").length'), 33);
  assert.equal(await staff.evaluate('document.querySelectorAll(".room-fixtures span").length'), 3);
  assert.equal(await staff.evaluate('document.querySelector(".room-desk").textContent'), 'Quầy thủ thư');
  assert.equal(await staff.evaluate('document.querySelector(".room-scroll").scrollWidth === document.querySelector(".room-scroll").clientWidth'), true);
  assert.match(await mobile.evaluate('document.querySelector(".room-door").textContent'), /Cửa ra vào/);
  await mobile.until('document.querySelector(".brand-logo").naturalWidth > 0', 'logo VJU');
  assert.equal(await mobile.evaluate('document.querySelectorAll("img:not(.brand-logo)").length'), 0);
  assert.equal(await mobile.evaluate('document.querySelector("link[rel=icon]").getAttribute("href")'), '/vju-icon.png');
  assert.equal(await mobile.evaluate('document.querySelector(".room-scroll").scrollWidth > document.querySelector(".room-scroll").clientWidth'), true);
  await mobile.evaluate('document.querySelector(".room-scroll").scrollLeft = 230');
  await mobile.click('[data-seat="T1-A11"]');
  assert.equal(await mobile.evaluate('document.querySelector("#detail h2").textContent'), 'T1-A11');
  assert.ok(await mobile.evaluate('document.querySelector(".room-scroll").scrollLeft > 0'));
  await mobile.evaluate('document.querySelector(".room-scroll").scrollLeft = 0; window.scrollTo(0, 0)');
  assert.equal(await mobile.evaluate('document.querySelector(".hero-credit,.hero-image")'), null);
  await wait(500);
  await staff.screenshot('one-floor-desktop.png');
  await mobile.screenshot('one-floor-mobile.png');
  await mobile.click('#register');
  await mobile.until('document.activeElement.name === "email"', 'ô email đăng ký');
  assert.equal(await mobile.evaluate('document.querySelector("#connection").hidden'), true);
  await mobile.screenshot('register-mobile.png');
  await mobile.click('.modal-close');
  await mobile.click('[data-seat="T1-A03"]');
  await mobile.click('#reserve');
  await mobile.evaluate('document.querySelector("[name=email]").value = "ban_doc@vju.ac.vn"');
  await mobile.click('#switch-auth');
  assert.equal(await mobile.evaluate('document.querySelector("[name=email]").validity.customError'), true);
  await mobile.evaluate(`(() => {
    const form = document.querySelector('.auth-form');
    form.elements.email.value = 'ban_doc@st.vju.ac.vn';
    form.elements.password.value = '9081726354';
    form.elements.confirmPassword.value = '01234568';
    form.elements.confirmPassword.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  assert.equal(await mobile.evaluate('document.querySelector("[name=confirmPassword]").validity.customError'), true);
  await mobile.evaluate('document.querySelector("[name=confirmPassword]").value = "9081726354"');
  await mobile.evaluate('document.querySelector("[name=confirmPassword]").dispatchEvent(new Event("input", { bubbles: true }))');
  await mobile.click('#show-password');
  assert.equal(await mobile.evaluate('document.querySelector("#auth-password").type'), 'text');
  await mobile.click('.auth-form [type=submit]');
  await mobile.until('document.querySelector("#modal-title")?.textContent === "Xác nhận đặt chỗ"', 'tiếp tục ghế đang chọn sau đăng ký');
  assert.match(await mobile.evaluate('document.querySelector("dialog").textContent'), /T1-A03.*09:00 – 10:00/s);
  await mobile.click('.modal-close');
  await mobile.click('#account');
  await mobile.evaluate('document.querySelector("#profile-form [name=name]").value = "Hà An"');
  await mobile.click('#profile-form [type=submit]');
  await mobile.until('!document.querySelector("dialog").open && document.querySelector("#account").textContent.includes("Hà An")', 'lưu tên hồ sơ');
  await mobile.click('#account');
  await mobile.click('#edit-password');
  await mobile.evaluate(`(() => {
    const form = document.querySelector('.auth-form');
    form.elements.currentPassword.value = '9081726354';
    form.elements.newPassword.value = form.elements.confirmPassword.value = '90817263540';
  })()`);
  await mobile.click('.auth-form [type=submit]');
  await mobile.until('!!document.querySelector("#logout")', 'đổi mật khẩu');
  await mobile.click('#logout');
  await mobile.until('!document.querySelector("#register").hidden', 'đăng xuất');
  await mobile.click('#account');
  await mobile.evaluate('document.querySelector("[name=email]").value = "ban_doc@st.vju.ac.vn"');
  await mobile.evaluate('document.querySelector("#auth-password").value = "90817263540"');
  await mobile.click('.auth-form [type=submit]');
  await mobile.until('!document.querySelector("dialog").open && document.querySelector("#account").textContent.includes("Hà An")', 'đăng nhập lại');
  await mobile.click('[data-seat="T1-A03"]');
  assert.equal(await mobile.evaluate('document.querySelector("#detail h2").textContent'), 'T1-A03');
  assert.equal(await mobile.evaluate('!!document.querySelector("#detail img")'), false);
  await mobile.until('!document.querySelector("#reserve").disabled', 'bản đồ 60 phút');
  const early = String(Date.parse('2026-12-07T09:00:00+07:00'));
  const halfHour = String(Date.parse('2026-12-07T09:30:00+07:00'));
  const suggested = stamp => '[data-slot="' + stamp + '"]';
  const exists = (page, selector) => page.evaluate('!!document.querySelector(' + JSON.stringify(selector) + ')');
  assert.equal(await exists(mobile, suggested(early)), true);
  assert.equal(await exists(mobile, suggested(halfHour)), false);
  await mobile.evaluate(`(() => {
    const original = window.fetch;
    window.fetch = (url, ...rest) => {
      if (!String(url).startsWith('/api/availability')) return original(url, ...rest);
      window.fetch = original;
      return new Promise(resolve => { window.releaseAvailability = () => resolve(original(url, ...rest)); });
    };
    const duration = document.querySelector('#duration');
    duration.value = '30';
    duration.dispatchEvent(new Event('change'));
  })()`);
  assert.equal(await mobile.evaluate('document.querySelector("#map-content").getAttribute("aria-busy")'), 'true');
  assert.equal(await mobile.evaluate('document.querySelector("#reserve").disabled'), true);
  await mobile.click('#reserve');
  assert.equal(await mobile.evaluate('document.querySelector("dialog").open'), false);
  await mobile.evaluate('window.releaseAvailability()');
  await mobile.until('!!document.querySelector(' + JSON.stringify(suggested(halfHour)) + ')', 'gợi ý 30 phút');
  await mobile.click(suggested(halfHour));
  await mobile.until('document.querySelector("#map-period").textContent.includes("09:30 – 10:00") && !document.querySelector("#reserve").disabled',
    'khoảng gợi ý khớp sơ đồ');
  assert.equal(await mobile.evaluate('document.querySelector("#duration").value'), '30');
  const bookingsBeforeReview=library.db.prepare('SELECT COUNT(*) AS count FROM bookings').get().count;
  await mobile.click('#reserve');
  assert.match(await mobile.evaluate('document.querySelector("dialog").textContent'), /T1-A03.*09:30 – 10:00/s);
  await mobile.screenshot('booking-confirm-mobile.png');
  assert.equal(library.db.prepare('SELECT COUNT(*) AS count FROM bookings').get().count,bookingsBeforeReview);
  await mobile.click('#cancel-booking');
  assert.equal(library.db.prepare('SELECT COUNT(*) AS count FROM bookings').get().count,bookingsBeforeReview);
  await mobile.click('#reserve');
  await mobile.evaluate('document.querySelector(".modal form").requestSubmit()');
  await mobile.until('document.querySelector("#modal-title")?.textContent.includes("Chờ duyệt")', 'giữ chỗ chờ duyệt');
  await mobile.click('#view-own');
  await mobile.until('document.querySelector("#records")?.textContent.includes("T1-A03")', 'lịch cá nhân');
  await mobile.click('nav [data-page="dat-cho"]');
  await mobile.until('document.querySelector("[data-seat=T1-A03]")?.textContent.includes("Đã đặt")', 'trạng thái đã đặt');

  await login(staff, 'thuthu');
  await staff.click('nav [data-page="dieu-phoi"]');
  await staff.until('!!document.querySelector("#walk-start")', 'trang điều phối');
  await staff.click('[data-seat="T1-A03"]');
  await staff.click('#seat-agenda');
  await staff.until('document.querySelector("#records")?.textContent.includes("ban_doc@st.vju.ac.vn")', 'thông tin người đặt theo ghế');
  await staff.click('#notifications');
  await staff.until('document.querySelector("#notification-list")?.textContent.includes("Có lượt đặt chờ duyệt")', 'thông báo cho thủ thư');
  await staff.click('.modal-close');
  await mobile.click('#notifications');
  await staff.click('[data-action="approve"]');
  await staff.evaluate('document.querySelector(".modal form").requestSubmit()');
  await staff.until('!!document.querySelector("[data-action=checkin]")', 'xác nhận đã đến là thao tác riêng');
  await mobile.until('document.querySelector("#notification-list")?.textContent.includes("Đã duyệt nhận chỗ")', 'thông báo duyệt trước');
  await staff.click('[data-action="deny"]');
  await staff.evaluate('document.querySelector(".modal form").requestSubmit()');
  await staff.until('document.querySelector("#records")?.textContent.includes("Từ chối nhận chỗ")', 'hiển thị quyết định');
  await mobile.until('document.querySelector("#notification-list")?.textContent.includes("Đã từ chối nhận chỗ")', 'thông báo từ chối theo thời gian thực');
  await mobile.click('#read-notifications');
  await mobile.until('document.querySelector("#unread-count").hidden', 'đánh dấu đã đọc');
  await mobile.click('.modal-close');
  await staff.evaluate('const field = document.querySelector("#agenda-seat"); field.value = ""; field.dispatchEvent(new Event("input"));');
  await staff.click('#walk-start');
  await staff.until('document.querySelector("#map-period").textContent.includes("Từ hiện tại")', 'sơ đồ trực tiếp');
  await staff.click('[data-seat="T1-A05"]');
  await staff.click('#reserve');
  await staff.evaluate('document.querySelector(".modal form").requestSubmit()');
  await staff.until('document.querySelector("#records")?.textContent.includes("T1-A05")', 'lượt trực tiếp');
  await mobile.until('document.querySelector("[data-seat=T1-A05]")?.textContent.includes("Đang sử dụng")', 'cập nhật SSE trên điện thoại');
  await mobile.evaluate('window.scrollTo(0, document.querySelector("#map-title").getBoundingClientRect().top + scrollY - 24)');
  await mobile.screenshot('student-realtime.png');
  await staff.evaluate('document.querySelector("#records").scrollIntoView({block:"end"})');
  await staff.screenshot('staff-dispatch.png');
  await staff.click('nav [data-page="quan-tri"]');
  await staff.until('!!document.querySelector("[data-card=seat] .editor")', 'trang quản trị chỗ');
  assert.equal(await staff.evaluate('!!document.querySelector("[data-card=account]")'), false);
  const studentFixture = library.viewer(library.login('sinhvien2@thu-vien.example', demoPassword));
  const late = library.booking(studentFixture, { seat_id: 'T1-A02',
    starts: Date.parse('2026-12-07T09:00:00+07:00'), ends: Date.parse('2026-12-07T10:00:00+07:00') });
  const next = library.booking(studentFixture, { seat_id: 'T1-A02',
    starts: Date.parse('2026-12-07T10:00:00+07:00'), ends: Date.parse('2026-12-07T11:00:00+07:00') });
  library.editBooking(staffFixture, next.id, { action: 'approve' });
  const secondStaff = await tab(1024, 850, false);
  await login(secondStaff, 'thuthu');
  await secondStaff.click('nav [data-page="dieu-phoi"]');
  now = Date.parse('2026-12-07T09:16:00+07:00');
  await staff.click('#notifications');
  await staff.until('document.querySelector("#notification-list")?.textContent.includes("Lượt đặt quá hạn check-in")', 'thông báo quá hạn');
  await staff.click('[data-open-booking]');
  await staff.until('document.activeElement.id === "booking-' + late.id + '"', 'mở đúng lượt quá hạn từ thông báo');
  const lateRow = '[data-queue-group="overdue"] [data-queue-booking="' + late.id + '"]';
  await secondStaff.until('!!document.querySelector(' + JSON.stringify(lateRow) + ')', 'cả hai phiên thấy lượt quá hạn');
  await staff.click('#queue-jump');
  await staff.screenshot('dispatch-queue.png');
  await staff.click(lateRow + ' button');
  await staff.evaluate('document.querySelector(".modal form").requestSubmit()');
  await staff.until('document.querySelector("#booking-' + late.id + '")?.textContent.includes("Quá hạn check-in") && !document.querySelector("[data-action=cancel-no-show]")', 'hủy chỗ quá hạn');
  await secondStaff.until('!document.querySelector(' + JSON.stringify(lateRow) + ')', 'lượt đã hủy biến mất ở phiên còn lại');
  const slot = { seat_id: 'T1-A02', starts: Date.parse('2026-12-07T09:30:00+07:00'), ends: next.starts };
  assert.equal(await mobile.evaluate(`fetch('/api/bookings', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(${JSON.stringify(slot)})}).then(r=>r.status)`), 201);
  await mobile.click('nav [data-page="cho-cua-toi"]');
  await mobile.until('!!document.querySelector("[data-action=reschedule]")', 'sinh viên thấy nút đổi chỗ');
  await mobile.click('[data-action=reschedule]');
  await mobile.until('!!document.querySelector("#reschedule-form option[value=T1-A04]")', 'tải ghế trống để đổi');
  await mobile.evaluate(`(() => {
    const seat = document.querySelector('#reschedule-form [name=seat_id]');
    seat.value = 'T1-A04';
    seat.dispatchEvent(new Event('change'));
  })()`);
  assert.match(await mobile.evaluate('document.querySelector("dialog").textContent'), /Lượt hiện tại · T1-A02.*Lượt mới · T1-A04/s);
  await mobile.screenshot('reschedule-booking.png');
  await mobile.click('#reschedule-form [type=submit]');
  await mobile.until('!document.querySelector("dialog").open && document.querySelector("#records").textContent.includes("T1-A04")', 'đổi ghế thành công');
  now = Date.parse('2026-12-07T09:49:00+07:00');
  await secondStaff.until('!!document.querySelector("[data-queue-group=overdue] [data-queue-booking]")', 'đồng hồ làm lượt chưa đến quá hạn');
  const dueRow = '[data-queue-group="due"] [data-queue-booking="' + next.id + '"]';
  assert.equal(await secondStaff.evaluate('!!document.querySelector(' + JSON.stringify(dueRow) + ')'), false);
  now = Date.parse('2026-12-07T09:50:00+07:00');
  await secondStaff.until('!!document.querySelector(' + JSON.stringify(dueRow) + ')', 'tự chuyển nhóm khi mở cửa sổ check-in');

  async function loginReader(page, password) {
    await page.click('#account');
    await page.evaluate(`(() => {
      const form = document.querySelector('.auth-form');
      form.elements.email.value = 'ban_doc@st.vju.ac.vn';
      form.elements.password.value = ${JSON.stringify(password)};
      form.requestSubmit();
    })()`);
    await page.until('!document.querySelector("dialog").open && document.querySelector("#register").hidden',
      'đăng nhập sinh viên');
  }
  const secondSession = await tab(1024, 850, false);
  await loginReader(secondSession, '90817263540');
  await mobile.click('nav [data-page="cho-cua-toi"]');
  const visibleBooking = 'document.querySelector("#records")?.textContent.includes("T1-A03")';
  await mobile.until(visibleBooking, 'lịch cá nhân trước khi mất phiên');
  await mobile.evaluate(`(() => {
    const original = window.fetch;
    window.fetch = async (url, ...options) => {
      const result = await original(url, ...options);
      if (String(url) !== '/api/bookings?mine=1' || !result.ok || window.releaseBookingResponse) return result;
      return new Promise(resolve => { window.releaseBookingResponse = () => resolve(result); });
    };
  })()`);
  await secondSession.click('#account');
  await secondSession.evaluate(`(() => {
    const form = document.querySelector('#profile-form');
    form.elements.name.value = 'Hà An';
    form.requestSubmit();
  })()`);
  await secondSession.until('!document.querySelector("dialog").open', 'lưu hồ sơ để đồng bộ');
  await mobile.until('typeof window.releaseBookingResponse === "function"', 'giữ phản hồi lịch cũ trong mạng');
  await mobile.click('#account');
  assert.ok(await mobile.evaluate('!!document.querySelector("#profile-form")'));
  await secondSession.click('#account');
  await secondSession.click('#edit-password');
  await secondSession.evaluate(`(() => {
    const form = document.querySelector('.auth-form');
    form.elements.currentPassword.value = '90817263540';
    form.elements.newPassword.value = form.elements.confirmPassword.value = '91817263540';
    form.requestSubmit();
  })()`);
  await secondSession.until('!!document.querySelector("#logout")', 'đổi mật khẩu ở phiên B');
  await mobile.until('!!document.querySelector("#own-login") && !document.querySelector("dialog").open', 'ẩn hồ sơ và yêu cầu đăng nhập ở phiên A');
  await mobile.evaluate('window.releaseBookingResponse()');
  await wait(150);
  assert.equal(await mobile.evaluate('document.querySelector("#records") === null && document.querySelector("#dialog-content").textContent === ""'), true);
  await loginReader(mobile, '91817263540');
  await mobile.until(visibleBooking, 'đăng nhập lại tải đúng lịch');

  await mobile.evaluate(`(() => {
    const original = window.fetch;
    const pending = [];
    window.fetch = (url, ...options) => String(url) === '/api/catalog'
      ? new Promise(resolve => pending.push(() => resolve(original(url, ...options)))) : original(url, ...options);
    window.resumeCatalog = () => {
      window.fetch = original;
      pending.forEach(resume => resume());
    };
  })()`);
  await secondSession.click('#edit-password');
  await secondSession.evaluate(`(() => {
    const form = document.querySelector('.auth-form');
    form.elements.currentPassword.value = '91817263540';
    form.elements.newPassword.value = form.elements.confirmPassword.value = '92817263540';
    form.requestSubmit();
  })()`);
  await secondSession.until('!!document.querySelector("#logout")', 'thu hồi phiên để thử phản hồi 401 trực tiếp');
  await mobile.click('#account');
  await mobile.evaluate('document.querySelector("#profile-form").requestSubmit()');
  await mobile.until('!!document.querySelector("#own-login") && !document.querySelector("dialog").open', 'xóa hồ sơ sau phản hồi 401');
  await mobile.evaluate('window.resumeCatalog()');

  const admin = await tab(1024, 850, false);
  await login(admin, 'admin');
  assert.equal(await admin.evaluate("!document.querySelector('[data-page=lich-su]').hidden"), true);
  await admin.click('nav [data-page="lich-su"]');
  await admin.until('!!document.querySelector("#technical-history .record, #technical-history .empty")', 'quản trị xem lịch sử sử dụng');
  await admin.click('nav [data-page="quan-tri"]');
  await admin.until('!!document.querySelector("[data-card=rules] summary")', 'trang cấu hình quản trị');
  await admin.click('[data-card="rules"] summary');
  await admin.evaluate(`(() => {
    const form = document.querySelector('form[data-type="rules"]');
    form.elements.grace_minutes.value = form.elements.min_minutes.value;
    form.requestSubmit();
  })()`);
  await admin.until('!document.querySelector("#checkin-rule-error").hidden', 'giao diện từ chối hạn bằng thời lượng tối thiểu');
  assert.equal(library.catalog().rules.grace_minutes, 15);

  now = Date.parse('2026-12-08T09:00:00+07:00');
  library.booking(staffFixture, { kind: 'block', seat_id: 'T1-A02', starts: now, ends: now + 60 * 60_000 });
  library.booking(staffFixture, { kind: 'walkin', seat_id: 'T1-A01', minutes: 60 });
  library.booking(staffFixture, { kind: 'walkin', seat_id: 'T1-B01', minutes: 30 });
  now = Date.parse('2026-12-09T10:00:00+07:00');
  library.booking(staffFixture, { kind: 'walkin', seat_id: 'T1-A01', minutes: 30 });
  now = Date.parse('2026-12-09T11:00:00+07:00');
  await admin.click('nav [data-page="dieu-phoi"]');
  await admin.until('!!document.querySelector(".report-form")', 'mở thống kê');
  await admin.click('#staff-tools details:last-of-type summary');
  async function selectReport(from, to) {
    await admin.evaluate(`(() => {
      const form = document.querySelector('.report-form');
      form.elements.from.value = ${JSON.stringify(from)};
      form.elements.to.value = ${JSON.stringify(to)};
      form.requestSubmit();
    })()`);
  }
  await selectReport('2026-12-08','2026-12-09');
  await admin.until('!!document.querySelector("#peak-result")', 'biểu đồ từ dữ liệu nhiều ngày');
  assert.match(await admin.evaluate('document.querySelector("#peak-result").textContent'), /09:00–10:00 · 2,3%/);
  assert.equal(await admin.evaluate('document.querySelector("[data-hour=\\"9\\"] [data-series=\\"Dãy A\\"] span").textContent'), '4,8%');
  assert.equal(await admin.evaluate('document.querySelector("[data-hour=\\"9\\"] [data-series=\\"Dãy B\\"] span").textContent'), '1,1%');
  const csv = await admin.evaluate('fetch(document.querySelector("#download-report").href).then(r=>r.text())');
  assert.ok(csv.split('\r\n').some(line => line.includes('"Dãy A · Sát cửa sổ","9","1260","60","4.8"')));
  assert.ok(csv.split('\r\n').some(line => line.includes('"Dãy B · Trong phòng","9","2640","30","1.1"')));
  await admin.evaluate('document.querySelector("#peak-title").scrollIntoView({block:"start"})');
  await admin.screenshot('peak-hours-room501.png');
  await selectReport('2026-12-10','2026-12-10');
  await admin.until('document.querySelector(".peak-chart")?.textContent.includes("Không có giờ mở cửa hoặc công suất")', 'trạng thái báo cáo trống');

  const at = hhmm => Date.parse('2026-12-09T' + hhmm + ':00+07:00');
  for (let index = 2; index <= 11; index++) {
    library.booking(staffFixture, { kind:'block', seat_id:'T1-A' + String(index).padStart(2,'0'), starts:at('12:00'), ends:at('13:30') });
  }
  const missed = library.booking(studentFixture, { seat_id:'T1-A01', starts:at('12:00'), ends:at('13:00') });
  library.booking(studentFixture, { seat_id:'T1-A01', starts:at('13:00'), ends:at('13:30') });
  await secondSession.click('.modal-close');
  await secondSession.click('nav [data-page="dat-cho"]');

  async function joinWaitlist(start, duration, period) {
    await secondSession.until('!!document.querySelector("#start")', 'khung đặt trên sơ đồ');
    await secondSession.evaluate(`(() => {
      const duration = document.querySelector('#duration');
      duration.value = '${duration}';
      duration.dispatchEvent(new Event('change'));
    })()`);
    await secondSession.until(`[...document.querySelector('#start').options].some(option => Number(option.value) === ${start})`, 'khung để vào danh sách chờ');
    await secondSession.evaluate(`(() => {
      const start = document.querySelector('#start');
      start.value = '${start}';
      start.dispatchEvent(new Event('change'));
    })()`);
    await secondSession.until(`document.querySelector("#map-period").textContent.includes(${JSON.stringify(period)})
      && !!document.querySelector('[data-seat=T1-A01]') && !document.querySelector('#wait-button').disabled`, 'sơ đồ đã cập nhật khung chờ');
    await secondSession.click('[data-seat="T1-A01"]');
    await secondSession.until('!document.querySelector("#wait-button").hidden', 'hiện nút danh sách chờ khi dãy hết ghế');
    await secondSession.click('#wait-button');
    await secondSession.evaluate('document.querySelector(".modal form").requestSubmit()');
    await secondSession.until('!document.querySelector("dialog").open', 'đã vào hàng chờ ghế');
  }

  await joinWaitlist(at('12:00'), 60, '12:00 – 13:00');
  await joinWaitlist(at('13:00'), 30, '13:00 – 13:30');
  await secondSession.click('nav [data-page="cho-cua-toi"]');
  await secondSession.until('document.querySelector("#personal")?.textContent.includes("Đang chờ chỗ trống")', 'lượt chờ ghế hiển thị');
  now = at('12:15');
  const overdueRow = '[data-queue-group="overdue"] [data-queue-booking="' + missed.id + '"]';
  await admin.until('document.querySelector(' + JSON.stringify(overdueRow) + ')?.textContent.includes("Tự giải phóng lúc 12:20")', 'thủ thư thấy mốc tự giải phóng');
  server.closeStreams();
  now = at('12:20');
  library.sweep();
  library.extras.waiting();
  await secondSession.until('!!document.querySelector("[data-personal=confirm-wait]")', 'kết nối lại SSE và thấy lời mời nhận ghế');
  await admin.until('!document.querySelector(' + JSON.stringify(overdueRow) + ')', 'lượt quá hạn tự biến mất khỏi quầy');
  assert.match(await secondSession.evaluate('document.querySelector("#personal").textContent'), /12:30 – 13:00/);
  await secondSession.click('[data-personal="confirm-wait"]');
  await secondSession.until('document.querySelector("#records")?.textContent.includes("T1-A01")', 'nhận khung giờ còn lại');
  now = at('13:15');
  await secondSession.until('document.querySelector("#personal")?.textContent.includes("Phần thời gian còn lại không đủ")', 'hiện lý do kết thúc lượt chờ ngắn');
  await secondSession.evaluate('document.querySelector("#personal").scrollIntoView({block:"start"})');
  await secondSession.screenshot('seat-waitlist-expired.png');

  await secondSession.click('nav [data-page="dat-cho"]');
  await secondSession.evaluate("document.querySelector('#space').value='512'; document.querySelector('#space').dispatchEvent(new Event('change'))");
  await secondSession.until('document.querySelectorAll(".canteen-plan [data-seat]").length === 35', 'sơ đồ Phòng 512');
  assert.equal(await secondSession.evaluate('document.querySelectorAll(".canteen-table").length'),6);
  assert.equal(await secondSession.evaluate(`document.querySelector('[data-seat="T1-512-T01-1"] span').textContent`), 'T01-1');
  await secondSession.evaluate('document.querySelector(".canteen-plan").scrollIntoView({block:"start"})');
  await secondSession.screenshot('canteen-512.png');
  await secondSession.click('nav [data-page="dung-cu"]');
  await secondSession.until('document.querySelectorAll("[data-request]").length === 4', 'bốn loại dụng cụ cho sinh viên');
  assert.match(await secondSession.evaluate('document.querySelector(".equipment-type").textContent'), /Còn \d+ \/ \d+/);
  await secondSession.screenshot('equipment-student.png');
  const loansBeforeReview=library.db.prepare('SELECT COUNT(*) AS count FROM equipment_loans').get().count;
  await secondSession.click('[data-request]');
  await secondSession.until('document.querySelector("#modal-title")?.textContent === "Xác nhận mượn dụng cụ"', 'bước xem lại dụng cụ');
  await secondSession.screenshot('equipment-confirm.png');
  assert.equal(library.db.prepare('SELECT COUNT(*) AS count FROM equipment_loans').get().count,loansBeforeReview);
  await secondSession.click('#cancel-equipment');
  assert.equal(library.db.prepare('SELECT COUNT(*) AS count FROM equipment_loans').get().count,loansBeforeReview);
  await secondSession.click('[data-request]');
  await secondSession.evaluate('document.querySelector(".modal form").requestSubmit()');
  await secondSession.until('document.querySelector(".equipment-loan")?.textContent.includes("Chờ duyệt")', 'gửi yêu cầu một chạm');
  const technical = await tab(1024, 850, false);
  await login(technical, 'kythuat');
  await technical.until(`document.querySelector('[data-page="dat-cho"]').hidden`, 'ẩn menu chỗ ngồi cho phòng kỹ thuật');
  await technical.click('nav [data-page="dung-cu"]');
  await technical.until(`document.querySelector('[data-action="approve"]') !== null`, 'phòng kỹ thuật nhận yêu cầu');
  assert.equal(await technical.evaluate('document.querySelectorAll(".equipment-type").length'), 4);
  assert.equal(await technical.evaluate('document.querySelectorAll(".equipment-inventory .equipment-item").length'), 0);
  assert.equal(await technical.evaluate('Boolean(document.querySelector("#equipment-item [name=quantity]"))'), true);
  await technical.screenshot('equipment-technical.png');
  await technical.click('nav [data-page="lich-su"]');
  await technical.until('document.querySelector("#technical-history .record") !== null', 'phòng kỹ thuật xem lịch chỉ đọc');
  assert.equal(await technical.evaluate('document.querySelectorAll("#technical-history [data-action]").length'), 0);
  await technical.click('nav [data-page="dung-cu"]');
  await admin.click('nav [data-page="dung-cu"]');
  await admin.until('document.querySelector("#equipment-item")?.textContent.includes("Thêm dụng cụ")', 'quản trị dụng cụ');
  await admin.screenshot('equipment-admin.png');
  await mobile.click('nav [data-page="dat-cho"]');
  await mobile.evaluate("document.querySelector('#space').value='512'; document.querySelector('#space').dispatchEvent(new Event('change'))");
  await mobile.until('document.querySelectorAll(".canteen-plan [data-seat]").length === 35', 'sơ đồ Phòng 512 trên điện thoại');
  await mobile.screenshot('canteen-512-mobile.png');
  await loginReader(mobile, '92817263540');
  await mobile.click('nav [data-page="dung-cu"]');
  await mobile.until('document.querySelectorAll("[data-request]").length === 4', 'mượn dụng cụ trên điện thoại');
  await mobile.screenshot('equipment-student-mobile.png');

  const productionLibrary = openLibrary(':memory:', { demo: false, adminEmail: 'quantri@vju.ac.vn',
    adminPassword: 'MatKhauQuanTriAnToan!', clock: () => now });
  const productionServer = makeServer(productionLibrary, { allowUnverifiedRegistration: true });
  await new Promise(resolve => productionServer.listen(0, '127.0.0.1', resolve));
  try {
    const signup = await tab(390, 844, true, 'http://127.0.0.1:' + productionServer.address().port);
    await signup.until('!document.querySelector("#register").hidden', 'hiện nút đăng ký trên dữ liệu vận hành');
    await signup.click('#register');
    await signup.until('document.querySelector("#dialog-content")?.textContent.includes("Email chưa được xác minh")',
      'nhắc đối chiếu thẻ sinh viên khi đăng ký chưa xác minh');
    await signup.screenshot('register-unverified-mobile.png');
  } finally {
    productionServer.closeStreams();
    await new Promise(resolve => productionServer.close(resolve));
    productionLibrary.db.close();
  }

  assert.deepEqual(errors, []);
  const mode = await staff.evaluate('navigator.userAgent');
  console.log('Fixture: 2026-12-07 08:59 Asia/Ho_Chi_Minh (simulated clock).');
  console.log(mode);
  console.log('Sơ đồ phòng có 33 ghế, quầy thủ thư, cửa và ba kệ. Cuộn sơ đồ và chọn ghế trên điện thoại đều đạt.');
  console.log('Gợi ý 60/30 phút, khóa xác nhận khi đang tải và giữ nguyên thời lượng khi chọn gợi ý đều đạt.');
  console.log('Chrome: điện thoại 390 px, máy tính 1440 px, đặt online, lịch cá nhân, xếp trực tiếp, SSE và quyền giao diện đều đạt.');
  console.log('Hai phiên trình duyệt: phiên bị thu hồi xóa lịch và hộp thoại, bỏ phản hồi cũ và tải lại đúng lịch sau đăng nhập.');
  console.log('Biểu đồ Phòng 501: cao điểm 09:00–10:00 (2,3%), Dãy A 4,8%, Dãy B 1,1%; đối chiếu đúng số phút trong CSV.');
  console.log('Ghế cá nhân: quá hạn 12:15, tự giải phóng 12:20, nhận 12:30–13:00 sau khi SSE kết nối lại và hiển thị lý do lượt chờ ngắn kết thúc.');
  console.log('Đăng ký trên dữ liệu vận hành chưa có email gateway: nút hiển thị trên điện thoại và có hướng dẫn đối chiếu thẻ.');
} finally {
  socket?.close();
  chrome.kill();
  server.closeStreams();
  await new Promise(resolve => server.close(resolve));
  library.db.close();
  await rm(profile, { recursive: true, maxRetries: 6, retryDelay: 150, force: true }).catch(() => {});
}
