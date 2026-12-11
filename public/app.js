import { showAdmin } from './admin.js';
import { showEquipment } from './equipment.js';
import { personalPanel, staffTools } from './tools.js';

const paths = {
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  home: '<path d="m3 11 9-8 9 8M5 10v10h14V10m-9 10v-6h4v6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2"/>',
  users: '<circle cx="9" cy="7" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m1-16a3 3 0 0 1 0 6m2 4a4 4 0 0 1 3 4v2"/>',
  user: '<circle cx="12" cy="8" r="3"/><path d="M5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m10 3-.7 2.6-1.6.9L5 6l-2 3.5 2 1.9v1.2l-2 1.9L5 18l2.7-.5 1.6.9.7 2.6h4l.7-2.6 1.6-.9 2.7.5 2-3.5-2-1.9v-1.2l2-1.9L19 6l-2.7.5-1.6-.9L14 3z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h1m-1 6h1m-1 6h1"/>',
  door: '<path d="M6 21h12M8 21V3h8v18m-3-9h1"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>'
};
const labels = { free: 'Còn trống', reserved: 'Đã đặt', active: 'Đang sử dụng', blocked: 'Tạm ngưng',
  closed: 'Ngoài giờ', cancelled: 'Đã hủy', denied: 'Từ chối nhận chỗ', present: 'Đã xác nhận có mặt',
  released: 'Đã trả chỗ', expired: 'Quá hạn check-in', completed: 'Đã kết thúc' };
const arrivalInstruction = 'Đến quầy trước giờ đặt 5–10 phút và báo mã chỗ để thủ thư xác nhận bạn đã đến. Vào ngồi từ giờ đã đặt sau khi được xác nhận.';
const pages = { 'dat-cho': 'Đặt chỗ ngồi', 'cho-cua-toi': 'Chỗ của tôi', 'dung-cu': 'Mượn dụng cụ', 'lich-su': 'Lịch sử sử dụng', 'dieu-phoi': 'Điều phối', 'quan-tri': 'Quản trị' };
const minute = 60_000;
const day = 1_440 * minute;
const timeFormat = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dateFormat = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short' });
const $ = selector => document.querySelector(selector);
const time = value => timeFormat.format(value);
const dateLabel = value => dateFormat.format(value);
const dayStart = date => Date.parse(date + 'T00:00:00+07:00');
const zoneDate = value => new Date(value + 420 * minute).toISOString().slice(0, 10);
const clockLabel = minutes => String(Math.floor(minutes / 60)).padStart(2,'0') + ':' + String(minutes % 60).padStart(2,'0');
const selectedIf = value => value ? ' selected' : '';
const stateClass = value => value === 'active' ? 'active-state' : value;
const checked = value => value ? ' checked' : '';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>';
const badge = status => '<span class="badge ' + stateClass(status) + '">' + labels[status] + '</span>';
const modal = $('#dialog');
const state = { catalog: null, space: 501, zone: 0, seat: null, seats: [], last: null, page: '', view: 'map',
  walking: false, loading: false, requests: 0, agendaRequests: 0, favoriteIds: new Set(), personalRequest: 0 };
let toastTimer;
let refreshTimer;
let sessionVersion = 0;

async function api(path, method = 'GET', data) {
  const version = sessionVersion;
  const options = { method };
  if (data instanceof File) {
    options.headers = { 'Content-Type': data.type };
    options.body = data;
  } else if (method !== 'GET') {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data || {});
  }
  const response = await fetch(path, options);
  const result = await response.json().catch(error => {
    if (response.ok) throw error;
    return {};
  });
  if (version !== sessionVersion) throw new DOMException('Phiên đăng nhập đã thay đổi.', 'AbortError');
  if (!response.ok) {
    if (response.status === 401 && state.catalog?.viewer && !['/api/login','/api/register'].includes(path)) expireSession();
    throw Object.assign(new Error(result.error || 'Không kết nối được với máy chủ.'), result, { status: response.status });
  }
  return result;
}

function toast(message, error = false) {
  const node = $('#toast');
  node.textContent = message;
  node.classList.toggle('error-toast', error);
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, error ? 9000 : 5200);
}

function connection(online) {
  $('#connection').hidden = online;
  if (!online) $('#connection span').textContent = 'Đang kết nối lại';
}

function dialog(title, content) {
  $('#dialog-content').innerHTML = '<div class="modal"><div class="row-line"><h2 id="modal-title">' + esc(title)
    + '</h2><button class="modal-close" aria-label="Đóng" type="button">' + icon('close') + '</button></div>' + content + '</div>';
  $('.modal-close').onclick = () => modal.close();
  if (!modal.open) modal.showModal();
}

function modalForm(callback) {
  $('.modal form').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"]');
    if (button.disabled) return;
    const error = form.querySelector('.error');
    button.disabled = true;
    error.textContent = '';
    try {
      await callback(new FormData(form));
    } catch (problem) {
      error.textContent = problem.message + (problem.suggestions?.length ? ' Chỗ còn trống: ' + problem.suggestions.join(', ') + '.' : '');
      if (problem.status === 409) void refreshAvailability();
    } finally {
      button.disabled = false;
    }
  };
}

function confirmEquipmentRequest(type, onConfirm) {
  dialog('Xác nhận mượn dụng cụ', '<div class="notice"><strong>' + esc(type.name) + '</strong>'
    + '<p>Nhận và trả tại Phòng kỹ thuật.</p><p>Thời gian mượn dự kiến: 2 giờ kể từ khi gửi yêu cầu.</p></div>'
    + '<form><p class="error" role="alert"></p><div class="actions">'
    + '<button class="button secondary" id="cancel-equipment" type="button">Quay lại</button>'
    + '<button class="button" type="submit">Xác nhận gửi yêu cầu</button></div></form>');
  $('#cancel-equipment').onclick = () => modal.close();
  modalForm(async () => {
    await onConfirm();
    modal.close();
  });
}

function signIn(after, mode = 'login', email = '') {
  const signup = mode === 'register';
  const config = state.catalog?.registration;
  const action = signup ? 'Tạo tài khoản' : 'Đăng nhập';
  const newPasswordAttrs = 'autocomplete="new-password" inputmode="numeric" pattern="[0-9]{8,256}" title="Nhập từ 8 đến 256 chữ số"';
  const passwordAttrs = signup ? newPasswordAttrs + ' aria-describedby="password-hint"' : 'autocomplete="current-password"';
  dialog(signup ? 'Đăng ký sinh viên' : 'Đăng nhập thư viện',
    '<form class="auth-form"><label>' + (signup ? 'Email sinh viên' : 'Email đăng nhập') + '<input name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="160" required></label>'
    + (signup ? '<small>Dùng email có đuôi @' + esc(config.domain) + '.</small>'
      + (config.unverified ? '<p class="notice">Email chưa được xác minh. Khi đến nhận chỗ, hãy mang thẻ sinh viên để thủ thư đối chiếu.</p>' : '') : '')
    + '<label for="auth-password">Mật khẩu</label><div class="password-field"><input id="auth-password" name="password" type="password" maxlength="256" ' + passwordAttrs + ' required>'
    + '<button type="button" id="show-password" aria-label="Hiện mật khẩu" aria-pressed="false">Hiện</button></div>'
    + (signup ? '<small id="password-hint">Dùng ít nhất 8 chữ số.</small><label>Nhập lại mật khẩu<input name="confirmPassword" type="password" maxlength="256" ' + newPasswordAttrs + ' required></label>' : '')
    + '<p class="error" role="alert"></p><button class="button" type="submit">' + (signup && config.verify ? 'Gửi mã xác nhận' : action) + '</button></form>'
    + (config?.enabled ? '<p class="auth-switch">' + (signup ? 'Đã có tài khoản?' : 'Chưa có tài khoản?')
      + ' <button id="switch-auth" type="button">' + (signup ? 'Đăng nhập' : 'Đăng ký') + '</button></p>' : '')
    + (!signup && config?.passwordReset ? '<p class="auth-switch"><button id="forgot-password" type="button">Quên mật khẩu?</button></p>' : '')
    + (!signup && state.catalog?.demo ? '<details class="auth-demo"><summary>Dùng tài khoản thử</summary><div class="demo-logins">'
      + [['sinhvien', 'Sinh viên'], ['sinhvien2', 'Sinh viên 2'], ['thuthu', 'Thủ thư'], ['kythuat', 'Phòng kỹ thuật'], ['admin', 'Quản trị']]
        .map(([key, text]) => '<button class="button secondary" type="button" data-demo="' + key + '">' + text + '</button>').join('') + '</div></details>' : ''));
  const form = $('.auth-form');
  form.elements.email.value = email;
  if (signup) {
    const validate = () => {
      const { email, password, confirmPassword } = form.elements;
      const address = email.value.trim().toLowerCase();
      email.setCustomValidity(address && !address.endsWith('@' + config.domain) ? 'Dùng email sinh viên có đuôi @' + config.domain + '.' : '');
      password.setCustomValidity(password.validity.patternMismatch ? 'Mật khẩu phải gồm từ 8 đến 256 chữ số.' : '');
      confirmPassword.setCustomValidity(confirmPassword.value && confirmPassword.value !== password.value ? 'Mật khẩu nhập lại chưa khớp.' : '');
    };
    form.addEventListener('input', validate);
    form.addEventListener('change', validate);
    validate();
  }
  form.elements.email.focus();
  if ($('#switch-auth')) $('#switch-auth').onclick = () => signIn(after, signup ? 'login' : 'register', form.elements.email.value);
  if ($('#forgot-password')) $('#forgot-password').onclick = () => showPasswordReset(form.elements.email.value);
  $('#show-password').onclick = event => {
    const show = form.elements.password.type === 'password';
    form.elements.password.type = show ? 'text' : 'password';
    event.currentTarget.textContent = show ? 'Ẩn' : 'Hiện';
    event.currentTarget.setAttribute('aria-pressed', String(show));
    event.currentTarget.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
  };
  document.querySelectorAll('[data-demo]').forEach(button => button.onclick = () => {
    form.elements.email.value = button.dataset.demo + '@thu-vien.example';
    form.elements.password.focus();
  });
  async function finish(activeForm) {
    const resume = modal.open && activeForm.isConnected;
    if (resume) modal.close();
    sessionVersion++;
    await loadCatalog();
    await route();
    toast(signup ? 'Đã tạo tài khoản sinh viên.' : 'Đã đăng nhập.');
    if (resume && after) after();
  }
  modalForm(async values => {
    const credentials = Object.fromEntries(values);
    const result = await api('/api/' + mode, 'POST', credentials);
    if (!result.verification) return finish(form);
    if (!form.isConnected || !modal.open) return;
    dialog('Xác nhận email', '<p>Nhập mã 6 chữ số đã gửi đến <strong>' + esc(credentials.email)
      + '</strong>. Mã có hiệu lực trong 10 phút.</p><form class="auth-form"><label>Mã xác nhận<input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>'
      + '<p class="error" role="alert"></p><button class="button" type="submit">Xác nhận và đăng nhập</button></form>'
      + '<p class="auth-switch"><button type="button" id="retry-auth">Đổi email hoặc yêu cầu mã mới</button></p>');
    const verifyForm = $('.auth-form');
    verifyForm.elements.code.focus();
    $('#retry-auth').onclick = () => signIn(after, mode, credentials.email);
    modalForm(async data => {
      await api('/api/register', 'POST', { ...credentials, code: data.get('code') });
      await finish(verifyForm);
    });
  });
}

function showPasswordReset(email = '') {
  dialog('Khôi phục mật khẩu', '<form class="auth-form"><p>Nhập email tài khoản để nhận mã khôi phục.</p>'
    + '<label>Email<input name="email" type="email" autocomplete="username" maxlength="160" required></label>'
    + '<p class="error" role="alert"></p><button class="button" type="submit">Gửi mã</button></form>');
  const form = $('.auth-form');
  form.elements.email.value = email;
  form.elements.email.focus();
  modalForm(async values => {
    const address = values.get('email').trim().toLowerCase();
    await api('/api/password-reset/request', 'POST', { email: address });
    dialog('Nhập mã khôi phục', '<p>Nếu email có tài khoản, mã đã được gửi. Mã có hiệu lực trong 10 phút.</p>'
      + '<form class="auth-form"><label>Mã 6 chữ số<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></label>'
      + '<label>Mật khẩu mới<input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="256" required></label>'
      + '<label>Nhập lại mật khẩu<input name="confirmPassword" type="password" autocomplete="new-password" minlength="8" maxlength="256" required></label>'
      + '<p class="error" role="alert"></p><button class="button" type="submit">Đặt lại mật khẩu</button></form>');
    $('.auth-form').elements.code.focus();
    modalForm(async data => {
      await api('/api/password-reset/confirm', 'POST', { email: address, ...Object.fromEntries(data) });
      modal.close();
      toast('Đã đổi mật khẩu. Vui lòng đăng nhập lại.');
      signIn(null, 'login', address);
    });
  });
}

$('#register').onclick = () => signIn(null, 'register');
$('#account').onclick = () => {
  const user = state.catalog?.viewer;
  if (!user) return signIn();
  showProfile(user);
};

function showProfile(user, draftName = user.name) {
  const roles = { student: 'Sinh viên', staff: 'Thủ thư', technical: 'Phòng kỹ thuật', admin: 'Quản trị viên' };
  dialog('Thông tin cá nhân', '<dl class="profile-info"><dt>Email đăng nhập</dt><dd>' + esc(user.email)
    + '</dd><dt>Vai trò</dt><dd>' + roles[user.role] + '</dd>'
    + (user.student_code ? '<dt>Mã tra cứu tại quầy</dt><dd>' + esc(user.student_code) + '</dd>' : '') + '</dl>'
    + '<form class="auth-form" id="profile-form"><label>Họ và tên<input name="name" autocomplete="name" maxlength="80" required></label>'
    + '<p class="error" role="alert"></p><button class="button" type="submit">Lưu thay đổi</button></form>'
    + '<div class="profile-actions"><button class="button secondary" id="edit-password" type="button">Đổi mật khẩu</button>'
    + '<button class="button secondary" id="logout" type="button">Đăng xuất</button></div>');
  const form = $('#profile-form');
  form.elements.name.value = draftName;
  modalForm(async values => {
    const updated = await api('/api/profile', 'PATCH', { name: values.get('name') });
    state.catalog.viewer = updated;
    renderAccount(updated);
    if (form.isConnected && modal.open) modal.close();
    toast('Đã lưu họ và tên.');
  });
  $('#edit-password').onclick = () => showPasswordChange(user, form.elements.name.value);
  $('#logout').onclick = async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await api('/api/logout', 'POST');
      expireSession();
      await loadCatalog();
    } catch (error) {
      toast(error.message, true);
    } finally {
      button.disabled = false;
    }
  };
}

function showPasswordChange(user, draftName) {
  const student = user.role === 'student';
  const attrs = student ? 'inputmode="numeric" pattern="[0-9]{8,256}" title="Nhập từ 8 đến 256 chữ số"' : 'minlength="10"';
  const hint = student ? 'Dùng từ 8 đến 256 chữ số.' : 'Dùng từ 10 đến 256 ký tự.';
  dialog('Đổi mật khẩu', '<form class="auth-form"><label>Mật khẩu hiện tại<input name="currentPassword" type="password" autocomplete="current-password" required></label>'
    + '<label>Mật khẩu mới<input name="newPassword" type="password" autocomplete="new-password" aria-describedby="new-hint" maxlength="256" ' + attrs + ' required></label>'
    + '<small id="new-hint">' + hint + '</small><label>Nhập lại mật khẩu mới<input name="confirmPassword" type="password" autocomplete="new-password" maxlength="256" ' + attrs + ' required></label>'
    + '<p class="error" role="alert"></p><button class="button" type="submit">Lưu mật khẩu</button></form>'
    + '<button type="button" class="button secondary" id="back-profile">Quay lại thông tin cá nhân</button>');
  const form = $('.auth-form');
  $('#back-profile').onclick = () => showProfile(user, draftName);
  form.elements.currentPassword.focus();
  form.oninput = () => {
    const { newPassword, confirmPassword } = form.elements;
    confirmPassword.setCustomValidity(confirmPassword.value && newPassword.value !== confirmPassword.value ? 'Mật khẩu nhập lại chưa khớp.' : '');
  };
  modalForm(async values => {
    await api('/api/profile/password', 'POST', Object.fromEntries(values));
    if (form.isConnected && modal.open) showProfile(user, draftName);
    toast('Đã đổi mật khẩu.');
  });
}

function opening(date) {
  const config = state.catalog;
  const weekDay = new Date(date + 'T00:00:00Z').getUTCDay();
  return config.holidays.some(item => item.date === date) ? null : config.hours.find(item => item.day === weekDay);
}

function durations(target) {
  const last = target.value;
  const { min_minutes, max_minutes, step_minutes } = state.catalog.rules;
  const values = [];
  for (let value = min_minutes; value <= max_minutes; value += step_minutes) values.push(value);
  const initial = values.includes(Number(last)) ? Number(last) : values.includes(60) ? 60 : values[0];
  target.innerHTML = values.map(value => '<option value="' + value + '"' + selectedIf(value === initial) + '>'
    + (value < 60 ? value + ' phút' : Math.floor(value / 60) + ' giờ' + (value % 60 ? ' ' + value % 60 + ' phút' : '')) + '</option>').join('');
}

function candidateStarts(date, duration) {
  const hours = opening(date);
  if (!hours) return [];
  const step = state.catalog.rules.step_minutes;
  const starts = [];
  const startOfDay = dayStart(date);
  for (let value = Math.ceil(hours.opens / step) * step; value + duration <= hours.closes; value += step) {
    const stamp = startOfDay + value * minute;
    if (stamp >= state.catalog.now) starts.push(stamp);
  }
  return starts;
}

function populateTime() {
  const selected = Number($('#start').value);
  const options = candidateStarts($('#date').value, Number($('#duration').value));
  $('#start').innerHTML = options.length ? options.map(stamp => '<option value="' + stamp + '"' + selectedIf(stamp === selected) + '>' + time(stamp) + '</option>').join('')
    : '<option value="">Hết khung giờ</option>';
}

function renderAccount(user) {
  $('#account').innerHTML = icon('user') + esc(user?.name || 'Đăng nhập');
  $('#account').setAttribute('aria-label', user ? 'Thông tin cá nhân của ' + user.name : 'Đăng nhập');
  $('#account').title = user ? 'Thông tin cá nhân' : 'Đăng nhập';
}

function renderSessionControls() {
  const { viewer, registration } = state.catalog;
  $('[data-page="dieu-phoi"]').hidden = !viewer || !['staff','admin'].includes(viewer.role);
  $('[data-page="quan-tri"]').hidden = !viewer || !['staff','admin'].includes(viewer.role);
  $('[data-page="dat-cho"]').hidden = viewer?.role === 'technical';
  $('[data-page="cho-cua-toi"]').hidden = viewer?.role === 'technical';
  $('[data-page="lich-su"]').hidden = !viewer || !['technical','admin'].includes(viewer.role);
  renderAccount(viewer);
  $('#notifications').hidden = !viewer;
  $('#register').hidden = Boolean(viewer) || !registration?.enabled;
}

function clearPrivateView() {
  sessionVersion++;
  state.favoriteIds.clear();
  $('#unread-count').hidden = true;
  $('#unread-count').textContent = '';
  $('#notifications').setAttribute('aria-label', 'Thông báo');
  $('#walk-code').value = '';
  $('#walk-guest').value = '';
  $('#student-result').textContent = '';
  $('#toast').hidden = true;
  $('#toast').textContent = '';
  if (modal.open) modal.close();
  $('#dialog-content').replaceChildren();
  route();
}

function expireSession() {
  state.catalog.viewer = null;
  renderSessionControls();
  clearPrivateView();
}

async function loadCatalog() {
  const catalog = await api('/api/catalog');
  const previousViewer = state.catalog?.viewer;
  state.catalog = catalog;
  renderSessionControls();
  const today = zoneDate(catalog.now);
  const hours = opening(today);
  $('#sidebar-hours').textContent = hours ? clockLabel(hours.opens) + ' – ' + clockLabel(hours.closes) + ' hôm nay' : 'Hôm nay thư viện đóng cửa';
  const date = $('#date');
  const previous = date.value;
  const last = zoneDate(catalog.now + catalog.rules.advance_days * day);
  date.innerHTML = Array.from({ length: catalog.rules.advance_days + 1 }, (_, index) => {
    const stamp = catalog.now + index * day;
    return '<option value="' + zoneDate(stamp) + '">' + dateLabel(stamp) + '</option>';
  }).join('');
  if (previous >= today && previous <= last) date.value = previous;
  durations($('#duration'));
  durations($('#walk-duration'));
  if (!previous || previous < today || previous > last) {
    date.value = today;
    for (let i = 0; i <= catalog.rules.advance_days; i++) {
      const candidate = zoneDate(catalog.now + i * day);
      if (candidateStarts(candidate, Number($('#duration').value)).length) {
        date.value = candidate;
        break;
      }
    }
  }
  populateTime();
  populateAreas();
  if (previousViewer && (catalog.viewer?.id !== previousViewer.id || catalog.viewer.role !== previousViewer.role)) clearPrivateView();
}

function populateAreas() {
  const { zones, floors, spaces } = state.catalog;
  if (!spaces.some(space => space.id === state.space && space.enabled)) state.space = spaces.find(space => space.enabled)?.id;
  $('#space').innerHTML = spaces.filter(space => space.enabled).map(space =>
    '<option value="' + space.id + '"' + selectedIf(space.id === state.space) + '>' + esc(space.name) + '</option>').join('');
  if (state.zone && !zones.some(item => item.id === state.zone && item.space_id === state.space)) {
    state.zone = 0;
    state.seat = null;
  }
  $('#floor-label').innerHTML = icon('map') + esc(state.catalog.spaces.find(space => space.id === state.space)?.name || locationLabel(floors[0]));
   $('#zone').innerHTML = '<option value="0">Tất cả khu vực</option>' + zones.filter(zone => zone.space_id === state.space).map(zone => '<option value="' + zone.id + '"'
    + selectedIf(zone.id === state.zone) + '>' + esc(zone.name) + '</option>').join('');
}

function slot() {
  if (state.walking) return { mode: 'live', minutes: Number($('#walk-duration').value) };
  const starts = Number($('#start').value);
  return starts ? { starts, ends: starts + Number($('#duration').value) * minute } : null;
}

function period(starts, ends) {
  return dateLabel(starts) + ' · ' + time(starts) + ' – ' + time(ends);
}

async function refreshAvailability() {
  if (!state.catalog || !['dat-cho','dieu-phoi'].includes(state.page)) return;
  const request = ++state.requests;
  const times = slot();
  if (!times) {
    state.loading = false;
    state.seats = [];
    state.last = null;
    renderMap();
    return;
  }
  state.loading = true;
  $('#map-content').setAttribute('aria-busy', 'true');
  $('#wait-button').disabled = true;
  const reserve = $('#reserve');
  if (reserve) reserve.disabled = true;
  $('#detail').querySelectorAll('[data-slot]').forEach(button => { button.disabled = true; });
  try {
    const result = await api('/api/availability?' + new URLSearchParams({ ...times, space_id: state.space }));
    if (request !== state.requests) return;
    state.loading = false;
    state.seats = result.seats;
    state.last = result;
    renderMap();
  } catch (error) {
    if (request !== state.requests) return;
    state.loading = false;
    state.last = null;
    state.seats = [];
    renderMap(error.message);
  }
}

function locationLabel(floor) {
  return state.catalog.roomLayout ? 'Phòng 501' : floor?.name || 'Thư viện';
}

function renderMap(error) {
  const zones = state.catalog.zones.filter(zone => zone.space_id === state.space && (!state.zone || zone.id === state.zone));
  const seats = state.seats.filter(seat => seat.space_id === state.space && (!state.zone || seat.zone_id === state.zone));
  let selected = seats.find(seat => seat.id === state.seat);
  if (!selected) {
    selected = seats.find(seat => seat.status === 'free') || seats[0];
    state.seat = selected?.id;
  }
  const periodCaption = state.last ? (state.walking ? 'Từ hiện tại · ' : 'Khung giờ đã chọn · ') + period(state.last.starts, state.last.ends) : 'Chọn ngày có khung giờ mở cửa';
  $('#map-period').textContent = periodCaption;
  const holder = $('#map-content');
  const horizontalOffset = holder.querySelector('.room-scroll')?.scrollLeft;
  const focused = holder.contains(document.activeElement) ? document.activeElement.dataset.seat : null;
  holder.setAttribute('aria-busy', String(state.loading));
  const button = (seat, placement = '') => '<button class="seat ' + stateClass(seat.status) + '" type="button" data-seat="' + esc(seat.id)
    + '" aria-label="' + esc(seat.id + ' · ' + labels[seat.status]) + '" aria-pressed="' + (seat.id === state.seat) + '"' + placement
    + '><span>' + esc(placement ? (state.space === 512 ? seat.id.replace(/^T\d+-512-/, '') : seat.id.replace(/^T\d+-/, '')) : seat.id) + '</span><small>' + labels[seat.status] + '</small></button>';
  if (!seats.length) {
    holder.innerHTML = '<div class="plan empty">' + esc(error || (state.last ? 'Không có chỗ phù hợp với bộ lọc.' : 'Không có khung giờ để xem chỗ.')) + '</div>';
  } else if (state.view === 'list') {
    holder.innerHTML = '<div class="seat-list">' + seats.map(seat => button(seat)).join('') + '</div>';
  } else if (state.space === 512) {
    holder.innerHTML = '<div class="plan room-plan canteen-plan"><p class="room-scroll-hint">Vuốt ngang để xem hết các chỗ ngồi</p>'
      + '<div class="room-scroll" role="region" aria-label="Sơ đồ Phòng căn tin 512" tabindex="0">'
      + '<div class="canteen-room"><div class="room-wall">Cửa sổ · Dãy W</div>'
      + '<div class="canteen-window-seats">' + seats.filter(seat => seat.y < 3).sort((a,b)=>a.y-b.y || a.x-b.x).map(seat => button(seat, ' data-room-seat="512"')).join('') + '</div>'
      + '<div class="canteen-tables">' + Array.from({length:6},(_,index) => {
        const places = seats.filter(seat => seat.y >= 3 && Math.floor(seat.x/4)===index%3
          && Math.floor((seat.y-3)/3)===Math.floor(index/3)).sort((a,b)=>a.y-b.y || a.x-b.x);
        return '<div class="canteen-table" aria-label="Bàn ' + (index+1) + '"><div class="canteen-table-seats">'
          + places.slice(0,2).map(seat => button(seat, ' data-room-seat="512"')).join('') + '<div class="canteen-table-surface">Bàn ' + (index+1) + '</div>'
          + places.slice(2).map(seat => button(seat, ' data-room-seat="512"')).join('') + '</div></div>';
      }).join('') + '</div>'
      + '<div class="canteen-door">' + icon('door') + ' Cửa ra vào</div></div></div></div>';
    if (horizontalOffset !== undefined) holder.querySelector('.room-scroll').scrollLeft = horizontalOffset;
  } else if (state.space === 501 && state.catalog.roomLayout) {
    const columns = Math.max(11, ...seats.map(seat => seat.x + 1));
    const row = y => y ? y + 2 : 1;
    holder.innerHTML = '<div class="plan room-plan"><p class="room-scroll-hint">Vuốt ngang để xem hết dãy ghế</p>'
      + '<div class="room-scroll" role="region" aria-label="Sơ đồ phòng thư viện" tabindex="0">'
      + '<div class="library-room" style="--columns:' + columns + '"><div class="room-wall">Cửa sổ · Dãy A</div>'
      + '<div class="floor-grid room-seats">'
      + seats.map(seat => button(seat, ' style="grid-column:' + (seat.x + 1) + ';grid-row:' + row(seat.y) + '"')).join('')
      + '</div><div class="room-fixtures"><span>Kệ sách</span><span>Kệ sách</span><span>Kệ sách</span></div>'
      + '<div class="room-desk">Quầy thủ thư</div><div class="room-door">' + icon('door') + ' Cửa ra vào</div>'
      + '</div></div></div>';
    if (horizontalOffset !== undefined) holder.querySelector('.room-scroll').scrollLeft = horizontalOffset;
  } else {
    holder.innerHTML = '<div class="plan"><div class="plan-caption">Đầu dãy ghế</div>'
      + zones.map(zone => {
        const visible = seats.filter(seat => seat.zone_id === zone.id);
        if (!visible.length) return '';
        const original = state.seats.filter(seat => seat.zone_id === zone.id);
        const columns = 1 + Math.max(0, ...original.map(seat => seat.x));
        const split = Math.ceil(columns / 2);
        const rows = [...new Set(original.map(seat => seat.y))].sort((a, b) => a - b);
        const track = count => count ? ' repeat(' + count + ',var(--seat-width))' : '';
        const template = '24px' + track(split) + (columns > split ? ' var(--aisle)' + track(columns - split) : '');
        return '<section class="plan-zone" aria-label="' + esc(zone.name) + '"><h3>' + esc(zone.name) + '</h3>'
          + '<div class="plan-scroll"><div class="floor-grid" style="grid-template-columns:' + template + '">'
            + rows.map(row => '<span class="row-marker" aria-hidden="true" style="grid-column:1;grid-row:' + (row + 1)
              + '">' + String(row + 1).padStart(2, '0') + '</span>').join('')
            + visible.map(seat => button(seat, ' style="grid-column:' + (seat.x + 2 + Number(seat.x >= split))
              + ';grid-row:' + (seat.y + 1) + '"')).join('') + '</div></div></section>';
      }).join('') + '<div class="plan-entry">' + icon('door') + ' Lối vào</div></div>';
  }
  if (focused && CSS.supports('selector(:focus-visible)')) holder.querySelector('[data-seat="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
  const legend = ['free', 'reserved', 'active', 'blocked'];
  if (seats.some(seat => seat.status === 'closed')) legend.push('closed');
  $('#legend').innerHTML = '<span><i class="legend-selected"></i>Chỗ đang chọn</span>'
    + legend.map(status => '<span><i class="' + stateClass(status) + '"></i>' + labels[status] + '</span>').join('');
  const zoneSeats = state.seats.filter(seat => seat.zone_id === (state.zone || selected?.zone_id));
  $('#wait-button').hidden = state.walking || !state.last || !zoneSeats.length
    || zoneSeats.some(seat => ['free','closed'].includes(seat.status));
  $('#wait-button').disabled = state.loading;
  renderDetail(selected);
}

function picture(photo, alt) {
  if (!photo) return '';
  return '<div class="detail-photo"><img src="' + esc(photo) + '" alt="' + esc(alt) + '"></div>';
}

function renderDetail(seat) {
  const zone = state.catalog.zones.find(item => item.id === (seat?.zone_id || state.zone));
  const floor = state.catalog.floors[0];
  const detail = $('#detail');
  const openSlots = detail.querySelector('details')?.open;
  if (!seat) {
    detail.innerHTML = '<div class="detail-body"><h2>Chi tiết chỗ ngồi</h2><p>Chọn một chỗ để xem thông tin.</p></div>';
    return;
  }
  const slots = seat.slots.map(stamp => '<button class="button secondary" type="button" data-slot="' + stamp + '"'
    + (state.loading ? ' disabled' : '') + '>' + time(stamp) + '</button>').join('');
  const duration = (state.last.ends - state.last.starts) / minute;
  const latest = state.walking && seat.availableUntil ? '<p>Có thể sử dụng đến ' + time(seat.availableUntil) + '.</p>' : '';
  detail.innerHTML = picture(seat.photo, 'Ảnh chỗ ' + seat.id)
    + '<div class="detail-body"><div class="detail-title"><h2>' + esc(seat.id) + '</h2>' + badge(seat.status) + '</div>'
    + '<p>' + esc(state.catalog.spaces.find(room => room.id === state.space)?.name) + ' · ' + esc(zone?.name) + '</p>' + latest
    + (!state.walking ? '<details class="slot-preview"' + (openSlots ? ' open' : '') + '><summary>Giờ trống đủ ' + duration + ' phút</summary><div>'
      + (slots || '<p>Không còn giờ trống cho thời lượng này.</p>') + '</div></details>' : '')
    + (zone?.photo ? '<details class="slot-preview"><summary>Ảnh tổng quan khu vực</summary>'
      + picture(zone.photo, 'Ảnh khu ' + zone.name) + '</details>' : '')
    + '<button id="reserve" class="button" type="button"' + (!state.loading && seat.status === 'free' ? '' : ' disabled') + '>'
    + (state.walking ? 'Xác nhận xếp chỗ' : 'Đặt chỗ này') + icon('arrow') + '</button>'
    + (state.page === 'dieu-phoi' ? '<button class="button secondary" id="seat-agenda" type="button">Xem lịch và người đặt</button>'
      + '<button class="button secondary" id="block-seat" type="button">Tạm ngưng chỗ</button>'
      : '<div class="detail-actions"><button class="button secondary" id="favorite-seat" type="button" aria-pressed="'
        + state.favoriteIds.has(seat.id) + '">' + (state.favoriteIds.has(seat.id) ? 'Bỏ yêu thích' : 'Lưu yêu thích')
        + '</button><button class="button secondary" id="issue-seat" type="button">Báo sự cố</button></div>') + '</div>';
  $('#reserve').onclick = () => confirmBooking(seat);
  const block = $('#block-seat');
  if (block) block.onclick = () => blockSeat(seat);
  const seatAgenda = $('#seat-agenda');
  if (seatAgenda) seatAgenda.onclick = () => {
    $('#agenda-date').value = zoneDate(state.last.starts);
    $('#agenda-seat').value = seat.id;
    void refreshAgenda();
    $('#agenda-title').scrollIntoView({ block: 'start' });
  };
  const favorite = $('#favorite-seat');
  if (favorite) favorite.onclick = () => {
    const toggle = async () => {
      try {
        await api('/api/personal/favorite', 'POST', { seat_id: seat.id, remove: state.favoriteIds.has(seat.id) });
        await refreshPersonal(true);
      } catch (error) { toast(error.message, true); }
    };
    if (state.catalog.viewer) void toggle();
    else signIn(() => void toggle());
  };
  const issue = $('#issue-seat');
  if (issue) issue.onclick = () => state.catalog.viewer ? reportIssue(seat) : signIn(() => reportIssue(seat));
  if (seat.status !== 'free' && !state.walking) {
    const similar = state.seats.filter(candidate => candidate.zone_id === seat.zone_id && candidate.status === 'free').slice(0, 3);
    if (similar.length) {
      detail.querySelector('.detail-body').insertAdjacentHTML('beforeend', '<div class="slot-preview"><p>Chỗ tương tự còn trống</p><div>'
        + similar.map(item => '<button type="button" class="button secondary" data-similar="' + esc(item.id) + '">' + esc(item.id) + '</button>').join('')
        + '</div></div>');
      detail.querySelectorAll('[data-similar]').forEach(button => button.onclick = () => { state.seat = button.dataset.similar; renderMap(); });
    }
  }
  detail.querySelectorAll('[data-slot]').forEach(button => button.onclick = () => {
    const stamp = Number(button.dataset.slot);
    if (state.loading || ![...$('#start').options].some(option => Number(option.value) === stamp)) return;
    $('#start').value = stamp;
    void refreshAvailability();
  });
}

function confirmBooking(seat) {
  if (state.loading || !state.last) return;
  if (!state.catalog.viewer) {
    const { starts, ends } = state.last;
    return signIn(() => {
      const current = state.seats.find(item => item.id === seat.id);
      if (current?.status === 'free' && state.last?.starts === starts && state.last.ends === ends && !state.loading) {
        confirmBooking(current);
      } else {
        toast('Khung giờ hoặc tình trạng ghế đã thay đổi. Vui lòng chọn lại trên sơ đồ.', true);
      }
    });
  }
  const times = slot();
  if (!times || !state.last) return;
  const walking = state.walking;
  const floor = state.catalog.floors.find(item => item.id === seat.floor_id);
  const confirmation = walking ? 'Xác nhận xếp chỗ' : 'Xác nhận đặt chỗ';
  const target = $('#walk-code').value.trim();
  dialog(confirmation, '<div class="notice"><strong>' + esc(seat.id) + ' · ' + esc(locationLabel(floor))
    + '</strong><p>' + period(state.last.starts, state.last.ends) + '</p>'
    + (walking ? '<p>' + esc(target || $('#walk-guest').value.trim() || 'Khách thư viện') + '</p>' : '') + '</div>'
    + '<form><p class="error" role="alert"></p><div class="actions">'
    + '<button class="button secondary" id="cancel-booking" type="button">Quay lại</button>'
    + '<button class="button" type="submit">' + confirmation + '</button></div></form>');
  $('#cancel-booking').onclick = () => modal.close();
  modalForm(async () => {
    const body = walking ? { kind: 'walkin', minutes: times.minutes, student_code: target, guest: $('#walk-guest').value }
      : { kind: 'online', ...times };
    const booking = await api('/api/bookings', 'POST', { ...body, seat_id: seat.id });
    void refreshAvailability();
    if (walking) {
      modal.close();
      toast('Đã xếp chỗ ' + seat.id + ' đến ' + time(booking.ends) + '.');
      void refreshAgenda();
    } else {
      dialog('Đã giữ chỗ · Chờ duyệt', '<div class="notice"><strong>' + esc(seat.id) + '</strong><p>'
        + period(booking.starts, booking.ends) + '</p></div><p>' + arrivalInstruction
        + '</p><a class="button" id="view-own" href="#cho-cua-toi">Xem Chỗ của tôi</a>');
      $('#view-own').onclick = () => modal.close();
    }
  });
}

function reportIssue(seat) {
  dialog('Báo sự cố · ' + seat.id, '<form><label>Loại sự cố<select name="category"><option value="seat">Ghế hỏng</option>'
    + '<option value="photo">Ảnh sai</option></select></label>'
    + '<label>Mô tả<input name="detail" maxlength="500" required></label><p class="error" role="alert"></p>'
    + '<button class="button" type="submit">Gửi báo cáo</button></form>');
  modalForm(async values => {
    await api('/api/personal/issue', 'POST', { ...Object.fromEntries(values), seat_id: seat.id });
    modal.close();
    toast('Đã gửi báo cáo cho thủ thư.');
  });
}

function blockSeat(seat) {
  const now = state.catalog.now;
  const localInput = stamp => new Date(stamp + 420 * minute).toISOString().slice(0, 16);
  dialog('Tạm ngưng ' + seat.id, '<form><label>Từ lúc<input type="datetime-local" name="start" value="' + localInput(now)
    + '" required></label><label>Đến lúc<input type="datetime-local" name="end" value="' + localInput(now + 60 * minute)
    + '" required></label><p class="error" role="alert"></p><button class="button" type="submit">Lưu khung tạm ngưng</button></form>');
  modalForm(async data => {
    await api('/api/bookings', 'POST', { kind: 'block', seat_id: seat.id,
      starts: Date.parse(data.get('start') + ':00+07:00'), ends: Date.parse(data.get('end') + ':00+07:00') });
    modal.close();
    toast('Đã lưu khung tạm ngưng.');
    void refreshAvailability();
    void refreshAgenda();
  });
}

const actionLabels = { approve: 'Duyệt nhận chỗ', checkin: 'Xác nhận đã đến', deny: 'Từ chối nhận chỗ', cancel: 'Hủy lượt', release: 'Trả chỗ sớm',
  'cancel-no-show': 'Hủy chỗ quá hạn', extend: 'Gia hạn', move: 'Đổi chỗ', reschedule: 'Đổi ghế hoặc giờ' };

const queueGroups = [
  ['overdue', 'Quá hạn', 'cancel-no-show'],
  ['due', 'Sắp đến hạn', 'checkin'],
  ['pending', 'Chờ duyệt', 'approve']
];
let queueRequest = 0;

async function refreshDispatchQueue() {
  const holder = $('#dispatch-queue');
  if (!holder) return;
  const request = ++queueRequest;
  try {
    const items = await api('/api/dispatch-queue');
    if (!holder.isConnected || request !== queueRequest) return;
    const content = queueGroups.map(([key, heading, action]) => {
      const group = items.filter(item => item.queue_group === key && item.space_id === state.space);
      return '<section class="queue-group" data-queue-group="' + key + '"><h3>' + heading + ' <span>' + group.length + '</span></h3>'
        + (group.length ? group.map(item => '<article class="queue-item" data-queue-booking="' + item.id + '">'
          + '<div><strong>' + esc(item.seat_id) + ' · ' + esc(item.name) + '</strong>'
          + (item.student_code ? ' <span class="muted">(' + esc(item.student_code) + ')</span>' : '')
          + '<p class="muted">' + period(item.starts, item.ends) + ' · Hạn check-in ' + time(item.checkin_deadline) + '</p>'
          + (key === 'overdue' ? '<p class="muted">Tự giải phóng lúc ' + time(item.auto_release_at) + '</p>' : '') + '</div>'
          + '<button class="button secondary" type="button" data-queue-action="' + action + '">' + actionLabels[action]
          + '</button></article>').join('') : '<p class="muted">Chưa có lượt.</p>') + '</section>';
    }).join('');
    if (holder.innerHTML !== content) {
      const focused = holder.contains(document.activeElement) ? document.activeElement.closest('[data-queue-booking]')?.dataset.queueBooking : null;
      holder.innerHTML = content;
      if (focused) holder.querySelector('[data-queue-booking="' + focused + '"] button')?.focus({ preventScroll: true });
    }
    holder.onclick = event => {
      const button = event.target.closest('[data-queue-action]');
      if (!button) return;
      const id = Number(button.closest('[data-queue-booking]').dataset.queueBooking);
      editRecord(items.find(item => item.id === id), button.dataset.queueAction);
    };
  } catch (error) {
    if (holder.isConnected && request === queueRequest && error.name !== 'AbortError') holder.textContent = error.message;
  }
}

function record(item, dispatch) {
  const actions = [];
  if (item.status === 'reserved') {
    if (item.overdue && !item.awaiting_claim) {
      if (dispatch) actions.push('cancel-no-show');
    } else if (dispatch && !item.awaiting_claim) actions.push(item.approved ? 'checkin' : 'approve', 'deny');
    else if (dispatch || Date.now() < item.starts) actions.push('cancel');
  }
  if (item.status === 'active') actions.push('release');
  if (['active','reserved'].includes(item.status) && !item.overdue) {
    actions.push('extend');
    if (dispatch) actions.push('move');
  }
  if (item.status === 'blocked' && dispatch) actions.push('cancel');
  if (!dispatch && state.catalog.viewer?.role === 'student' && item.kind === 'online' && item.status === 'reserved'
    && state.catalog.now < item.starts) actions.unshift('reschedule');
  const name = dispatch ? item.name || item.guest : null;
  const historic = !state.catalog.floors.some(floor => floor.id === item.floor_id);
  const status = item.denied ? 'denied' : item.status === 'active' && Date.now() < item.starts ? 'present' : item.status;
  const statusBadge = item.members && item.status === 'expired' ? '<span class="badge expired">Không đến</span>'
    : item.overdue && !item.awaiting_claim ? '<span class="badge reserved">Quá hạn · Chờ thủ thư xử lý</span>'
    : item.status === 'reserved' && !item.awaiting_claim
    ? '<span class="badge reserved">' + (item.approved ? 'Đã duyệt · Chờ đến quầy' : 'Chờ duyệt tại quầy') + '</span>' : badge(status);
  return '<article class="record panel" id="booking-' + item.id + '" tabindex="-1"><div class="row-line"><h3>' + esc(item.seat_id) + ' · ' + esc(item.space_name || item.zone_name)
    + '</h3>' + statusBadge + '</div><p class="muted">' + period(item.starts, item.ends)
    + (dispatch && item.kind === 'walkin' ? ' · Trực tiếp' : '') + (item.members ? ' · ' + item.members + ' người' : '')
    + (historic ? ' · Sơ đồ cũ' : '') + '</p>'
    + (item.maintenance_reason && dispatch ? '<p>Bảo trì · ' + esc(item.maintenance_reason) + '</p>' : '')
    + (name ? '<p><strong>' + esc(name) + '</strong>' + (item.student_code ? ' · Mã tra cứu ' + esc(item.student_code) : '') + '</p>' : '')
    + (dispatch && item.email ? '<p class="muted">' + esc(item.email) + '</p>' : '')
    + (actions.length ? '<div class="actions">' + actions.map(action => '<button class="button secondary" type="button" data-record="'
      + item.id + '" data-action="' + action + '">' + actionLabels[action] + '</button>').join('') + '</div>' : '') + '</article>';
}

async function refreshAgenda() {
  const dispatch = state.page === 'dieu-phoi';
  const mine = state.page === 'cho-cua-toi';
  if ((!dispatch && !mine) || !state.catalog?.viewer) return;
  const request = ++state.agendaRequests;
  const records = $('#records');
  if (!records) return;
  try {
    const items = await api('/api/bookings?' + (mine ? 'mine=1' : 'date=' + encodeURIComponent($('#agenda-date').value)));
    if (request !== state.agendaRequests || records !== $('#records')) return;
    const seat = dispatch ? $('#agenda-seat').value.trim().toUpperCase() : '';
    const visible = dispatch ? items.filter(item => item.space_id === state.space && (!seat || item.seat_id === seat)) : items;
    if (dispatch) visible.sort((a, b) => Number(b.overdue) - Number(a.overdue));
    records.innerHTML = visible.length ? visible.map(item => record(item, dispatch)).join('')
      : '<div class="panel empty">Chưa có lượt sử dụng.</div>';
    records.onclick = event => {
      const button = event.target.closest('[data-record]');
      if (button) editRecord(items.find(item => item.id === Number(button.dataset.record)), button.dataset.action);
    };
    const target = dispatch && state.agendaTarget && document.getElementById('booking-' + state.agendaTarget);
    if (target) {
      state.agendaTarget = null;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center' });
    }
  } catch (error) {
    if (request === state.agendaRequests) records.textContent = error.message;
  }
}

$('#notifications').onclick = () => {
  dialog('Thông báo', '<div id="notification-list" class="records"><p class="muted">Đang tải thông báo…</p></div>');
  void refreshPersonal();
};

function renderNotifications(data) {
  $('#unread-count').hidden = !data.unread;
  $('#unread-count').textContent = data.unread > 99 ? '99+' : data.unread;
  $('#notifications').setAttribute('aria-label', data.unread ? 'Thông báo, ' + data.unread + ' chưa đọc' : 'Thông báo');
  const list = $('#notification-list');
  if (!modal.open || !list) return;
  const content = (data.unread ? '<button class="button secondary" type="button" id="read-notifications">Đánh dấu tất cả đã đọc</button>' : '')
    + (data.notifications.length ? data.notifications.map(item =>
      '<article class="' + (item.seen ? 'supplement-row' : 'notice') + '"><strong>' + esc(item.title)
      + '</strong><p>' + esc(item.detail) + '</p><small>' + dateLabel(item.created) + ' · ' + time(item.created) + '</small>'
      + (item.booking_id ? '<div class="actions"><a class="button secondary" data-open-booking href="#dieu-phoi?date='
        + zoneDate(item.booking_starts) + '&amp;booking=' + Number(item.booking_id) + '">Mở lượt đặt</a></div>' : '') + '</article>').join('')
      : '<p class="muted">Chưa có thông báo.</p>');
  if (list.innerHTML === content) return;
  list.innerHTML = content;
  list.onclick = event => {
    const link = event.target.closest('[data-open-booking]');
    if (!link) return;
    modal.close();
    if (link.hash === location.hash) route();
  };
  const read = $('#read-notifications');
  if (read) read.onclick = async () => {
    read.disabled = true;
    try {
      await api('/api/personal/read', 'POST');
      await refreshPersonal();
      if (modal.open && list.isConnected && !$('#read-notifications')) $('.modal-close').focus();
    } catch (error) {
      toast(error.message, true);
    } finally {
      read.disabled = false;
    }
  };
}

async function refreshPersonal(redraw = false) {
  const request = ++state.personalRequest;
  if (!state.catalog?.viewer) {
    state.favoriteIds.clear();
    $('#unread-count').hidden = true;
    return;
  }
  try {
    const data = await api('/api/personal');
    if (request !== state.personalRequest) return;
    renderNotifications(data);
    const previous = state.favoriteIds;
    state.favoriteIds = new Set(data.favorites.map(item => item.seat_id));
    if (state.page === 'cho-cua-toi') {
      personalPanel($('#personal'), data, { api, toast, esc, time, period,
        refresh: () => Promise.all([refreshPersonal(), refreshAgenda()]), openSeat: item => {
          state.zone = item.zone_id;
          state.seat = item.seat_id;
          populateAreas();
          location.hash = '#dat-cho';
        } });
    }
    if (state.page === 'dat-cho' && (redraw || previous.size !== state.favoriteIds.size
      || [...previous].some(id => !state.favoriteIds.has(id)))) renderMap();
  } catch (error) {
    if (request !== state.personalRequest) return;
    const list = $('#notification-list');
    if (list && modal.open) list.textContent = error.message;
    if ($('#personal') && state.page === 'cho-cua-toi') $('#personal').textContent = error.message;
  }
}

function rescheduleDialog(item) {
  const oldDate = zoneDate(item.starts);
  const duration = item.ends - item.starts;
  dialog(actionLabels.reschedule, '<div class="notice"><strong>Lượt hiện tại · ' + esc(item.seat_id) + '</strong><p>'
    + period(item.starts, item.ends) + '</p></div>'
    + '<form id="reschedule-form"><div class="fields"><label>Ngày mới<input name="date" type="date" value="' + oldDate + '" required></label>'
    + '<label>Giờ mới<input name="time" type="time" value="' + clockLabel((item.starts - dayStart(oldDate)) / minute) + '" required></label>'
    + '<label>Ghế mới<select name="seat_id" required></select></label></div>'
    + '<p id="reschedule-preview" class="notice" role="status"></p><p class="error" role="alert"></p>'
    + '<button class="button" type="submit" disabled>Xác nhận đổi</button></form>');
  const form = $('#reschedule-form');
  const { date, time: startTime, seat_id: seat } = form.elements;
  const preview = $('#reschedule-preview');
  const error = form.querySelector('.error');
  const submit = form.querySelector('[type=submit]');
  const start = () => Date.parse(date.value + 'T' + startTime.value + ':00+07:00');
  let request = 0;

  function updatePreview() {
    const starts = start();
    const changedTime = starts !== item.starts;
    submit.disabled = !seat.value || (!changedTime && seat.value === item.seat_id);
    preview.textContent = seat.value ? 'Lượt mới · ' + seat.value + ' · ' + period(starts, starts + duration)
      + (changedTime ? ' · Chờ duyệt lại' : '') : 'Chọn ngày và giờ còn chỗ.';
  }

  async function loadSeats() {
    const id = ++request;
    const starts = start();
    const ends = starts + duration;
    const previous = seat.value || item.seat_id;
    seat.replaceChildren(new Option('Đang tải…', ''));
    submit.disabled = true;
    error.textContent = '';
    if (!(starts > state.catalog.now)) {
      seat.replaceChildren(new Option('Chọn giờ trong tương lai', ''));
      updatePreview();
      return;
    }
    try {
      const { seats } = await api('/api/availability?' + new URLSearchParams({ starts, ends, space_id: state.space }));
      if (!form.isConnected || id !== request) return;
      const candidates = seats.filter(candidate => candidate.status === 'free' || (candidate.id === item.seat_id
        && candidate.status === 'reserved' && starts < item.ends && ends > item.starts));
      seat.replaceChildren(...candidates.map(candidate => new Option(candidate.id, candidate.id)));
      if (candidates.some(candidate => candidate.id === previous)) seat.value = previous;
      if (!candidates.length) seat.add(new Option('Không còn ghế phù hợp', ''));
      updatePreview();
    } catch (problem) {
      if (!form.isConnected || id !== request) return;
      seat.replaceChildren(new Option('Chưa tải được ghế', ''));
      error.textContent = problem.message;
      updatePreview();
    }
  }

  date.onchange = startTime.onchange = loadSeats;
  seat.onchange = updatePreview;
  modalForm(async data => {
    await api('/api/bookings/' + item.id, 'PATCH', { action: 'reschedule', seat_id: data.get('seat_id'), starts: start() });
    modal.close();
    toast('Đã cập nhật lượt đặt.');
    void refreshAgenda();
  });
  void loadSeats();
}

function editRecord(item, action) {
  if (action === 'reschedule') return rescheduleDialog(item);
  let fields = '';
  if (action === 'extend') {
    const options = [];
    const rule = state.catalog.rules;
    for (let extra = rule.step_minutes; extra <= rule.max_minutes; extra += rule.step_minutes) {
      options.push('<option value="' + extra + '">' + extra + ' phút</option>');
    }
    fields = '<label>Thời lượng gia hạn<select name="minutes">' + options.join('') + '</select></label>';
  }
  if (action === 'move') fields = '<label>Mã chỗ mới<input name="seat_id" placeholder="VD: T2-A01" required></label>';
  dialog(actionLabels[action], '<p>' + esc(item.seat_id) + ' · ' + period(item.starts, item.ends)
    + '</p>' + (action === 'approve' ? '<p>Sinh viên sẽ nhận thông báo duyệt và vẫn cần đến quầy để xác nhận có mặt.</p>'
      : action === 'checkin' ? '<p>Xác nhận khi sinh viên có mặt tại quầy, từ 10 phút trước giờ đặt đến hạn nhận chỗ.</p>'
      : ['deny','cancel-no-show'].includes(action) ? '<p>Chỗ sẽ được giải phóng và sinh viên sẽ nhận thông báo.</p>' : '')
    + '<form>' + fields + '<p class="error" role="alert"></p><button class="button" type="submit">' + actionLabels[action] + '</button></form>');
  modalForm(async data => {
    await api('/api/bookings/' + item.id, 'PATCH', { action, minutes: Number(data.get('minutes')), seat_id: data.get('seat_id')?.trim().toUpperCase() });
    modal.close();
    toast('Đã cập nhật lượt sử dụng.');
    void refreshAgenda();
    void refreshDispatchQueue();
    void refreshAvailability();
  });
}

function route() {
  if (!state.catalog) return;
  const user = state.catalog.viewer;
  let [page, query] = location.hash.slice(1).split('?');
  const params = new URLSearchParams(query);
  const qr = /^check-in=([a-f0-9]{40})$/.exec(page);
  if (!(page in pages)) page = 'dat-cho';
  if (page === 'lich-su' && !['technical','admin'].includes(user?.role)) page = 'dung-cu';
  if (page === 'dieu-phoi' && (!user || !['staff','admin'].includes(user.role))) page = 'dung-cu';
  if (page === 'quan-tri' && (!user || !['staff','admin'].includes(user.role))) page = 'dung-cu';
  if (user?.role === 'technical' && ['dat-cho','cho-cua-toi'].includes(page)) page = 'dung-cu';
  state.page = page;
  state.agendaTarget = page === 'dieu-phoi' ? Number(params.get('booking')) : null;
  state.requests++;
  state.agendaRequests++;
  state.walking = false;
  $('#walkin').hidden = true;
  $('.filter-panel').hidden = false;
  $('.hero').hidden = page !== 'dat-cho';
  $('#crumb').textContent = pages[page];
  document.querySelectorAll('nav [data-page]').forEach(link => {
    if (link.dataset.page === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const other = $('#other-page');
  $('#booking-page').hidden = !['dat-cho','dieu-phoi'].includes(page);
  other.hidden = page === 'dat-cho';
  other.innerHTML = '';
  other.className = '';
  $('.work-heading')?.remove();
  if (page === 'dieu-phoi') {
    $('#booking-page').insertAdjacentHTML('afterbegin', '<div class="page-heading work-heading"><h1>Điều phối chỗ ngồi</h1>'
      + '<div class="actions"><button class="button secondary" id="queue-jump" type="button">Cần xử lý</button>'
      + '<button class="button secondary" id="block-space" type="button">Tạm ngưng phòng</button>'
      + '<button class="button" id="walk-start" type="button">Xếp chỗ trực tiếp</button></div></div>');
    $('#block-space').onclick = () => {
      const room=state.catalog.spaces.find(item=>item.id===state.space);
      const now=state.catalog.now;
      const local=stamp=>new Date(stamp+420*minute).toISOString().slice(0,16);
      dialog('Tạm ngưng '+room.name,'<form id="space-maintenance"><p>Nhân viên sẽ xem các lượt bị ảnh hưởng trước khi xác nhận.</p>'
        +'<label>Bắt đầu<input name="starts" type="datetime-local" value="'+local(now)+'" required></label>'
        +'<label>Kết thúc<input name="ends" type="datetime-local" value="'+local(now+60*minute)+'" required></label>'
        +'<label>Lý do<input name="reason" required></label><p class="error" role="alert"></p>'
        +'<button class="button">Xem lượt bị ảnh hưởng</button></form>');
      modalForm(async values=>{
        const body={space_id:room.id,starts:Date.parse(values.get('starts')+':00+07:00'),
          ends:Date.parse(values.get('ends')+':00+07:00'),reason:values.get('reason')};
        const preview=await api('/api/space-block','POST',{...body,preview:true});
        dialog('Xử lý lượt tại '+room.name,'<form id="space-decisions"><p>'+preview.affected.length+' lượt bị ảnh hưởng.</p>'
          +preview.affected.map(item=>'<label>'+esc(item.seat_id)+' · '+period(item.starts,item.ends)
            +'<select name="'+item.id+'">'+item.alternatives.map(id=>'<option value="'+esc(id)+'">Chuyển sang '+esc(id)+'</option>').join('')
            +'<option value="cancel">Hủy và thông báo</option></select></label>').join('')
          +'<p class="error" role="alert"></p><button class="button">Xác nhận tạm ngưng phòng</button></form>');
        modalForm(async selection=>{
          const decisions=Object.fromEntries(preview.affected.map(item=>[item.id,
            {action:selection.get(String(item.id)),seat_id:item.seat_id,starts:item.starts,ends:item.ends}]));
          await api('/api/space-block','POST',{...body,decisions});
          modal.close();toast('Đã tạm ngưng phòng và xử lý lượt đặt.');
          void refreshAvailability();void refreshAgenda();
        });
      });
    };
    $('#walk-start').onclick = () => {
      state.walking = !state.walking;
      $('#walkin').hidden = !state.walking;
      $('.filter-panel').hidden = state.walking;
      $('#walk-start').textContent = state.walking ? 'Quay về lịch đặt' : 'Xếp chỗ trực tiếp';
      void refreshAvailability();
    };
    other.className = 'staff-agenda';
    other.innerHTML = '<section class="panel dispatch-queue" aria-labelledby="queue-title"><h2 id="queue-title" tabindex="-1">Cần xử lý</h2>'
      + '<div id="dispatch-queue"><p class="muted">Đang tải hàng đợi…</p></div></section>'
      + '<div class="page-heading"><h2 id="agenda-title">Lịch sử dụng</h2><div class="actions"><label>Ngày xem lịch<input id="agenda-date" type="date" value="'
      + zoneDate(state.catalog.now) + '"></label><label>Mã chỗ<input id="agenda-seat" placeholder="Tất cả chỗ"></label></div></div>'
      + '<div id="records" class="records"></div><div id="staff-tools" class="supplement-grid"></div>';
    const date = params.get('date') || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) $('#agenda-date').value = date;
    if (!$('#agenda-date').value) $('#agenda-date').value = zoneDate(state.catalog.now);
    $('#agenda-date').onchange = () => {
      state.agendaTarget = null;
      void refreshAgenda();
    };
    $('#agenda-seat').oninput = () => void refreshAgenda();
    $('#queue-jump').onclick = () => {
      $('#queue-title').focus({ preventScroll: true });
      $('#queue-title').scrollIntoView({ block: 'start' });
    };
    void refreshDispatchQueue();
    staffTools($('#staff-tools'), { api, esc, toast, dateLabel, time, today: zoneDate(state.catalog.now),
      block: id => blockSeat(state.seats.find(seat => seat.id === id) || { id }), roomLayout: state.catalog.roomLayout });
  } else if (page === 'cho-cua-toi') {
    other.innerHTML = '<div class="page-heading"><h1>Chỗ của tôi</h1></div>'
      + (user ? '<div class="notice">' + arrivalInstruction
        + '</div><br><div id="records" class="records"></div><div id="personal" class="supplement-grid"></div>'
        : '<div class="panel record"><p>Đăng nhập để xem và quản lý lượt đặt của bạn.</p><div><button id="own-login" class="button">Đăng nhập</button></div></div>');
    if (!user) $('#own-login').onclick = () => signIn();
  } else if (page === 'lich-su') {
    other.innerHTML = '<div class="page-heading"><h1>Lịch sử sử dụng chỗ ngồi</h1><label>Ngày xem lịch<input id="technical-history-date" type="date" value="'
      + zoneDate(state.catalog.now) + '"></label></div><p class="muted">Chỉ xem lịch; thủ thư xử lý mọi thay đổi chỗ ngồi.</p>'
      + '<div id="technical-history" class="records"></div>';
    $('#technical-history-date').onchange = () => void refreshTechnicalHistory();
    void refreshTechnicalHistory();
  } else if (page === 'dung-cu') {
    void showEquipment(other,{api,esc,toast,viewer:user,time,dateLabel,confirmRequest:confirmEquipmentRequest});
  } else if (page === 'quan-tri') {
    void showAdmin(other, state.catalog, { api, toast, esc, clockLabel, checked, selectedIf, time, dateLabel, loadCatalog });
  }
  const availabilityReady = refreshAvailability();
  void refreshAgenda();
  void refreshPersonal();
  if (qr) {
    dialog('Nhận chỗ tại quầy', '<p>' + arrivalInstruction
      + '</p><a class="button" href="#cho-cua-toi" id="qr-own">Xem Chỗ của tôi</a>');
    $('#qr-own').onclick = () => modal.close();
  }
  return availabilityReady;
}

async function refreshTechnicalHistory() {
  if (state.page !== 'lich-su' || !['technical','admin'].includes(state.catalog?.viewer?.role)) return;
  const node = $('#technical-history');
  const date = $('#technical-history-date')?.value;
  if (!node || !date) return;
  const version = state.requests;
  try {
    const rows = await api('/api/bookings?date=' + encodeURIComponent(date));
    if (state.requests !== version || node !== $('#technical-history')) return;
    node.innerHTML = rows.length ? rows.map(item => '<article class="record panel"><h3>' + esc(item.seat_id)
      + ' · ' + esc(item.space_name || item.zone_name) + '</h3><p>' + period(item.starts,item.ends)
      + ' · ' + esc(labels[item.status] || item.status) + '</p><p><strong>'
      + esc(item.name || item.guest || 'Khách') + '</strong>'
      + (item.student_code ? ' · ' + esc(item.student_code) : '') + '</p></article>').join('')
      : '<div class="panel empty">Chưa có lượt sử dụng trong ngày này.</div>';
  } catch (error) { if (node === $('#technical-history')) node.textContent = error.message; }
}

function queueRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    try {
      await loadCatalog();
      if (!state.page || (['quan-tri','dieu-phoi'].includes(state.page) && (!state.catalog.viewer || !['staff','admin'].includes(state.catalog.viewer.role)))) route();
      await Promise.all([refreshAvailability(), refreshAgenda(), refreshPersonal(), refreshDispatchQueue()]);
      if (state.page==='lich-su') void refreshTechnicalHistory();
      if (state.page==='dung-cu') void showEquipment($('#other-page'),{api,esc,toast,viewer:state.catalog.viewer,time,dateLabel,confirmRequest:confirmEquipmentRequest});
    } catch (error) {
      if (error.name !== 'AbortError') connection(false);
    }
  }, 120);
}

document.querySelectorAll('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon); });
window.addEventListener('hashchange', route);
window.addEventListener('offline', () => connection(false));
$('#date').onchange = $('#duration').onchange = () => { populateTime(); void refreshAvailability(); };
$('#start').onchange = $('#walk-duration').onchange = () => void refreshAvailability();
$('#wait-button').onclick = () => joinWaitlist();
function joinWaitlist() {
  const open = () => {
    const times = slot();
    if (!times) return;
    const zoneId = state.zone || state.seats.find(seat => seat.id === state.seat)?.zone_id;
    const zone = state.catalog.zones.find(item => item.id === zoneId);
    if (!zone) return;
    dialog('Vào danh sách chờ', '<p>' + esc(zone.name) + ' · ' + period(times.starts, times.ends)
      + '</p><p>Nếu có ghế trống, bạn có thể được mời nhận cả khung giờ hoặc phần thời gian còn đủ để đặt.</p>'
      + '<form><p class="error" role="alert"></p><button class="button" type="submit">Tham gia danh sách chờ</button></form>');
    modalForm(async () => {
      await api('/api/personal/wait', 'POST', { ...times, zone_id: zone.id });
      modal.close();
      toast('Đã tham gia danh sách chờ.');
    });
  };
  if (state.catalog.viewer) open(); else signIn(open);
}
$('#walk-code').oninput = () => { $('#student-result').textContent = ''; };
$('#student-lookup').onclick = async () => {
  const code = $('#walk-code').value.trim();
  if (!code) { $('#student-result').textContent = 'Nhập mã sinh viên cần tra cứu.'; return; }
  try {
    const student = await api('/api/student?code=' + encodeURIComponent(code));
    if ($('#walk-code').value.trim() === code) $('#student-result').textContent = student.name + ' · ' + student.student_code;
  } catch (error) {
    if ($('#walk-code').value.trim() === code) $('#student-result').textContent = error.message;
  }
};
$('#space').onchange = () => { state.space = Number($('#space').value); state.zone = 0; state.seat = null; populateAreas(); void refreshAvailability(); void refreshAgenda(); void refreshDispatchQueue(); };
$('#zone').onchange = () => { state.zone = Number($('#zone').value); state.seat = null; renderMap(); };
$('#map-content').onclick = event => {
  const button = event.target.closest('[data-seat]');
  if (!button) return;
  state.seat = button.dataset.seat;
  renderMap();
  if (matchMedia('(max-width: 660px)').matches) $('#detail').scrollIntoView({ block: 'nearest' });
};
for (const display of ['map','list']) $('#' + display + '-mode').onclick = () => {
  state.view = display;
  for (const option of ['map','list']) {
    const button = $('#' + option + '-mode');
    button.classList.toggle('active', option === display);
    button.setAttribute('aria-pressed', String(option === display));
  }
  renderMap();
};

try {
  await loadCatalog();
  route();
} catch (error) {
  toast(error.message, true);
}
const stream = new EventSource('/api/events');
stream.onopen = () => { connection(true); queueRefresh(); };
stream.onerror = () => connection(false);
stream.addEventListener('change', queueRefresh);
setInterval(() => { if (state.catalog?.viewer) queueRefresh(); }, 30_000);
setInterval(() => { if (state.page === 'dieu-phoi') void refreshDispatchQueue(); }, 5_000);
