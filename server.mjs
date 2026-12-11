import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import qrcode from 'qrcode-generator';
import { openLibrary, Problem } from './library.mjs';
import { studentRegistration } from './registration.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/admin.js', ['admin.js', 'text/javascript; charset=utf-8']],
  ['/equipment.js', ['equipment.js', 'text/javascript; charset=utf-8']],
  ['/tools.js', ['tools.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/vju-logo.webp', ['vju-logo.webp', 'image/webp']],
  ['/vju-icon.png', ['vju-icon.png', 'image/png']],
]);

async function readBody(request, limit) {
  if (Number(request.headers['content-length']) > limit) throw new Problem(413, 'Tệp gửi lên quá lớn.');
  const chunks = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > limit) throw new Problem(413, 'Tệp gửi lên quá lớn.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

async function readJson(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new Problem(415, 'Yêu cầu cần có dữ liệu JSON.');
  }
  const data = await readBody(request, 20_000);
  try {
    const value = JSON.parse(data.toString());
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new Problem(400, 'Dữ liệu gửi lên không hợp lệ.');
  }
}

export function makeServer(library, { secure = false, sweepMs = 1000, mailGateway, mailKey,
  allowUnverifiedRegistration = false, publicOrigin } = {}) {
  const streams = new Set();
  const loginAttempts = new Map();
  const registration = studentRegistration(library, { mailGateway, mailKey,
    allowUnverified: allowUnverifiedRegistration });
  refreshSchedule();
  let revision = library.revision();
  let lastHeartbeat = Date.now();
  let lastMail = 0;
  let delivering = false;
  function broadcast() {
    const latest = library.revision();
    if (latest === revision) return;
    revision = latest;
    for (const client of streams) client.write('event: change\ndata: ' + revision + '\n\n');
  }
  function refreshSchedule() {
    library.sweep();
    library.extras.waiting();
    library.extras.remind();
    library.equipment.sweep();
  }
  const timer = setInterval(() => {
    try {
      refreshSchedule();
      broadcast();
      if (mailGateway && !delivering && Date.now() - lastMail >= 3000) {
        lastMail = Date.now();
        delivering = true;
        void library.extras.deliver(mailGateway, mailKey).catch(console.error).finally(() => { delivering = false; });
      }
      if (Date.now() - lastHeartbeat >= 15_000) {
        lastHeartbeat = Date.now();
        registration.expire(lastHeartbeat);
        for (const client of streams) client.write(': heartbeat\n\n');
        for (const [address, attempt] of loginAttempts) {
          if (attempt.until <= lastHeartbeat) loginAttempts.delete(address);
        }
      }
    } catch (error) {
      console.error('Lỗi cập nhật lịch', error);
    }
  }, sweepMs);
  timer.unref();

  function cookie(value, age) {
    return 'library_session=' + value + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + age + (secure ? '; Secure' : '');
  }

  function limitAttempts(key) {
    const now = Date.now();
    const recent = loginAttempts.get(key);
    const attempt = recent?.until > now ? recent : { until: now + 60_000, count: 0 };
    if (attempt.count >= 20) throw new Problem(429, 'Thử lại sau một phút.');
    attempt.count++;
    loginAttempts.set(key, attempt);
  }

  const server = createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'same-origin');
    response.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    const json = (value, status = 200) => {
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(value));
    };
    try {
      const { pathname, searchParams } = new URL(request.url, 'http://library.local');
      const method = request.method;
      if (method === 'GET' && assets.has(pathname)) {
        const [file, mime] = assets.get(pathname);
        response.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' });
        response.end(readFileSync(new URL('./public/' + file, import.meta.url)));
        return;
      }
      const media = /^\/media\/([a-f0-9]{32})$/.exec(pathname);
      if (method === 'GET' && media) {
        const file = library.photo(media[1]);
        if (!file) throw new Problem(404, 'Ảnh không tồn tại.');
        response.writeHead(200, { 'Content-Type': file.mime, 'Cache-Control': 'public,max-age=86400' });
        response.end(file.content);
        return;
      }
      if (request.headers['sec-fetch-site'] === 'cross-site' && method !== 'GET') {
        throw new Problem(403, 'Yêu cầu đến từ trang khác.');
      }
      const token = /(?:^|;\s*)library_session=([a-f0-9]{64})(?:;|$)/.exec(request.headers.cookie || '')?.[1];
      const viewer = library.viewer(token);
      if (pathname === '/api/events' && method === 'GET') {
        response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache,no-transform',
          'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
        response.write('retry: 1500\nevent: change\ndata: ' + revision + '\n\n');
        streams.add(response);
        response.on('close', () => streams.delete(response));
        return;
      }
      if (method === 'GET') {
        if (pathname === '/api/catalog') return json({ ...library.catalog(), viewer, registration: registration.config });
        if (pathname === '/api/availability') return json(library.available({
          mode: searchParams.get('mode'), minutes: Number(searchParams.get('minutes')), space_id: searchParams.has('space_id') ? Number(searchParams.get('space_id')) : null,
          starts: Number(searchParams.get('starts')), ends: Number(searchParams.get('ends'))
        }));
        if (pathname === '/api/bookings') return json(library.history(viewer, searchParams.get('date'), searchParams.get('mine') === '1'));
        if (pathname === '/api/dispatch-queue') return json(library.dispatchQueue(viewer));
        if (pathname === '/api/admin') return json(library.adminData(viewer));
        if (pathname === '/api/student') return json(library.findStudent(viewer, searchParams.get('code')));
        if (pathname === '/api/equipment') return json(library.equipment.list(viewer));
        if (pathname === '/api/personal') return json(library.extras.personal(viewer));
        if (pathname === '/api/issues') return json(library.extras.issues(viewer));
        if (pathname === '/api/report') {
          const rows = library.extras.report(viewer, searchParams.get('from'), searchParams.get('to'));
          if (searchParams.get('format') !== 'csv') return json(rows);
          const headings = ['Tầng','Khu','Giờ','Phút khả dụng','Phút sử dụng','Tỷ lệ (%)','Không đến','Online','Trực tiếp'];
          const csv = value => {
            const text = String(value);
            return '"' + (/^[=+@\-\t\r\n]/.test(text.trimStart()) ? "'" : '') + text.replaceAll('"', '""') + '"';
          };
          response.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store',
            'Content-Disposition': 'attachment; filename="bao-cao-thu-vien.csv"' });
          response.end('\ufeff' + [headings, ...rows.map(({ floor, zone, hour, open_minutes, used_minutes, utilization, no_show, online, walkin }) =>
            [floor, zone, hour, open_minutes, used_minutes, utilization, no_show, online, walkin])]
            .map(row => row.map(csv).join(',')).join('\r\n'));
          return;
        }
      }
      if (pathname === '/api/password-reset/request' && method === 'POST') {
        limitAttempts(pathname + ':' + request.socket.remoteAddress);
        return json(await registration.requestReset(await readJson(request)));
      }
      if (pathname === '/api/password-reset/confirm' && method === 'POST') {
        limitAttempts(pathname + ':' + request.socket.remoteAddress);
        const result = registration.confirmReset(await readJson(request));
        broadcast();
        return json(result);
      }
      if (['/api/login', '/api/register'].includes(pathname) && method === 'POST') {
        limitAttempts(pathname + ':' + request.socket.remoteAddress);
        const body = await readJson(request);
        const result = pathname === '/api/register' ? await registration.submit(body) : { session: library.login(body.email, body.password) };
        if (result.verification) return json({ verification: true }, 202);
        const session = result.session;
        response.setHeader('Set-Cookie', cookie(session, 604800));
        return json(library.viewer(session));
      }
      if (pathname === '/api/logout' && method === 'POST') {
        if (token) library.logout(token);
        response.setHeader('Set-Cookie', cookie('', 0));
        return json({ ok: true });
      }
      if (pathname === '/api/profile' && method === 'PATCH') {
        const profile = library.updateProfile(token, await readJson(request));
        broadcast();
        return json(profile);
      }
      if (pathname === '/api/profile/password' && method === 'POST') {
        if (!viewer) throw new Problem(401, 'Đăng nhập để đổi mật khẩu.');
        limitAttempts(pathname + ':' + viewer.id);
        const result = library.changePassword(token, await readJson(request));
        broadcast();
        return json(result);
      }
      const qr = /^\/api\/qr\/([A-Z0-9-]+)$/.exec(pathname);
      if (qr && method === 'POST') {
        const origin = new URL(publicOrigin || ((secure ? 'https://' : 'http://') + request.headers.host)).origin;
        const link = origin + '/#check-in=' + library.seatQR(viewer, qr[1]);
        const image = qrcode(0, 'M');
        image.addData(link);
        image.make();
        response.writeHead(200, { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store',
          'Content-Disposition': 'attachment; filename="check-in-' + qr[1] + '.gif"' });
        response.end(Buffer.from(image.createDataURL(6).split(',')[1], 'base64'));
        return;
      }
      if (pathname === '/api/check-in' && method === 'POST') {
        throw new Problem(403, 'Hãy đến quầy để thủ thư duyệt nhận chỗ.');
      }
      if (pathname === '/api/bookings' && method === 'POST') {
        const result = library.booking(viewer, await readJson(request));
        broadcast();
        return json(result, 201);
      }
      if (pathname==='/api/space-block' && method==='POST') {
        const body=await readJson(request);
        const result=library.blockSpace(viewer,body);
        broadcast();
        return json(result);
      }
      const booking = /^\/api\/bookings\/(\d+)$/.exec(pathname);
      if (booking && method === 'PATCH') {
        const result = library.editBooking(viewer, Number(booking[1]), await readJson(request));
        library.extras.waiting();
        broadcast();
        return json(result);
      }
      if (pathname.startsWith('/api/equipment/') && method === 'POST') {
        const body=await readJson(request);
        const task=pathname.slice('/api/equipment/'.length);
        const actions={request:()=>library.equipment.request(viewer,body),
          action:()=>library.equipment.action(viewer,body),
          configure:()=>library.equipment.configure(viewer,body),
          state:()=>library.equipment.setState(viewer,body)};
        if (!actions[task]) throw new Problem(404,'Không tìm thấy thao tác dụng cụ.');
        const result=actions[task]();
        broadcast();
        return json(result,task==='request'?201:200);
      }
      const equipmentPhoto=/^\/api\/equipment-photo\/([A-Z0-9-]+)$/.exec(pathname);
      if (equipmentPhoto && method==='PUT') {
        const result=library.equipment.photo(viewer,equipmentPhoto[1],request.headers['content-type'],
          await readBody(request,5_000_000));
        broadcast();
        return json(result,201);
      }
      const admin = /^\/api\/admin\/(\w+)$/.exec(pathname);
      if (admin && method === 'POST') {
        const result = library.admin(viewer, admin[1], await readJson(request));
        broadcast();
        return json(result);
      }
      const upload = /^\/api\/upload\/(seat|zone)\/([A-Z0-9-]+)$/.exec(pathname);
      if (upload && method === 'PUT') {
        if (!viewer || !['staff','admin'].includes(viewer.role)) throw new Problem(403, 'Chỉ nhân viên thư viện có quyền tải ảnh ghế.');
        const result = library.upload(viewer, upload[1], upload[2], request.headers['content-type'], await readBody(request, 5_000_000));
        broadcast();
        return json(result, 201);
      }
      const personal = /^\/api\/personal\/(favorite|read|wait|confirm-wait|cancel-wait|issue|resolve)$/.exec(pathname);
      if (personal && method === 'POST') {
        const result = library.extras.modify(viewer, personal[1], await readJson(request));
        library.extras.waiting();
        broadcast();
        return json(result);
      }
      throw new Problem(404, 'Không tìm thấy nội dung.');
    } catch (error) {
      if (error instanceof Problem) return json({ error: error.message, ...error.extras }, error.status);
      if (error.message.includes('student_overlap')) return json({ error: 'Sinh viên đã có một lượt trùng khung giờ.' }, 409);
      if (error.message.includes('equipment_overlap')) return json({ error:'Dụng cụ đã được giữ trong khung giờ này.' },409);
      if (error.message.includes('seat_overlap')) return json({ error: 'Chỗ đã có lượt khác trong khung giờ này.' }, 409);
      if (error.message.includes('constraint failed')) return json({ error: 'Dữ liệu bị trùng hoặc liên kết không hợp lệ.' }, 409);
      console.error(error);
      if (!response.headersSent) json({ error: 'Máy chủ gặp sự cố. Vui lòng thử lại.' }, 500);
      else response.end();
    }
  });
  server.on('close', () => clearInterval(timer));
  server.closeStreams = () => { for (const client of streams) client.end(); };
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const directory = resolve(process.env.DATA_DIR || './data');
  mkdirSync(directory, { recursive: true });
  const library = openLibrary(resolve(directory, 'library.sqlite'), {
    demo: process.env.DEMO_MODE === '1', demoPassword: process.env.DEMO_PASSWORD,
    adminEmail: process.env.ADMIN_EMAIL, adminPassword: process.env.ADMIN_PASSWORD
  });
  if (!library.demo) {
    const sample = library.db.prepare("SELECT 1 FROM users WHERE email LIKE '%@thu-vien.example' LIMIT 1").get();
    const admin = library.db.prepare("SELECT 1 FROM users WHERE role='admin' AND enabled=1 LIMIT 1").get();
    if (sample || !admin) {
      library.db.close();
      throw new Error(sample
        ? 'Dữ liệu còn tài khoản thử. Hãy dùng DATA_DIR riêng cho vận hành và tạo tài khoản quản trị thật.'
        : 'Chưa có quản trị viên. Đặt ADMIN_EMAIL và ADMIN_PASSWORD cho lần khởi tạo đầu.');
    }
  }
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const server = makeServer(library, { secure: process.env.SECURE_COOKIE === '1',
    mailGateway: process.env.MAIL_GATEWAY, mailKey: process.env.MAIL_GATEWAY_KEY,
    allowUnverifiedRegistration: process.env.ALLOW_UNVERIFIED_REGISTRATION === '1', publicOrigin: process.env.PUBLIC_ORIGIN });
  server.listen(port, host, () => console.log('Thư viện đang chạy tại http://' + host + ':' + port));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
    server.closeStreams();
    server.close(() => { library.db.close(); process.exit(0); });
  });
}
