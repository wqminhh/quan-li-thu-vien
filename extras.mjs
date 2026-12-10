const minute = 60_000;
const day = 1_440 * minute;
const getDate = stamp => new Date(stamp + 420 * minute).toISOString().slice(0, 10);
const dayStart = date => Date.parse(date + 'T00:00:00+07:00');
const formatter = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' });
const tooShortReason = 'Phần thời gian còn lại không đủ để đặt ghế theo bước và thời lượng tối thiểu.';
const busy = "status IN ('reserved','active','blocked')";

export function addExtras({ get, all, run, transaction, change, clock, requireValue, clean, staff, validDate,
  enforceSlot, opening, settings, checkinDeadline, floorId, liveSeat }) {
  function notify(user, key, title, detail) {
    if (!user) return;
    const result = run('INSERT OR IGNORE INTO notifications(user_id,event_key,title,detail,created) VALUES(?,?,?,?,?)',
      user, key, title, detail, clock());
    if (result.changes) change();
  }

  function bookingNotice(booking, action, bookingId = booking.id, detail = '', occurrence) {
    const titles = { online: 'Đã giữ chỗ · Chờ duyệt', walkin: 'Đã được xếp chỗ', cancel: 'Thủ thư đã hủy lượt',
      move: 'Thủ thư đã đổi chỗ', accepted: 'Đã giữ chỗ từ danh sách chờ',
      approve: 'Đã duyệt nhận chỗ', checkin: 'Đã xác nhận bạn có mặt', deny: 'Đã từ chối nhận chỗ',
      'cancel-no-show': 'Đã hủy chỗ do quá hạn check-in',
      'auto-no-show': 'Đã tự giải phóng ghế do quá hạn check-in',
      'room-retired': 'Thư viện đã ngừng đặt phòng nhóm',
      'reschedule-time': 'Đã đổi giờ · Chờ duyệt lại', 'reschedule-seat': 'Đã đổi ghế' };
    if (!titles[action]) return;
    notify(booking.user_id, action + '-' + bookingId + '-' + (occurrence || (action === 'move' ? booking.seat_id : '')),
      titles[action], booking.seat_id + ' · ' + formatter.format(booking.starts) + (detail ? ' · ' + detail : ''));
    if (['online','accepted','reschedule-time','reschedule-seat'].includes(action)) {
      const title = action === 'reschedule-time' ? 'Sinh viên đã đổi giờ · Chờ duyệt'
        : action === 'reschedule-seat' ? 'Sinh viên đã đổi ghế' : 'Có lượt đặt chờ duyệt';
      const event = 'dispatch-' + bookingId + (occurrence ? '-' + occurrence : '');
      for (const recipient of all("SELECT id FROM users WHERE enabled=1 AND role IN ('staff','admin')")) {
        notify(recipient.id, event, title,
          booking.seat_id + ' · ' + formatter.format(booking.starts));
      }
    }
  }

  function autoReleaseNotice(booking) {
    bookingNotice(booking, 'auto-no-show');
    for (const { id } of all("SELECT id FROM users WHERE enabled=1 AND role IN ('staff','admin')")) {
      notify(id, 'dispatch-auto-release-' + booking.id, 'Đã tự giải phóng ghế quá hạn',
        booking.seat_id + ' · ' + formatter.format(booking.starts));
    }
  }

  function waitNotice(item, action, title, detail) {
    notify(item.user_id, 'wait-' + action + '-' + item.id, title, detail);
  }

  function alertOverdue(now, staffResponseTime) {
    const alerts = all(`SELECT b.id,b.seat_id,b.starts,MIN(b.checkin_deadline+?,b.ends) AS releases_at,u.id AS recipient FROM bookings b
      CROSS JOIN users u WHERE b.status='reserved' AND b.checkin_deadline<=? AND b.ends>?
      AND u.enabled=1 AND u.role IN ('staff','admin')
      AND NOT EXISTS(SELECT 1 FROM waitlist w WHERE w.booking_id=b.id AND w.state='offered')
      AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.user_id=u.id AND n.event_key='dispatch-overdue-' || b.id)`, staffResponseTime, now, now);
    for (const booking of alerts) {
      notify(booking.recipient, 'dispatch-overdue-' + booking.id, 'Lượt đặt quá hạn check-in',
        booking.seat_id + ' · ' + formatter.format(booking.starts) + ' · Ghế sẽ tự giải phóng lúc ' + formatter.format(booking.releases_at) + ' nếu chưa được xử lý.');
    }
  }

  function waiting() {
    const now = clock();
    const pending = get("SELECT id FROM waitlist WHERE state IN ('waiting','offered') LIMIT 1");
    if (!pending) return;
    transaction(() => {
      for (const item of all("SELECT * FROM waitlist WHERE state='offered' AND hold_until<=?", now)) {
        run("UPDATE bookings SET status='expired' WHERE id=? AND status='reserved'", item.booking_id);
        run("UPDATE waitlist SET state='expired' WHERE id=?", item.id);
        waitNotice(item, 'expired', 'Đã hết thời gian xác nhận', 'Giữ chỗ từ danh sách chờ đã hết hạn.');
      }
      const rules = settings();
      const step = rules.step_minutes * minute;
      for (const item of all(`SELECT w.*,z.name,u.enabled FROM waitlist w JOIN users u ON u.id=w.user_id
        JOIN zones z ON z.id=w.zone_id WHERE w.state='waiting' AND z.floor_id=? AND w.room_id IS NULL
        ORDER BY w.id`, floorId())) {
        const midnight = dayStart(getDate(item.starts));
        const nextSlot = midnight + Math.ceil((now + minute - midnight) / step) * step;
        const starts = item.starts <= now ? nextSlot : item.starts;
        if (item.starts <= now && item.ends - starts < rules.min_minutes * minute) {
          run("UPDATE waitlist SET state='expired' WHERE id=?", item.id);
          waitNotice(item, 'no-time', 'Đã kết thúc lượt chờ ghế',
            item.name + ' · ' + formatter.format(item.starts) + ' · ' + tooShortReason);
          continue;
        }
        if (!item.enabled) continue;
        try {
          enforceSlot(starts, item.ends, now, 'online');
        } catch {
          continue;
        }
        if (get(`SELECT id FROM bookings WHERE user_id=? AND ${busy} AND starts<? AND ends>?`, item.user_id, item.ends, starts)) continue;
        const seat = get(`SELECT s.id FROM seats s WHERE s.zone_id=? AND s.published=1
          AND NOT EXISTS(SELECT 1 FROM rooms r WHERE r.seat_id=s.id)
          AND NOT EXISTS (SELECT 1 FROM bookings WHERE seat_id=s.id AND ${busy} AND starts<? AND ends>?)
          ORDER BY y,x LIMIT 1`, item.zone_id, item.ends, starts);
        if (!seat) continue;
        const id = run(`INSERT INTO bookings(seat_id,user_id,kind,status,starts,ends,created,checkin_deadline)
          VALUES(?,?,'online','reserved',?,?,?,?)`, seat.id, item.user_id, starts, item.ends, now, checkinDeadline(starts)).lastInsertRowid;
        const hold = Math.min(starts, now + 5 * minute);
        run("UPDATE waitlist SET state='offered',booking_id=?,hold_until=? WHERE id=?", id, hold, item.id);
        waitNotice(item, 'offer', 'Có chỗ từ danh sách chờ',
          seat.id + ' · ' + formatter.format(starts) + ' · Xác nhận tại Chỗ của tôi trước ' + formatter.format(hold));
      }
    });
  }

  function remind() {
    const now = clock();
    for (const b of all(`SELECT id,user_id,seat_id,starts,ends,status FROM bookings b WHERE user_id IS NOT NULL
      AND ((status IN ('reserved','active') AND kind='online' AND starts BETWEEN ? AND ? AND NOT EXISTS
        (SELECT 1 FROM waitlist WHERE booking_id=b.id AND state='offered'))
        OR (status='active' AND ends BETWEEN ? AND ?))`, now, now + 15 * minute, now, now + 10 * minute)) {
      const start = b.starts >= now;
      const occurrence = start ? get("SELECT MAX(id) AS id FROM audit WHERE booking_id=? AND action='reschedule-time'", b.id).id : b.ends;
      notify(b.user_id, (start ? 'starts-' : 'ends-') + b.id + (occurrence ? '-' + occurrence : ''),
        start ? 'Sắp đến giờ đặt chỗ' : 'Sắp hết giờ sử dụng', b.seat_id + ' · ' + formatter.format(start ? b.starts : b.ends)
          + (start ? ' · Báo mã chỗ tại quầy trước giờ đặt 5–10 phút.' : ''));
    }
  }

  function personal(user) {
    requireValue(user, 'Đăng nhập để xem thông tin cá nhân.', 401);
    const now = clock();
    return {
      favorites: all(`SELECT f.seat_id,s.zone_id,z.floor_id FROM favorites f JOIN seats s ON s.id=f.seat_id
        JOIN zones z ON z.id=s.zone_id WHERE f.user_id=? AND s.published=1 AND z.floor_id=? ORDER BY f.seat_id`, user.id, floorId()),
      notifications: all(`SELECT n.id,n.title,n.detail,n.created,n.seen,
        b.id AS booking_id,b.starts AS booking_starts
        FROM notifications n LEFT JOIN bookings b ON ?=1 AND n.event_key LIKE 'dispatch-overdue-%'
        AND b.id=CAST(substr(n.event_key,length('dispatch-overdue-')+1) AS INTEGER)
        AND b.status='reserved' AND b.checkin_deadline<=? AND b.ends>?
        WHERE n.user_id=? ORDER BY n.id DESC LIMIT 60`, Number(staff(user)), now, now, user.id),
      unread: get('SELECT COUNT(*) AS count FROM notifications WHERE user_id=? AND seen IS NULL', user.id).count,
      waitlist: all(`SELECT w.id,COALESCE(b.starts,w.starts) AS starts,w.ends,w.state,w.hold_until,z.name,
        b.seat_id,CASE WHEN n.id IS NOT NULL THEN ? END AS end_reason FROM waitlist w
        JOIN zones z ON z.id=w.zone_id LEFT JOIN bookings b ON b.id=w.booking_id
        LEFT JOIN notifications n ON n.user_id=w.user_id AND n.event_key='wait-no-time-' || w.id AND n.created>?
        WHERE w.user_id=? AND (w.state='offered' OR (w.state='waiting' AND z.floor_id=?)
          OR (w.state='expired' AND n.id IS NOT NULL)) ORDER BY w.state='expired',w.starts`, tooShortReason, now - day, user.id, floorId())
    };
  }

  function modify(user, action, body) {
    requireValue(user, 'Đăng nhập để tiếp tục.', 401);
    return transaction(() => {
      const now = clock();
      switch (action) {
        case 'favorite':
          requireValue(liveSeat(clean(body.seat_id)), 'Chỗ không tồn tại.', 404);
          if (body.remove) run('DELETE FROM favorites WHERE user_id=? AND seat_id=?', user.id, body.seat_id);
          else run('INSERT OR IGNORE INTO favorites VALUES(?,?)', user.id, body.seat_id);
          break;
        case 'read':
          run('UPDATE notifications SET seen=? WHERE user_id=? AND seen IS NULL', now, user.id);
          break;
        case 'wait': {
          enforceSlot(body.starts, body.ends, now, 'online');
          requireValue(get('SELECT id FROM zones WHERE id=? AND floor_id=?', body.zone_id ?? 0, floorId()), 'Khu vực không tồn tại.', 404);
          requireValue(body.room_id == null && body.members == null, 'Danh sách chờ chỉ dành cho ghế cá nhân.');
          run("INSERT INTO waitlist(user_id,zone_id,starts,ends,state) VALUES(?,?,?,?,'waiting')",
            user.id, body.zone_id, body.starts, body.ends);
          break;
        }
        case 'confirm-wait':
        case 'cancel-wait': {
          const item = get('SELECT * FROM waitlist WHERE id=? AND user_id=?', body.id ?? 0, user.id);
          requireValue(item && ['offered','waiting'].includes(item.state), 'Không tìm thấy lượt chờ.', 404);
          if (action === 'confirm-wait') {
            requireValue(item.state === 'offered' && item.hold_until > now, 'Chỗ chưa được giữ hoặc đã hết hạn.', 409);
            const booking = get("SELECT * FROM bookings WHERE id=? AND status='reserved'", item.booking_id);
            requireValue(booking, 'Chỗ không còn được giữ.', 409);
            enforceSlot(booking.starts, booking.ends, now, 'online');
            run("UPDATE waitlist SET state='accepted' WHERE id=?", item.id);
            bookingNotice(booking, 'accepted');
          } else {
            if (item.booking_id) run("UPDATE bookings SET status='cancelled' WHERE id=? AND status='reserved'", item.booking_id);
            run("UPDATE waitlist SET state='cancelled' WHERE id=?", item.id);
          }
          break;
        }
        case 'issue': {
          const detail = clean(body.detail, 500);
          requireValue(['seat','outlet','photo'].includes(body.category) && detail, 'Chọn lý do và mô tả sự cố.');
          requireValue(liveSeat(clean(body.seat_id)), 'Chỗ không tồn tại.', 404);
          run('INSERT INTO issues(user_id,seat_id,category,detail,created) VALUES(?,?,?,?,?)', user.id, body.seat_id, body.category, detail, now);
          break;
        }
        case 'resolve':
          requireValue(staff(user), 'Chỉ nhân viên có quyền xử lý sự cố.', 403);
          run('UPDATE issues SET resolved=? WHERE id=? AND resolved IS NULL', now, body.id ?? 0);
          break;
        default: throw new Error('Unknown personal action');
      }
      change();
      return { ok: true };
    });
  }

  function issues(user) {
    requireValue(staff(user), 'Chỉ nhân viên có quyền xem báo cáo sự cố.', 403);
    return all('SELECT id,seat_id,category,detail,created,resolved FROM issues ORDER BY resolved IS NOT NULL, id DESC LIMIT 100');
  }

  function report(user, from, to) {
    requireValue(staff(user), 'Chỉ nhân viên có quyền xem thống kê.', 403);
    requireValue(validDate(from) && validDate(to) && to >= from && dayStart(to) - dayStart(from) <= 92 * day,
      'Chọn khoảng ngày hợp lệ, dài tối đa 93 ngày.');
    const first = dayStart(from);
    const last = dayStart(to) + day;
    const zones = all(`SELECT z.id,z.name,f.name AS floor, COUNT(s.id) AS seats FROM zones z
      JOIN floors f ON f.id=z.floor_id LEFT JOIN seats s ON s.zone_id=z.id AND s.published=1
      AND NOT EXISTS(SELECT 1 FROM rooms r WHERE r.seat_id=s.id)
      WHERE z.floor_id=? GROUP BY z.id`, floorId());
    const records = all(`SELECT b.starts,b.ends,b.status,b.kind,b.first_start,s.zone_id,v.entered, s.published FROM bookings b
      JOIN seats s ON s.id=b.seat_id LEFT JOIN visits v ON v.booking_id=b.id WHERE b.starts<? AND b.ends>?
      AND NOT EXISTS(SELECT 1 FROM waitlist WHERE booking_id=b.id AND state<>'accepted')
      AND NOT EXISTS(SELECT 1 FROM rooms r WHERE r.seat_id=b.seat_id)
      AND NOT EXISTS(SELECT 1 FROM room_groups g WHERE g.booking_id=b.id)`, last, first);
    const rows = [];
    const now = clock();
    for (const zone of zones) {
      const hourly = Array.from({ length: 24 }, (_, hour) => ({
        floor: zone.floor, zone: zone.name, zone_id: zone.id, hour, open_minutes: 0, used_minutes: 0, no_show: 0, online: 0, walkin: 0
      }));
      const items = records.filter(record => record.zone_id === zone.id);
      for (let date = first; date < last && date < now; date += day) {
        const hours = opening(getDate(date));
        for (const row of hourly) {
          const begin = date + row.hour * 60 * minute;
          const end = begin + 60 * minute;
          const open = hours ? Math.max(begin, date + hours.opens * minute) : end;
          const close = hours ? Math.min(end, now, date + hours.closes * minute) : end;
          row.open_minutes += Math.max(0, close - open) / minute * zone.seats;
          for (const item of items) {
            const segment = Math.max(0, Math.min(close, item.ends) - Math.max(open, item.starts));
            if (item.kind === 'block' && item.published && !['cancelled'].includes(item.status)) row.open_minutes -= segment / minute;
            if (item.entered != null && item.published) row.used_minutes += Math.max(0,
              Math.min(close, item.ends) - Math.max(open, item.starts, item.entered)) / minute;
            if (item.starts < begin || item.starts >= end || item.first_start != null || item.status === 'cancelled' || item.kind === 'block') continue;
            if (item.status === 'expired') row.no_show++;
            row[item.kind]++;
          }
        }
      }
      for (const row of hourly.filter(row => row.open_minutes || row.online || row.walkin)) {
        const open = Math.round(row.open_minutes * 100) / 100;
        const used = Math.round(row.used_minutes * 100) / 100;
        rows.push({ ...row, open_minutes: open, used_minutes: used,
          utilization: open > 0 ? Math.round(1000 * used / open) / 10 : 0 });
      }
    }
    return rows;
  }

  async function deliver(gateway, key) {
    if (!gateway || !key) return;
    const now = clock();
    const message = get(`SELECT n.id,n.title,n.detail,n.attempts,u.email FROM notifications n JOIN users u ON u.id=n.user_id
      WHERE u.enabled=1 AND u.email NOT LIKE '%@thu-vien.example' AND n.emailed IS NULL AND n.event_key NOT LIKE 'dispatch-%'
      AND n.attempts < 5 AND n.created>? AND n.next_attempt<=? ORDER BY n.id LIMIT 1`, now - day, now);
    if (!message) return;
    const claimed = run('UPDATE notifications SET attempts=attempts+1,next_attempt=? WHERE id=? AND next_attempt<=? AND emailed IS NULL',
      now + 60_000 * (message.attempts + 1), message.id, now);
    if (!claimed.changes) return;
    try {
      const response = await fetch(gateway, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8_000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, 'Idempotency-Key': 'library-' + message.id },
        body: JSON.stringify({ to: message.email, subject: message.title, text: message.detail }) });
      if (response.ok) run('UPDATE notifications SET emailed=? WHERE id=?', clock(), message.id);
      else console.error('Cổng gửi email trả về mã', response.status);
    } catch {
      console.error('Không kết nối được cổng gửi email.');
    }
  }

  return { personal, modify, issues, report, deliver, waiting, remind, alertOverdue, autoReleaseNotice, bookingNotice, waitNotice };
}
