export async function showAdmin(container, catalog, helpers, expanded = '') {
  const { api, toast, esc, clockLabel, checked, selectedIf, time, dateLabel, loadCatalog } = helpers;
  const heading = '<div class="page-heading"><h1>Quản trị thư viện</h1></div>';
  container.innerHTML = heading + '<p class="muted">Đang tải cấu hình…</p>';
  let data;
  try {
    data = await api('/api/admin');
  } catch (error) {
    if (container.querySelector('h1')?.textContent === 'Quản trị thư viện') container.innerHTML = heading + '<p>' + esc(error.message) + '</p>';
    return;
  }
  if (container.querySelector('h1')?.textContent !== 'Quản trị thư viện') return;
  const { zones, spaces, rules, hours, holidays, viewer } = catalog;
  const { seats, users, audit } = data;
  const full = viewer.role === 'admin';
  const weekdays = ['Chủ nhật','Thứ hai','Thứ ba','Thứ tư','Thứ năm','Thứ sáu','Thứ bảy'];
  const roleLabels = { student: 'Sinh viên', staff: 'Thủ thư', technical: 'Phòng kỹ thuật', admin: 'Quản trị' };
  const option = (id, name, selected) => '<option value="' + esc(id) + '"' + selectedIf(id === selected) + '>' + esc(name) + '</option>';
  const choices = (items, selection) => items.map(item => option(item.id, item.name || item.id, selection)).join('');
  const input = (name, label, type, value, extra = '') => '<label>' + label + '<input type="' + type + '" name="'
    + name + '" value="' + esc(value) + '" ' + extra + '></label>';
  const check = (name, label, value) => '<label><input type="checkbox" name="' + name + '"' + checked(value) + '> ' + label + '</label>';
  const select = (name, label, options) => '<label>' + label + '<select name="' + name + '">' + options + '</select></label>';
  const save = (label = 'Lưu thay đổi') => '<button class="button" type="submit">' + label + '</button>';
  const card = (id, title) => '<details class="admin-card panel" data-card="' + id + '"' + ((expanded || 'seat') === id ? ' open' : '')
    + '><summary>' + title + '</summary><div class="admin-content"></div></details>';
  container.innerHTML = heading + '<div class="admin-grid">' + card('seat', 'Chỗ ngồi và ảnh') + card('zone', 'Khu vực và ảnh') + (full ? card('space', 'Phòng') : '')
    + (full ? card('rules', 'Quy định đặt chỗ') + card('hours', 'Giờ mở cửa')
      + card('holiday', 'Ngày nghỉ') + card('account', 'Tài khoản') + card('audit', 'Nhật ký điều phối') : '') + '</div>';

  const painters = {
    seat(id) {
      const seat = seats.find(item => item.id === id);
      const existing = Boolean(seat);
      return '<form data-type="seat">' + (existing ? '<input type="hidden" name="id" value="' + esc(id) + '">'
        : input('id', 'Mã chỗ', 'text', '', 'required placeholder="T2-A12"'))
        + select('zone_id', 'Khu vực', choices(zones, seat?.zone_id))
        + '<div class="fields">' + input('x', 'Cột (0–11)', 'number', seat?.x ?? 0, 'min="0" max="11" required')
        + input('y', 'Hàng (0–11)', 'number', seat?.y ?? 0, 'min="0" max="11" required') + '</div>'
        + '<div class="check-fields">' + check('published', 'Đưa vào phục vụ', seat?.published) + '</div>'
        + (!existing ? '<p class="muted">Lưu chỗ, sau đó tải ảnh thật trước khi đưa vào phục vụ.</p>' : '')
        + save() + '</form>' + (existing ? uploader('seat', id, seat.photo) : '')
        + (existing && seat.published ? '<form data-qr="' + esc(id) + '">' + save('Tải mã QR check-in') + '</form>' : '');
    },
    space(id) {
      const space = spaces.find(item => item.id === Number(id));
      return '<form data-type="space"><p>' + esc(space.name) + '</p>'
        + input('name','Tên phòng','text',space.name,'required')
        + select('layout','Kiểu sơ đồ',option('library','Phòng thư viện',space.layout)
          + option('canteen','Phòng căn tin',space.layout) + option('grid','Lưới ghế',space.layout))
        + '<div class="check-fields">' + check('enabled','Đưa vào phục vụ',space.enabled) + '</div>'
        + save() + '</form>';
    },
    zone(id) {
      const zone = zones.find(item => item.id === Number(id));
      if (!full) return zone ? uploader('zone', id, zone.photo) : '<p class="muted">Chưa có khu vực.</p>';
      return '<form data-type="zone">' + select('space_id','Phòng',choices(spaces,zone?.space_id)) + input('name', 'Tên khu', 'text', zone?.name, 'required')
        + select('kind', 'Loại khu', option('quiet', 'Yên tĩnh', zone?.kind) + option('group', 'Học nhóm', zone?.kind))
        + save() + '</form>' + (zone ? uploader('zone', id, zone.photo) : '');
    },
    rules() {
      const names = { advance_days: 'Số ngày đặt trước', min_minutes: 'Thời lượng tối thiểu (phút)', max_minutes: 'Thời lượng tối đa (phút)',
        step_minutes: 'Bước đặt chỗ (phút)', grace_minutes: 'Hạn check-in (phút)' };
      return '<form data-type="rules">' + Object.entries(names).map(([key, label]) => input(key, label, 'number', rules[key],
        key === 'grace_minutes' ? 'required min="1" max="120" aria-describedby="checkin-rule-hint"' : 'required min="0"')).join('')
        + '<p id="checkin-rule-hint" class="muted">Hạn check-in phải ngắn hơn thời lượng đặt tối thiểu và chỉ áp dụng cho lượt đặt mới.</p>'
        + '<p id="checkin-rule-error" class="error" role="alert" hidden></p>'
        + '<div class="check-fields">' + check('guests', 'Cho phép lượt khách', rules.guests) + '</div>' + save() + '</form>';
    },
    hours(id) {
      const found = hours.find(item => item.day === Number(id));
      return '<form data-type="hours">' + input('opens', 'Giờ mở cửa', 'time', clockLabel(found?.opens ?? 480), 'required')
        + input('closes', 'Giờ đóng cửa (HH:MM)', 'text', clockLabel(found?.closes ?? 1260), 'required placeholder="21:00"')
        + '<div class="check-fields">' + check('closed', 'Đóng cửa cả ngày', !found) + '</div>' + save() + '</form>';
    },
    holiday() {
      return '<form data-type="holiday">' + input('date', 'Ngày nghỉ', 'date', '', 'required')
        + input('name', 'Tên ngày nghỉ', 'text', '', 'required') + save('Thêm ngày nghỉ') + '</form><br><div class="records">'
        + holidays.map(item => '<div class="row-line"><span>' + esc(item.date + ' · ' + item.name)
          + '</span><button type="button" class="button secondary" data-remove="' + esc(item.date) + '">Xóa</button></div>').join('') + '</div>';
    },
    account(id) {
      const user = users.find(item => item.id === Number(id));
      const roleOptions = Object.entries(roleLabels).map(([key, label]) => option(key, label, user?.role)).join('');
      if (user?.id === viewer.id) return '<p class="muted">Tài khoản đang đăng nhập.</p>';
      return '<form data-type="account">' + (user ? '<p class="muted">' + esc(user.email) + '</p>'
        : input('name', 'Họ tên', 'text', '', 'required') + input('email', 'Email trường', 'email', '', 'required')
          + input('student_code', 'Mã sinh viên (nếu có)', 'text', '') + input('password', 'Mật khẩu', 'password', '', 'minlength="10" required'))
        + select('role', 'Vai trò', roleOptions) + (user ? '<div class="check-fields">' + check('enabled', 'Đang hoạt động', user.enabled) + '</div>' : '')
        + save() + '</form>';
    },
    audit() {
      const actions = { online: 'Đặt online', walkin: 'Xếp trực tiếp', block: 'Tạm ngưng',
        maintenance: 'Bảo trì phòng', 'maintenance-move': 'Chuyển phòng do bảo trì', 'maintenance-cancel': 'Hủy lượt do bảo trì',
        'reschedule-time': 'Sinh viên đổi giờ', 'reschedule-seat': 'Sinh viên đổi ghế',
        approve: 'Duyệt nhận chỗ', checkin: 'Xác nhận đã đến',
        deny: 'Từ chối nhận chỗ', 'cancel-no-show': 'Hủy do quá hạn check-in', release: 'Trả chỗ',
        extend: 'Gia hạn', move: 'Đổi chỗ', cancel: 'Hủy lượt' };
      return '<div class="records">' + (audit.map(item => {
        const before = JSON.parse(item.before_state || 'null');
        const after = JSON.parse(item.after_state);
        const seatChange = before && before.seat_id !== after.seat_id ? before.seat_id + ' → ' + after.seat_id : after.seat_id;
        return '<p class="notice">' + dateLabel(item.at) + ' ' + time(item.at) + ' · ' + esc(item.name) + ' · ' + actions[item.action]
          + ' · ' + esc(seatChange) + ' · Lượt #' + item.booking_id + '</p>';
      }).join('') || '<p class="muted">Chưa có thao tác điều phối.</p>') + '</div>';
    }
  };

  function uploader(kind, id, photo) {
    return '<form data-upload="' + kind + '/' + esc(id) + '">'
      + (photo ? '<div class="detail-photo"><img src="' + esc(photo) + '" alt="Ảnh hiện tại"></div>' : '')
      + '<label>Ảnh mới (PNG, JPEG hoặc WebP, tối đa 5 MB)<input type="file" name="photo" accept="image/png,image/jpeg,image/webp" required></label>'
      + save('Tải ảnh lên') + '</form>';
  }

  const choose = {
    seat: choices(seats) + option('', 'Tạo chỗ mới', false),
    space: choices(spaces),
    zone: choices(zones) + (full ? option('', 'Tạo khu mới', false) : ''),
    hours: weekdays.map((name, day) => option(day, name, 1)).join(''),
    account: option('', 'Tạo tài khoản mới', '') + choices(users)
  };
  for (const section of container.querySelectorAll('[data-card]')) {
    const kind = section.dataset.card;
    const content = section.querySelector('.admin-content');
    content.innerHTML = (choose[kind] ? select('item', 'Chọn mục', choose[kind]) : '') + '<div class="editor"></div>';
    const editor = content.querySelector('.editor');
    const selector = content.querySelector('select[name=item]');
    if (selector && kind === expanded && helpers.adminSelection !== undefined) {
      const wanted = String(helpers.adminSelection);
      if ([...selector.options].some(item => item.value === wanted)) selector.value = wanted;
    }
    const render = () => { editor.innerHTML = painters[kind](selector?.value); };
    if (selector) selector.onchange = render;
    render();

    async function saveChange(callback, button, selected) {
      button.disabled = true;
      try {
        const result = await callback();
        toast('Đã lưu thay đổi.');
        await loadCatalog();
        if (section.isConnected) {
          await showAdmin(container, await api('/api/catalog'), { ...helpers, adminSelection: selected ?? result?.id }, kind);
        }
      } catch (error) {
        toast(error.message, true);
      } finally {
        button.disabled = false;
      }
    }

    editor.onsubmit = event => {
      event.preventDefault();
      const form = event.target;
      const values = new FormData(form);
      const button = form.querySelector('[type=submit]');
      if (form.dataset.qr) {
        button.disabled = true;
        void fetch('/api/qr/' + form.dataset.qr, { method: 'POST' }).then(async response => {
          if (!response.ok) throw new Error((await response.json()).error);
          const link = document.createElement('a');
          link.href = URL.createObjectURL(await response.blob());
          link.download = 'check-in-' + form.dataset.qr + '.gif';
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 5000);
        }).catch(error => toast(error.message, true)).finally(() => { button.disabled = false; });
        return;
      }
      if (form.dataset.upload) {
        void saveChange(() => api('/api/upload/' + form.dataset.upload, 'PUT', values.get('photo')), button, selector?.value);
        return;
      }
      const payload = Object.fromEntries(values);
      for (const field of form.querySelectorAll('input[type=number],select[name=zone_id],select[name=space_id]')) {
        payload[field.name] = Number(field.value);
      }
      for (const field of form.querySelectorAll('input[type=checkbox]')) payload[field.name] = field.checked ? 1 : 0;
      if (kind === 'rules') {
        const error = form.querySelector('#checkin-rule-error');
        const invalid = payload.grace_minutes >= payload.min_minutes;
        error.hidden = !invalid;
        error.textContent = invalid ? 'Hạn check-in phải ngắn hơn thời lượng đặt tối thiểu.' : '';
        if (invalid) {
          form.elements.grace_minutes.focus();
          return;
        }
      }
      if (['zone','space','account'].includes(kind) && selector.value) payload.id = Number(selector.value);
      if (kind === 'hours') {
        const toMinutes = value => {
          if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$|^24:00$/.test(value)) throw new Error('Nhập giờ theo dạng HH:MM.');
          const [hour, minute] = value.split(':').map(Number);
          return hour * 60 + minute;
        };
        payload.day = Number(selector.value);
        try {
          if (!payload.closed) {
            payload.opens = toMinutes(payload.opens);
            payload.closes = toMinutes(payload.closes);
          }
        } catch (error) {
          toast(error.message, true);
          return;
        }
      }
      void saveChange(() => api('/api/admin/' + kind, 'POST', payload), button, kind === 'seat' ? payload.id.toUpperCase() : selector?.value || undefined);
    };
    editor.onclick = event => {
      const button = event.target.closest('[data-remove]');
      if (button) void saveChange(() => api('/api/admin/holiday', 'POST', { date: button.dataset.remove, remove: true }), button);
    };
  }
}
