export async function showEquipment(container,{api,esc,toast,viewer,time,dateLabel,confirmRequest}) {
  if (!viewer) {
    container.innerHTML='<div class="panel record"><h1>Mượn dụng cụ</h1><p>Đăng nhập để xem dụng cụ và lượt mượn.</p></div>';
    return;
  }
  const data=await api('/api/equipment');
  if (!container.isConnected) return;
  const staff=['technical','admin'].includes(viewer.role);
  const label={requested:'Chờ duyệt',approved:'Đã duyệt',handed:'Đang mượn',returned:'Đã trả',cancelled:'Đã hủy'};
  const actions=loan=>staff? (loan.state==='requested'?['approve','cancel']:loan.state==='approved'?['hand','cancel']
    :loan.state==='handed'?['return']:[]) : loan.state==='requested'?['cancel']:[];
  const typeCards=data.types.map(type=>'<article class="equipment-item equipment-type"><div class="equipment-item-visual"><span aria-hidden="true">DC</span></div>'
    +'<div class="equipment-item-body"><div class="equipment-item-heading"><div><span class="equipment-code">PHÒNG KỸ THUẬT</span><h3>'+esc(type.name)+'</h3></div>'
    +'<span class="equipment-status '+(type.available?'is-ready':'is-unavailable')+'">Còn '+Number(type.available)+' / '+Number(type.total)+'</span></div>'
    +'<p>Nhận và trả tại Phòng kỹ thuật · Dự kiến mượn 2 giờ</p>'
    +(viewer.role==='student'?'<button class="button equipment-quick" type="button" data-request="'+type.id+'"'
      +(type.available?'':' disabled')+'>Gửi yêu cầu mượn</button>':'')+'</div></article>').join('');
  const itemCards=staff?data.items.map(item=>{
    const status=item.state==='ready'?'Sẵn sàng':item.state==='maintenance'?'Tạm ngưng':'Ngừng phục vụ';
    return '<article class="equipment-item"><div class="equipment-item-visual">'
      +(item.photo?'<img src="'+esc(item.photo)+'" alt="Ảnh '+esc(item.id)+'">':'<span aria-hidden="true">DC</span>')
      +'</div><div class="equipment-item-body"><div class="equipment-item-heading"><div><span class="equipment-code">'+esc(item.id)+'</span><h3>'+esc(item.name)+'</h3></div>'
      +'<span class="equipment-status '+(item.state==='ready'?'is-ready':'is-unavailable')+'">'+status+'</span></div>'
      +'<p>Nơi nhận trả · '+esc(item.location)+'</p>'+(item.note?'<p>'+esc(item.note)+'</p>':'')
      +(staff?'<div class="equipment-item-actions"><button class="button secondary" data-state="'+esc(item.id)+'" data-next="'+(item.state==='ready'?'maintenance':'ready')+'">'
        +(item.state==='ready'?'Tạm ngưng':'Đưa vào phục vụ')+'</button><label>Thay ảnh<input type="file" accept="image/jpeg,image/png,image/webp" data-photo="'+esc(item.id)+'"></label></div>':'')
      +'</div></article>';
  }).join(''):'';
  const loanCards=data.loans.map(loan=>'<article class="equipment-loan"><div class="equipment-loan-main"><span class="equipment-code">'+esc(loan.item_id)+'</span>'
    +'<h3>'+esc(loan.name)+'</h3><p>'+dateLabel(loan.starts)+' · '+time(loan.starts)+'–'+time(loan.ends)+'</p>'
    +(staff?'<p>'+esc(loan.student_name)+' · '+esc(loan.student_code||'')+'</p>':'')+'</div>'
    +'<div class="equipment-loan-side"><span class="equipment-status '+(loan.state==='handed'?'is-ready':'')+'">'+label[loan.state]+'</span>'
    +(loan.state==='handed' && loan.ends<Date.now()?'<span class="equipment-overdue">Quá hạn trả</span>':'')
    +'<div class="actions">'+actions(loan).map(action=>'<button class="button secondary" data-loan="'+loan.id
      +'" data-action="'+action+'">'+({approve:'Duyệt',cancel:'Hủy',hand:'Đã giao',return:'Đã nhận lại'})[action]+'</button>').join('')
    +'</div></div></article>').join('');
  const adminForms=staff?'<section class="panel equipment-card equipment-admin"><div class="equipment-card-heading"><span class="equipment-step">03</span><div><h2>Quản lý dụng cụ</h2><p>Thêm tài sản và theo dõi từng món.</p></div></div>'
    +'<div class="equipment-admin-grid"><form id="equipment-category" class="equipment-form"><h3>Loại dụng cụ</h3><label>Tên loại mới<input name="name" required></label><button class="button secondary">Thêm loại</button></form>'
    +'<form id="equipment-item" class="equipment-form"><h3>Thêm tài sản</h3><div class="equipment-fields"><label>Mã tài sản<input name="id" required></label><label>Loại<select name="type_id">'
    +data.types.map(type=>'<option value="'+type.id+'">'+esc(type.name)+'</option>').join('')+'</select></label></div>'
    +'<div class="equipment-fields"><label>Nơi nhận trả<input name="location" required></label><label>Ghi chú<input name="note"></label></div>'
    +'<button class="button secondary">Thêm dụng cụ</button></form></div>'
    +(viewer.role==='admin'?'<form id="equipment-settings" class="equipment-settings"><label><input type="checkbox" name="allow_standalone"'
    +(data.settings.allow_standalone?' checked':'')+'> Cho mượn riêng không kèm lượt đặt ghế</label><button class="button secondary">Lưu quy định</button></form>':'')
    +'<div class="equipment-items equipment-inventory">'+(itemCards||'<p class="equipment-empty">Chưa có món nào.</p>')+'</div></section>':'';
  container.innerHTML='<div class="equipment-page"><div class="page-heading equipment-heading"><div><span class="equipment-kicker">PHÒNG KỸ THUẬT</span><h1>Mượn dụng cụ</h1><p>Chọn dụng cụ, gửi yêu cầu và nhận tại Phòng kỹ thuật.</p></div></div>'
    +'<section class="panel equipment-card equipment-catalog"><div class="equipment-card-heading"><span class="equipment-step">01</span><div><h2>Dụng cụ hiện có</h2><p>Số lượng có thể mượn ngay / tổng số đang phục vụ.</p></div></div>'
    +'<div class="equipment-items">'+(typeCards||'<p class="equipment-empty">Chưa có dụng cụ.</p>')+'</div></section>'
    +(viewer.role==='staff'?'':'<section class="panel equipment-card equipment-history"><div class="equipment-card-heading"><span class="equipment-step">02</span><div><h2>'+(staff?'Yêu cầu cần xử lý':'Lượt mượn của tôi')+'</h2><p>'+(staff?'Duyệt, giao và nhận lại tại Phòng kỹ thuật.':'Theo dõi yêu cầu và thời gian trả dự kiến.')+'</p></div></div>'
    +'<div class="equipment-loans">'+(loanCards||'<p class="equipment-empty">Chưa có lượt mượn.</p>')+'</div></section>')+adminForms+'</div>';
  container.onclick=async event=>{
    const button=event.target.closest('[data-loan],[data-state],[data-request]');
    if (!button) return;
    if (button.dataset.request) {
      const type=data.types.find(item=>item.id===Number(button.dataset.request));
      if (!type || !type.available) return;
      confirmRequest(type,async()=>{
        await api('/api/equipment/request','POST',{type_id:type.id});
        toast('Đã gửi yêu cầu đến Phòng kỹ thuật.');
        await showEquipment(container,{api,esc,toast,viewer,time,dateLabel,confirmRequest});
      });
      return;
    }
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
      await showEquipment(container,{api,esc,toast,viewer,time,dateLabel,confirmRequest});
    } catch(error) {toast(error.message,true);} finally {button.disabled=false;}
  };
  container.onchange=async event=>{
    const input=event.target.closest('[data-photo]');
    if (!input?.files[0]) return;
    try {
      await api('/api/equipment-photo/'+encodeURIComponent(input.dataset.photo),'PUT',input.files[0]);
      toast('Đã thay ảnh dụng cụ.');
      await showEquipment(container,{api,esc,toast,viewer,time,dateLabel,confirmRequest});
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
      await showEquipment(container,{api,esc,toast,viewer,time,dateLabel,confirmRequest});
    } catch(error) {toast(error.message,true);} finally {button.disabled=false;}
  };
}
