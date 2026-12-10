export async function showEquipment(container,{api,esc,toast,viewer,time,dateLabel}) {
  if (!viewer) {
    container.innerHTML='<div class="panel record"><h1>Mượn dụng cụ</h1><p>Đăng nhập để xem dụng cụ và lượt mượn.</p></div>';
    return;
  }
  const [data,bookings]=await Promise.all([api('/api/equipment'),
    viewer.role==='student'?api('/api/bookings?mine=1'):Promise.resolve([])]);
  if (!container.isConnected) return;
  const staff=viewer.role!=='student';
  const options=bookings.filter(booking=>['reserved','active'].includes(booking.status))
    .map(booking=>'<option value="'+booking.id+'">'+esc(booking.seat_id)+' · '+dateLabel(booking.starts)
      +' '+time(booking.starts)+'–'+time(booking.ends)+'</option>').join('');
  const label={requested:'Chờ duyệt',approved:'Đã duyệt',handed:'Đang mượn',returned:'Đã trả',cancelled:'Đã hủy'};
  const actions=loan=>staff? (loan.state==='requested'?['approve','cancel']:loan.state==='approved'?['hand','cancel']
    :loan.state==='handed'?['return']:[]) : loan.state==='requested'?['cancel']:[];
  container.innerHTML='<div class="page-heading"><h1>Mượn dụng cụ</h1></div>'
    +'<section class="panel"><h2>Dụng cụ</h2><div class="records">'+data.items.map(item=>
      '<article class="record"><strong>'+esc(item.id)+' · '+esc(item.name)+'</strong><p>'
      +esc(item.location)+' · '+(item.state==='ready'?'Sẵn sàng':item.state==='maintenance'?'Tạm ngưng':'Ngừng phục vụ')
      +(item.note?' · '+esc(item.note):'')+'</p>'+(item.photo?'<img class="equipment-photo" src="'+esc(item.photo)+'" alt="Ảnh '+esc(item.id)+'">':'')
      +(staff?'<div class="actions"><button class="button secondary" data-state="'+esc(item.id)+'" data-next="'+(item.state==='ready'?'maintenance':'ready')+'">'
      +(item.state==='ready'?'Tạm ngưng':'Đưa vào phục vụ')+'</button><label>Thay ảnh<input type="file" accept="image/jpeg,image/png,image/webp" data-photo="'+esc(item.id)+'"></label></div>':'')
      +'</article>').join('')+'</div></section>'
    +(viewer.role==='student'?'<section class="panel"><h2>Yêu cầu mượn</h2><form id="equipment-request">'
      +'<label>Dụng cụ<select name="item_id">'+data.items.filter(item=>item.state==='ready').map(item=>
        '<option value="'+esc(item.id)+'">'+esc(item.id)+' · '+esc(item.name)+'</option>').join('')+'</select></label>'
      +'<label>Lượt đặt chỗ<select name="booking_id">'+(data.settings.allow_standalone?'<option value="">Mượn riêng</option>':'')
      +options+'</select></label>'
      +(data.settings.allow_standalone?'<div class="fields"><label>Bắt đầu nếu mượn riêng<input name="starts" type="datetime-local"></label>'
        +'<label>Kết thúc nếu mượn riêng<input name="ends" type="datetime-local"></label></div>':'')
      +'<button class="button" type="submit">Gửi yêu cầu</button></form></section>':'')
    +'<section class="panel"><h2>'+ (staff?'Lượt mượn và bàn giao':'Lượt mượn của tôi')+'</h2><div class="records">'
      +(data.loans.map(loan=>'<article class="record"><strong>'+esc(loan.item_id)+' · '+esc(loan.name)
        +'</strong><p>'+dateLabel(loan.starts)+' '+time(loan.starts)+'–'+time(loan.ends)
        +' · '+label[loan.state]+(staff?' · '+esc(loan.student_name)+' '+esc(loan.student_code||''):'')
        +(loan.state==='handed' && loan.ends<Date.now()?' · Quá hạn trả':'')+'</p>'
        +'<div class="actions">'+actions(loan).map(action=>'<button class="button secondary" data-loan="'+loan.id
          +'" data-action="'+action+'">'+({approve:'Duyệt',cancel:'Hủy',hand:'Đã giao',return:'Đã nhận lại'})[action]+'</button>').join('')
        +'</div></article>').join('')||'<p>Chưa có lượt mượn.</p>')+'</div></section>'
    +(viewer.role==='admin'?'<section class="panel"><h2>Quản lý dụng cụ</h2>'
      +'<form id="equipment-category"><label>Loại mới<input name="name" required></label><button class="button secondary">Thêm loại</button></form>'
      +'<form id="equipment-item"><label>Mã tài sản<input name="id" required></label><label>Loại<select name="type_id">'
      +data.types.map(type=>'<option value="'+type.id+'">'+esc(type.name)+'</option>').join('')+'</select></label>'
      +'<label>Nơi nhận trả<input name="location" required></label><label>Ghi chú<input name="note"></label>'
      +'<button class="button secondary">Thêm dụng cụ</button></form>'
      +'<form id="equipment-settings"><label><input type="checkbox" name="allow_standalone"'
      +(data.settings.allow_standalone?' checked':'')+'> Cho mượn riêng không kèm lượt đặt ghế</label>'
      +'<button class="button secondary">Lưu quy định</button></form></section>':'');
  container.onclick=async event=>{
    const button=event.target.closest('[data-loan],[data-state]');
    if (!button) return;
    button.disabled=true;
    try {
      if (button.dataset.loan) {
        const action=button.dataset.action;
        const note=action==='return'?prompt('Ghi chú khi nhận lại', ''):undefined;
        if (action==='return' && note===null) return;
        const damaged=action==='return' && confirm('Dụng cụ bị hỏng hoặc cần kiểm tra?');
        await api('/api/equipment/action','POST',{id:Number(button.dataset.loan),action,note,damaged});
      } else await api('/api/equipment/state','POST',{id:button.dataset.state,state:button.dataset.next});
      toast('Đã cập nhật dụng cụ.');
      await showEquipment(container,{api,esc,toast,viewer,time,dateLabel});
    } catch(error) {toast(error.message,true);} finally {button.disabled=false;}
  };
  container.onchange=async event=>{
    const input=event.target.closest('[data-photo]');
    if (!input?.files[0]) return;
    try {
      await api('/api/equipment-photo/'+encodeURIComponent(input.dataset.photo),'PUT',input.files[0]);
      toast('Đã thay ảnh dụng cụ.');
      await showEquipment(container,{api,esc,toast,viewer,time,dateLabel});
    } catch(error) {toast(error.message,true);}
  };
  container.onsubmit=async event=>{
    const form=event.target;
    if (!form.id.startsWith('equipment-')) return;
    event.preventDefault();
    const button=form.querySelector('button');
    button.disabled=true;
    try {
      const values=Object.fromEntries(new FormData(form));
      if (form.id==='equipment-request') {
        const body={item_id:values.item_id};
        if (values.booking_id) body.booking_id=Number(values.booking_id);
        else {
          body.starts=Date.parse(values.starts+':00+07:00');
          body.ends=Date.parse(values.ends+':00+07:00');
        }
        await api('/api/equipment/request','POST',body);
      } else {
        const body=form.id==='equipment-category'?{type:'category',name:values.name}
          :form.id==='equipment-item'?{type:'item',...values,type_id:Number(values.type_id)}
          :{type:'settings',allow_standalone:Number(form.elements.allow_standalone.checked)};
        await api('/api/equipment/configure','POST',body);
      }
      toast('Đã lưu yêu cầu.');
      await showEquipment(container,{api,esc,toast,viewer,time,dateLabel});
    } catch(error) {toast(error.message,true);} finally {button.disabled=false;}
  };
}
