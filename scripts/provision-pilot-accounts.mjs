import { randomBytes, randomInt, scryptSync } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const pilotAccounts = [
  { email: 'sv1@demo.vju.invalid', name: 'Sinh viên thử 1', code: 'DEMO-SV01', role: 'student' },
  { email: 'sv2@demo.vju.invalid', name: 'Sinh viên thử 2', code: 'DEMO-SV02', role: 'student' },
  { email: 'thuthu@demo.vju.invalid', name: 'Thủ thư thử', code: null, role: 'staff' },
  { email: 'kythuat@demo.vju.invalid', name: 'Nhân viên kỹ thuật thử', code: null, role: 'technical' },
  { email: 'admin@demo.vju.invalid', name: 'Quản trị viên thử', code: null, role: 'admin' }
];

export function provisionPilotAccounts(db, { rotate = false } = {}) {
  const existing = db.prepare(`SELECT id,email,role,student_code FROM users WHERE email IN (${pilotAccounts.map(() => '?').join(',')})`)
    .all(...pilotAccounts.map(account => account.email));
  if (rotate) {
    if (existing.length !== pilotAccounts.length || pilotAccounts.some(account => {
      const user = existing.find(row => row.email === account.email);
      return user?.role !== account.role || user.student_code !== account.code;
    })) throw new Error('Thiếu tài khoản thử hoặc vai trò đã đổi; không tự đặt lại mật khẩu.');
  } else if (existing.length || db.prepare("SELECT 1 FROM users WHERE student_code IN ('DEMO-SV01','DEMO-SV02') LIMIT 1").get()) {
    throw new Error('Tài khoản thử đã tồn tại hoặc trùng mã sinh viên. Dùng --rotate để cấp lại mật khẩu cho đủ năm tài khoản.');
  }

  const credentials = pilotAccounts.map(account => ({ ...account,
    password: Array.from({ length: 20 }, () => randomInt(10)).join('') }));
  db.exec('BEGIN IMMEDIATE');
  try {
    const insert = db.prepare('INSERT INTO users(email,name,student_code,role,password) VALUES(?,?,?,?,?)');
    const update = db.prepare('UPDATE users SET password=? WHERE id=?');
    const revoke = db.prepare('DELETE FROM sessions WHERE user_id=?');
    for (const account of credentials) {
      const salt = randomBytes(16).toString('hex');
      const passwordHash = salt + ':' + scryptSync(account.password, salt, 64).toString('hex');
      if (rotate) {
        const id = existing.find(row => row.email === account.email).id;
        update.run(passwordHash, id);
        revoke.run(id);
      } else insert.run(account.email, account.name, account.code, account.role, passwordHash);
    }
    db.exec('UPDATE revision SET value=value+1 WHERE id=1');
    db.exec('COMMIT');
    return credentials.map(({ email, role, password }) => ({ email, role, password }));
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!['--confirm-live', '--rotate'].includes(process.argv[2]) || process.env.DEMO_MODE === '1') {
    throw new Error('Chỉ dùng trên DATA_DIR vận hành: --confirm-live để tạo, --rotate để cấp lại mật khẩu.');
  }
  const file = join(resolve(process.env.DATA_DIR || './data'), 'library.sqlite');
  if (!existsSync(file)) throw new Error('Chưa có cơ sở dữ liệu vận hành tại ' + file);
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
    const credentials = provisionPilotAccounts(db, { rotate: process.argv[2] === '--rotate' });
    console.log('Đã cập nhật tài khoản thử trong ' + file + '. Mỗi mật khẩu chỉ được in trong lần chạy này:');
    for (const account of credentials) console.log(account.role + '  ' + account.email + '  ' + account.password);
  } finally {
    db.close();
  }
}
