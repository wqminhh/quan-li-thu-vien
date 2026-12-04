import { randomInt } from 'node:crypto';
import { Problem } from './library.mjs';

export function studentRegistration(library, { schoolDomain, mailGateway, mailKey }) {
  const domain = schoolDomain?.trim().toLowerCase();
  const verify = Boolean(domain && mailGateway && mailKey);
  const enabled = verify || library.demo;
  const pending = new Map();

  async function submit(body) {
    if (!enabled) throw new Problem(403, 'Liên hệ thủ thư để được cấp tài khoản.');
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Problem(400, 'Nhập địa chỉ email hợp lệ.');
    if (domain && email.split('@')[1] !== domain) throw new Problem(400, 'Dùng địa chỉ email trường có đuôi @' + domain + '.');
    if (typeof body.password !== 'string' || body.password.length < 10 || body.password.length > 256) {
      throw new Problem(400, 'Dùng mật khẩu từ 10 đến 256 ký tự.');
    }
    if (!verify) return { session: library.register(email, body.password) };

    const now = Date.now();
    const challenge = pending.get(email);
    if (body.code !== undefined) {
      if (!challenge || challenge.expires <= now) throw new Problem(400, 'Mã đã hết hạn. Hãy yêu cầu mã mới.');
      if (body.code !== challenge.code) {
        if (--challenge.attempts === 0) pending.delete(email);
        throw new Problem(400, 'Mã xác nhận chưa đúng. Kiểm tra lại email hoặc yêu cầu mã mới.');
      }
      pending.delete(email);
      return { session: library.register(email, body.password) };
    }
    if (challenge && now < challenge.sent + 60_000) return { verification: true };
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const next = { code, attempts: 5, sent: now, expires: now + 600_000 };
    pending.set(email, next);
    try {
      const response = await fetch(mailGateway, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + mailKey },
        body: JSON.stringify({ to: email, subject: 'Xác nhận email đăng ký thư viện',
          text: 'Mã đăng ký thư viện của bạn là ' + code + '. Mã có hiệu lực trong 10 phút.' }) });
      if (!response.ok) throw new Error();
    } catch {
      if (pending.get(email) === next) pending.delete(email);
      throw new Problem(503, 'Chưa gửi được mã xác nhận. Vui lòng thử lại.');
    }
    return { verification: true };
  }
  function expire(now) {
    for (const [email, entry] of pending) if (entry.expires <= now) pending.delete(email);
  }
  return { config: { enabled, domain: domain || null, verify }, submit, expire };
}
