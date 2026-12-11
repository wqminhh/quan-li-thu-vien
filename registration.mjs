import { randomInt, createHash, timingSafeEqual } from 'node:crypto';
import { Problem, validateStudentPassword } from './library.mjs';

export function studentRegistration(library, { mailGateway, mailKey, allowUnverified = false }) {
  const domain = 'st.vju.ac.vn';
  const verify = Boolean(mailGateway && mailKey);
  const enabled = verify || library.demo || allowUnverified;
  const pending = new Map();
  const resets = new Map();

  async function submit(body) {
    if (!enabled) throw new Problem(403, 'Liên hệ thủ thư để được cấp tài khoản.');
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Problem(400, 'Nhập địa chỉ email hợp lệ.');
    if (email.split('@')[1] !== domain) throw new Problem(400, 'Dùng email sinh viên có đuôi @' + domain + '.');
    validateStudentPassword(body.password, body.confirmPassword);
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
  async function requestReset(body) {
    if (!verify) throw new Problem(503, 'Chưa cấu hình khôi phục mật khẩu qua email. Liên hệ quản trị viên.');
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Problem(400, 'Nhập địa chỉ email hợp lệ.');
    const user = library.resetAccount(email);
    const now = Date.now();
    const current = resets.get(email);
    if (current && now < current.sent + 60_000) return { ok: true };
    if (!user) return { ok: true };
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const entry = { hash: createHash('sha256').update(code).digest(), attempts: 5,
      sent: now, expires: now + 600_000 };
    resets.set(email, entry);
    try {
      const response = await fetch(mailGateway, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + mailKey },
        body: JSON.stringify({ to: email, subject: 'Khôi phục mật khẩu thư viện',
          text: 'Mã khôi phục mật khẩu của bạn là ' + code + '. Mã có hiệu lực trong 10 phút.' }) });
      if (!response.ok) throw new Error();
    } catch {
      if (resets.get(email) === entry) resets.delete(email);
      throw new Problem(503, 'Chưa gửi được mã khôi phục. Vui lòng thử lại.');
    }
    return { ok: true };
  }
  function confirmReset(body) {
    if (!verify) throw new Problem(503, 'Chưa cấu hình khôi phục mật khẩu qua email.');
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const code = typeof body.code === 'string' ? body.code : '';
    const entry = resets.get(email);
    if (!entry || entry.expires <= Date.now() || !/^[0-9]{6}$/.test(code))
      throw new Problem(400, 'Mã không hợp lệ hoặc đã hết hạn. Hãy yêu cầu mã mới.');
    const hash = createHash('sha256').update(code).digest();
    if (!timingSafeEqual(hash, entry.hash)) {
      if (--entry.attempts <= 0) resets.delete(email);
      throw new Problem(400, 'Mã không hợp lệ hoặc đã hết hạn. Hãy yêu cầu mã mới.');
    }
    const result = library.resetPassword(email, body.password, body.confirmPassword);
    resets.delete(email);
    return result;
  }
  function expire(now) {
    for (const [email, entry] of pending) if (entry.expires <= now) pending.delete(email);
    for (const [email, entry] of resets) if (entry.expires <= now) resets.delete(email);
  }
  return { config: { enabled, domain, verify, unverified: allowUnverified && !verify && !library.demo,
    passwordReset: verify }, submit, requestReset, confirmReset, expire };
}
