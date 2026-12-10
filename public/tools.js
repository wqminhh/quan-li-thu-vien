const issueLabels = { seat: 'Ghế hỏng', outlet: 'Ổ cắm hỏng', photo: 'Ảnh sai' };

export function personalPanel(container, data, helpers) {
  const { esc, period, time, api, toast, refresh } = helpers;
  if (!container) return;
  const button = (action, label, id = '') => '<button class="button secondary" type="button" data-personal="' + action
    + '" data-id="' + id + '">' + label + '</button>';
  const favorites = data.favorites.map(item => '<button class="button secondary" type="button" data-favorite="' + esc(item.seat_id)
    + '">' + esc(item.seat_id) + '</button>').join('');
  container.innerHTML = '<details class="panel supplemental" open><summary>Danh sách chờ</summary><div class="records">'
    + (data.waitlist.length ? data.waitlist.map(item => '<article class="supplement-row"><strong>' + esc(item.seat_id || item.name)
      + '</strong><p>' + period(item.starts, item.ends) + '</p>'
      + (item.state === 'expired' ? '<p>Đã kết thúc · ' + esc(item.end_reason) + '</p>'
        : (item.state === 'offered' ? '<p>Xác nhận trước ' + time(item.hold_until) + '.</p>' : '<p>Đang chờ chỗ trống.</p>')
          + '<div class="actions">' + (item.state === 'offered' ? button('confirm-wait', 'Xác nhận chỗ', item.id) : '')
          + button('cancel-wait', 'Rời danh sách chờ', item.id) + '</div>') + '</article>').join('') : '<p class="muted">Bạn chưa tham gia danh sách chờ.</p>')
    + '</div></details><details class="panel supplemental" open><summary>Chỗ yêu thích</summary><div class="actions">'
    + (favorites || '<p class="muted">Bạn chưa lưu chỗ yêu thích.</p>') + '</div></details>';
  container.onclick = async event => {
    const favorite = event.target.closest('[data-favorite]');
    if (favorite) {
      helpers.openSeat(data.favorites.find(item => item.seat_id === favorite.dataset.favorite));
      return;
    }
    const target = event.target.closest('[data-personal]');
    if (!target) return;
    target.disabled = true;
    try {
      await api('/api/personal/' + target.dataset.personal, 'POST', { id: Number(target.dataset.id) });
      toast(target.dataset.personal === 'confirm-wait' ? 'Đã xác nhận chỗ. Xem giờ check-in trong lịch đặt.' : 'Đã cập nhật.');
      await refresh();
    } catch (error) {
      toast(error.message, true);
    } finally {
      target.disabled = false;
    }
  };
}

function peakChart(rows, from, to, { esc, dateLabel }) {
  const hourText = hour => String(hour).padStart(2, '0') + ':00';
  const interval = hour => hourText(hour) + '–' + hourText(hour + 1);
  const dateText = date => dateLabel(Date.parse(date + 'T00:00:00+07:00'));
  const percent = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
  const value = ({ used_minutes: used, open_minutes: open }) => open > 0 ? 100 * used / open : null;
  const empty = { used_minutes: 0, open_minutes: 0 };
  const byHour = new Map(rows.map(row => [row.zone_id + ':' + row.hour, row]));
  const hours = Array.from({ length: 24 }, (_, hour) => {
    const a = byHour.get('1:' + hour) || empty;
    const b = byHour.get('2:' + hour) || empty;
    return { hour, a, b, total: value({
      used_minutes: a.used_minutes + b.used_minutes, open_minutes: a.open_minutes + b.open_minutes
    }) };
  }).filter(row => row.total !== null);
  const peak = hours.reduce((highest, row) => row.total > (highest?.total ?? 0) ? row : highest, null);
  const cell = (row, zone, hour) => {
    const rate = value(row);
    return rate === null ? '<span class="muted" aria-label="Không có công suất">—</span>'
      : '<div class="peak-cell" data-series="' + zone + '"><meter min="0" max="100" value="' + rate
        + '" aria-label="' + esc(zone + ' ' + interval(hour) + ' · ' + percent.format(rate) + '%') + '"></meter>'
        + '<span>' + percent.format(rate) + '%</span></div>';
  };
  return '<section class="peak-chart" aria-labelledby="peak-title"><h3 id="peak-title">Giờ cao điểm · Phòng 501</h3>'
    + '<p class="muted">' + dateText(from) + (from === to ? '' : ' – ' + dateText(to)) + '</p>'
    + (hours.length ? '<p id="peak-result">' + (peak ? 'Cao điểm cả phòng · ' + interval(peak.hour) + ' · ' + percent.format(peak.total) + '%'
      : 'Chưa ghi nhận thời gian sử dụng trong khoảng này.') + '</p>'
      + '<div class="peak-grid" role="table" aria-label="So sánh tỷ lệ sử dụng theo giờ"><div class="peak-row" role="row">'
      + '<strong role="columnheader">Khung giờ</strong><strong role="columnheader">Dãy A</strong><strong role="columnheader">Dãy B</strong></div>'
      + hours.map(row => '<div class="peak-row' + (row === peak ? ' peak-highlight' : '') + '" role="row" data-hour="' + row.hour + '">'
        + '<span role="rowheader">' + interval(row.hour) + '</span><div role="cell">' + cell(row.a, 'Dãy A', row.hour)
        + '</div><div role="cell">' + cell(row.b, 'Dãy B', row.hour) + '</div></div>').join('') + '</div>'
      : '<p>Không có giờ mở cửa hoặc công suất trong khoảng đã chọn.</p>') + '</section>';
}

export function staffTools(container, { api, esc, toast, dateLabel, time, today, block, roomLayout }) {
  container.innerHTML = '<details class="panel supplemental"><summary>Báo cáo sự cố</summary><div id="staff-issues" class="records"></div></details>'
    + '<details class="panel supplemental"><summary>Thống kê sử dụng</summary><form class="report-form">'
    + '<label>Từ ngày<input type="date" name="from" value="' + today + '" required></label>'
    + '<label>Đến ngày<input type="date" name="to" value="' + today + '" required></label>'
    + '<button class="button" type="submit">Xem thống kê</button><a id="download-report" hidden class="button secondary">Xuất CSV</a>'
    + '</form><div id="staff-report"></div></details>';
  const issuePanel = container.querySelector('details');
  async function refreshIssues() {
    const holder = container.querySelector('#staff-issues');
    try {
      const items = await api('/api/issues');
      holder.innerHTML = items.length ? items.map(item => '<article class="supplement-row"><div class="row-line"><strong>' + esc(item.seat_id)
        + ' · ' + issueLabels[item.category] + '</strong><small>' + (item.resolved ? 'Đã xử lý' : 'Đang chờ') + '</small></div><p>'
        + esc(item.detail) + '</p><p class="muted">' + dateLabel(item.created) + ' · ' + time(item.created) + '</p>'
        + (!item.resolved ? '<div class="actions"><button class="button secondary" type="button" data-resolve="' + item.id
          + '">Đánh dấu đã xử lý</button><button class="button secondary" type="button" data-block="' + esc(item.seat_id) + '">Hẹn tạm ngưng</button></div>' : '')
        + '</article>').join('') : '<p class="muted">Chưa có báo cáo sự cố.</p>';
    } catch (error) { holder.textContent = error.message; }
  }
  issuePanel.ontoggle = () => { if (issuePanel.open) void refreshIssues(); };
  container.querySelector('#staff-issues').onclick = async event => {
    const blocking = event.target.closest('[data-block]');
    if (blocking) { block(blocking.dataset.block); return; }
    const target = event.target.closest('[data-resolve]');
    if (!target) return;
    target.disabled = true;
    try {
      await api('/api/personal/resolve', 'POST', { id: Number(target.dataset.resolve) });
      await refreshIssues();
    } catch (error) { toast(error.message, true); }
    finally { target.disabled = false; }
  };
  container.querySelector('form').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const report = container.querySelector('#staff-report');
    const download = container.querySelector('#download-report');
    const query = new URLSearchParams(new FormData(form));
    download.hidden = true;
    try {
      const rows = await api('/api/report?' + query);
      const total = rows.reduce((sum, row) => ({ online: sum.online + row.online, walkin: sum.walkin + row.walkin,
        used: sum.used + row.used_minutes, open: sum.open + row.open_minutes, noShow: sum.noShow + row.no_show }),
      { online: 0, walkin: 0, used: 0, open: 0, noShow: 0 });
      const totalBookings = total.online + total.walkin;
      report.innerHTML = '<p class="notice">Tỷ lệ sử dụng ' + (total.open ? Math.round(1000 * total.used / total.open) / 10 : 0)
        + '% · ' + total.noShow + ' lượt không đến · ' + total.online + ' online ('
        + (totalBookings ? Math.round(100 * total.online / totalBookings) : 0) + '%) · ' + total.walkin + ' trực tiếp</p>'
        + (roomLayout ? peakChart(rows, query.get('from'), query.get('to'), { esc, dateLabel }) : '')
        + '<div class="table-scroll"><table><thead><tr><th>Tầng</th><th>Khu vực</th><th>Giờ</th><th>Sử dụng</th><th>Không đến</th><th>Online</th><th>Trực tiếp</th></tr></thead><tbody>'
        + rows.map(row => '<tr><td>' + esc(row.floor) + '</td><td>' + esc(row.zone) + '</td><td>' + row.hour
          + ':00</td><td>' + row.utilization + '%</td><td>' + row.no_show + '</td><td>' + row.online + '</td><td>' + row.walkin
          + '</td></tr>').join('') + '</tbody></table></div>';
      download.href = '/api/report?' + query + '&format=csv';
      download.hidden = false;
    } catch (error) { report.textContent = error.message; }
  };
}
