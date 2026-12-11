import { randomBytes } from 'node:crypto';
import { Problem } from './library.mjs';

export function equipmentService(db, { clock, enforceSlot, change, demo }) {
  const get = (sql, ...params) => db.prepare(sql).get(...params);
  const all = (sql, ...params) => db.prepare(sql).all(...params);
  const run = (sql, ...params) => db.prepare(sql).run(...params);
  function requireValue(ok, message, status=400) {
    if (!ok) throw new Problem(status,message);
  }
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result=fn();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      if (error.message?.includes('equipment_overlap')) throw new Problem(409,'Dụng cụ đã được giữ trong khung giờ này.');
      throw error;
    }
  }
  function notify(user, key, title, detail) {
    run('INSERT OR IGNORE INTO notifications(user_id,event_key,title,detail,created) VALUES(?,?,?,?,?)',
      user,key,title,detail,clock());
  }
  const operator = actor => actor && ['technical','admin'].includes(actor.role);
  function list(actor) {
    requireValue(actor,'Đăng nhập để xem dụng cụ.',401);
    const staff=operator(actor);
    return {
      settings: get('SELECT * FROM equipment_settings WHERE id=1'),
      types: all(`SELECT t.*, COUNT(i.id) AS total,
        SUM(CASE WHEN i.state='ready' AND NOT EXISTS (
          SELECT 1 FROM equipment_loans l WHERE l.item_id=i.id
          AND (l.state='handed' OR (l.state IN ('requested','approved') AND l.starts<? AND l.ends>?))
        ) THEN 1 ELSE 0 END) AS available
        FROM equipment_types t LEFT JOIN equipment_items i ON i.type_id=t.id AND i.state<>'retired'
        WHERE t.fixed=0 GROUP BY t.id ORDER BY t.name`,clock()+1,clock()),
      items: all(`SELECT i.*,t.name,t.fixed FROM equipment_items i JOIN equipment_types t ON t.id=i.type_id
        WHERE t.fixed=0 AND (i.state<>'retired' OR ?=1) ORDER BY i.id`,Number(staff)),
      loans: staff ? all(`SELECT l.*,i.type_id,t.name,u.name AS student_name,u.student_code
        FROM equipment_loans l JOIN equipment_items i ON i.id=l.item_id
        JOIN equipment_types t ON t.id=i.type_id JOIN users u ON u.id=l.user_id
        ORDER BY l.starts DESC LIMIT 150`)
        : all(`SELECT l.*,t.name FROM equipment_loans l JOIN equipment_items i ON i.id=l.item_id
          JOIN equipment_types t ON t.id=i.type_id WHERE l.user_id=? ORDER BY l.starts DESC LIMIT 100`,actor.id)
    };
  }
  function configure(actor, body) {
    requireValue(operator(actor),'Chỉ phòng kỹ thuật hoặc quản trị viên có quyền quản lý dụng cụ.',403);
    return transaction(() => {
      if (body.type==='settings') {
        requireValue(actor.role==='admin','Chỉ quản trị viên được đổi quy định mượn.',403);
        requireValue(body.allow_standalone===0 || body.allow_standalone===1,'Cấu hình không hợp lệ.');
        run('UPDATE equipment_settings SET allow_standalone=? WHERE id=1',body.allow_standalone);
      } else if (body.type==='stock') {
        const name=String(body.name||'').trim().slice(0,80);
        const quantity=Number(body.quantity);
        requireValue(name && Number.isInteger(quantity) && quantity>=1 && quantity<=100,
          'Nhập tên dụng cụ và số lượng từ 1 đến 100.');
        let category=get('SELECT id,fixed FROM equipment_types WHERE name=? COLLATE NOCASE',name);
        requireValue(!category || !category.fixed,'Loại này không được cho mượn.');
        if (!category) {
          const id=run('INSERT INTO equipment_types(name,fixed) VALUES(?,0)',name).lastInsertRowid;
          category={id,fixed:0};
        }
        for (let index=0;index<quantity;index++) {
          const id='EQ-'+randomBytes(12).toString('hex').toUpperCase();
          run('INSERT INTO equipment_items(id,type_id,location) VALUES(?,?,?)',id,category.id,'Phòng kỹ thuật');
        }
      } else if (body.type==='category') {
        const name=String(body.name||'').trim().slice(0,80);
        requireValue(name,'Nhập tên loại dụng cụ.');
        run('INSERT INTO equipment_types(name,fixed) VALUES(?,0)',name);
      } else if (body.type==='item') {
        const id=String(body.id||'').trim().toUpperCase();
        requireValue(/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(id) && id.length<=32,'Mã dụng cụ không hợp lệ.');
        const category=get('SELECT fixed FROM equipment_types WHERE id=?',body.type_id);
        requireValue(category && !category.fixed,'Chọn loại dụng cụ có thể mượn.');
        const location=String(body.location||'').trim().slice(0,80);
        requireValue(location,'Nhập nơi nhận trả.');
        const note=String(body.note||'').trim().slice(0,300);
        const previous=get('SELECT * FROM equipment_items WHERE id=?',id);
        if (previous) {
          requireValue(!get(`SELECT 1 FROM equipment_loans WHERE item_id=? AND state IN
            ('requested','approved','handed') AND ends>?`,id,clock()),'Xử lý lượt mượn hiện có trước khi sửa món này.',409);
          run('UPDATE equipment_items SET type_id=?,location=?,note=? WHERE id=?',body.type_id,location,note,id);
        } else run('INSERT INTO equipment_items(id,type_id,location,note) VALUES(?,?,?,?)',id,body.type_id,location,note);
      } else throw new Problem(400,'Thao tác quản trị không hợp lệ.');
      change();
      return {ok:true};
    });
  }
  function request(actor, body) {
    requireValue(actor?.role==='student','Chỉ sinh viên có thể yêu cầu mượn dụng cụ.',403);
    const now=clock();
    return transaction(() => {
      const quick=body.type_id!=null;
      const item=quick?get(`SELECT i.*,t.fixed FROM equipment_items i JOIN equipment_types t ON t.id=i.type_id
        WHERE t.id=? AND t.fixed=0 AND i.state='ready' AND NOT EXISTS (
          SELECT 1 FROM equipment_loans l WHERE l.item_id=i.id
          AND (l.state='handed' OR (l.state IN ('requested','approved') AND l.starts<? AND l.ends>?))) ORDER BY i.id LIMIT 1`,
        body.type_id,now+2*60*60_000,now)
        :get(`SELECT i.*,t.fixed FROM equipment_items i JOIN equipment_types t ON t.id=i.type_id WHERE i.id=?`,body.item_id);
      requireValue(item && item.state==='ready' && !item.fixed,'Dụng cụ chưa sẵn sàng.',409);
      let starts=quick?now:body.starts,ends=quick?now+2*60*60_000:body.ends,bookingId=null;
      if (quick) {
        requireValue(Number.isInteger(body.type_id),'Loại dụng cụ không hợp lệ.');
      } else if (body.booking_id != null) {
        const booking=get("SELECT * FROM bookings WHERE id=? AND user_id=? AND status IN ('reserved','active')",
          body.booking_id,actor.id);
        requireValue(booking,'Không tìm thấy lượt đặt chỗ hợp lệ.',404);
        bookingId=booking.id;
        starts=booking.starts;
        ends=booking.ends;
      } else {
        requireValue(get('SELECT allow_standalone FROM equipment_settings WHERE id=1').allow_standalone,
          'Thư viện chưa nhận mượn dụng cụ riêng.',403);
        enforceSlot(starts,ends,now,'online');
      }
      requireValue(ends>now,'Khung mượn đã kết thúc.',409);
      const id=run(`INSERT INTO equipment_loans(item_id,user_id,booking_id,starts,ends,state,created)
        VALUES(?,?,?,?,?,'requested',?)`,item.id,actor.id,bookingId,starts,ends,now).lastInsertRowid;
      notify(actor.id,'equipment-request-'+id,'Đã gửi yêu cầu mượn',item.id+' · Chờ phòng kỹ thuật duyệt.');
      for (const recipient of all("SELECT id FROM users WHERE enabled=1 AND role='technical'"))
        notify(recipient.id,'equipment-new-'+id,'Yêu cầu mượn mới',item.id+' · Yêu cầu #'+id+' cần xử lý.');
      change();
      return get('SELECT * FROM equipment_loans WHERE id=?',id);
    });
  }
  function action(actor, body) {
    requireValue(actor,'Đăng nhập để tiếp tục.',401);
    return transaction(() => {
      const before=get('SELECT * FROM equipment_loans WHERE id=?',body.id);
      const staff=operator(actor);
      requireValue(before && (staff || (actor.role==='student' && before.user_id===actor.id)),'Không tìm thấy lượt mượn.',404);
      const now=clock();
      const transitions={
        approve:['requested','approved'], hand:['approved','handed'], return:['handed','returned'],
        cancel:['requested','cancelled']
      };
      const transition=body.action==='cancel' && staff && before.state==='approved' ? ['approved','cancelled'] : transitions[body.action];
      requireValue(transition && before.state===transition[0],'Lượt mượn đã đổi trạng thái.',409);
      requireValue(staff || body.action==='cancel','Chỉ nhân viên có quyền bàn giao.',403);
      if (body.action==='hand' && before.booking_id) requireValue(get("SELECT 1 FROM bookings WHERE id=? AND status IN ('reserved','active')",before.booking_id),
        'Lượt đặt ghế đã kết thúc.',409);
      if (body.action==='hand') requireValue(now>=before.starts-10*60_000 && now<before.ends,
        'Chỉ bàn giao gần khung mượn còn hiệu lực.',409);
      if (body.action==='approve') requireValue(now<before.ends,'Khung mượn đã kết thúc.',409);
      const note=String(body.note||'').trim().slice(0,300);
      run('UPDATE equipment_loans SET state=?,handed_at=CASE WHEN ?=? THEN ? ELSE handed_at END,'
        +'returned_at=CASE WHEN ?=? THEN ? ELSE returned_at END,return_note=CASE WHEN ?=? THEN ? ELSE return_note END WHERE id=?',
        transition[1],body.action,'hand',now,body.action,'return',now,body.action,'return',note,before.id);
      if (body.action==='return' && body.damaged) run("UPDATE equipment_items SET state='maintenance' WHERE id=?",before.item_id);
      const after=get('SELECT * FROM equipment_loans WHERE id=?',before.id);
      if (staff) run('INSERT INTO equipment_audit(actor,loan_id,action,at,before_state,after_state) VALUES(?,?,?,?,?,?)',
        actor.id,before.id,body.action,now,JSON.stringify(before),JSON.stringify(after));
      notify(before.user_id,'equipment-'+body.action+'-'+before.id,
        ({approve:'Yêu cầu mượn đã duyệt',hand:'Đã bàn giao dụng cụ',return:'Đã nhận lại dụng cụ',cancel:'Đã hủy yêu cầu mượn'})[body.action],
        before.item_id + (note ? ' · '+note : ''));
      change();
      return after;
    });
  }
  function setState(actor, body) {
    requireValue(operator(actor),'Chỉ phòng kỹ thuật có quyền xử lý dụng cụ.',403);
    requireValue(['ready','maintenance','retired'].includes(body.state),'Trạng thái không hợp lệ.');
    return transaction(() => {
      const item=get('SELECT * FROM equipment_items WHERE id=?',body.id);
      requireValue(item,'Không tìm thấy dụng cụ.',404);
      if (body.state!=='ready') requireValue(!get(`SELECT 1 FROM equipment_loans WHERE item_id=? AND state IN
        ('requested','approved','handed') AND ends>?`,item.id,clock()),'Xử lý các lượt mượn trước khi tạm ngưng.',409);
      run('UPDATE equipment_items SET state=? WHERE id=?',body.state,item.id);
      change();
      return {ok:true};
    });
  }
  function sweep() {
    const now=clock();
    for (const loan of all("SELECT id,user_id,item_id FROM equipment_loans WHERE state IN ('requested','approved') AND ends<=?",now)) {
      run("UPDATE equipment_loans SET state='cancelled' WHERE id=?",loan.id);
      notify(loan.user_id,'equipment-window-ended-'+loan.id,'Yêu cầu mượn đã kết thúc',
        loan.item_id+' · Khung mượn đã hết trước khi bàn giao.');
      change();
    }
    for (const loan of all(`SELECT l.* FROM equipment_loans l JOIN bookings b ON b.id=l.booking_id
      WHERE l.state IN ('requested','approved') AND b.status NOT IN ('reserved','active')`)) {
      run("UPDATE equipment_loans SET state='cancelled' WHERE id=?",loan.id);
      notify(loan.user_id,'equipment-seat-cancel-'+loan.id,'Yêu cầu mượn đã hủy',
        loan.item_id+' · Lượt đặt ghế không còn hiệu lực.');
      change();
    }
    for (const loan of all("SELECT id,user_id,item_id FROM equipment_loans WHERE state='handed' AND ends>? AND ends<=?",
      now,now+10*60_000)) {
      notify(loan.user_id,'equipment-due-'+loan.id,'Sắp đến hạn trả dụng cụ',
        loan.item_id+' · Vui lòng chuẩn bị trả tại quầy.');
    }
    for (const loan of all("SELECT id,user_id,item_id,ends FROM equipment_loans WHERE state='handed' AND ends<=?",now)) {
      notify(loan.user_id,'equipment-overdue-'+loan.id,'Dụng cụ quá hạn trả',loan.item_id+' · Vui lòng trả tại quầy.');
      for (const recipient of all("SELECT id FROM users WHERE enabled=1 AND role IN ('technical','admin')")) {
        notify(recipient.id,'equipment-staff-overdue-'+loan.id,'Dụng cụ quá hạn trả',
          loan.item_id+' · Kiểm tra lượt mượn #'+loan.id+'.');
      }
    }
  }
  function photo(actor,id,mime,content) {
    requireValue(operator(actor),'Chỉ phòng kỹ thuật có quyền tải ảnh dụng cụ.',403);
    requireValue(['image/jpeg','image/png','image/webp'].includes(mime) && content.length>0 && content.length<=5_000_000,
      'Ảnh phải là JPEG, PNG hoặc WebP, tối đa 5 MB.');
    return transaction(() => {
      const item=get('SELECT photo FROM equipment_items WHERE id=?',id);
      requireValue(item,'Không tìm thấy dụng cụ.',404);
      const key=randomBytes(16).toString('hex');
      run('INSERT INTO photos VALUES(?,?,?)',key,mime,content);
      run('UPDATE equipment_items SET photo=? WHERE id=?','/media/'+key,id);
      if (item.photo?.startsWith('/media/')) run('DELETE FROM photos WHERE id=?',item.photo.slice(7));
      change();
      return {photo:'/media/'+key};
    });
  }
  if (demo) {
    for (const [name,prefix,count] of [['Ổ sạc','SAC',3],['Mic','MIC',2],['Dây HDMI','HDMI',3],['Bút bảng','BUT',4]]) {
      run('INSERT OR IGNORE INTO equipment_types(name,fixed) VALUES(?,0)',name);
      const type=get('SELECT id FROM equipment_types WHERE name=?',name);
      for (let number=1;number<=count;number++) {
        const id=number===1 && ['HDMI','BUT'].includes(prefix)?'DEMO-'+prefix+'-01':'DEMO-'+prefix+'-'+String(number).padStart(2,'0');
        run(`INSERT OR IGNORE INTO equipment_items(id,type_id,location,note)
          VALUES(?,?,?,?)`,id,type.id,'Phòng kỹ thuật','Dữ liệu minh họa');
      }
    }
    run("UPDATE equipment_items SET location='Phòng kỹ thuật' WHERE id LIKE 'DEMO-%' AND location='Quầy thủ thư'");
  } else if (!get('SELECT 1 FROM equipment_items LIMIT 1')) {
    for (const [name, prefix, count] of [
      ['Ổ sạc', 'SAC', 20], ['Mic', 'MIC', 10], ['Dây HDMI', 'HDMI', 10], ['Bút bảng', 'BUT', 20]
    ]) {
      run('INSERT OR IGNORE INTO equipment_types(name,fixed) VALUES(?,0)', name);
      const type = get('SELECT id FROM equipment_types WHERE name=?', name);
      for (let number = 1; number <= count; number++) {
        run('INSERT INTO equipment_items(id,type_id,location,note) VALUES(?,?,?,?)',
          prefix + '-' + String(number).padStart(3, '0'), type.id, 'Phòng kỹ thuật', '');
      }
    }
  }
  return {list,configure,request,action,setState,sweep,photo};
}
