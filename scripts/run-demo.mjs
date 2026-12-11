import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { resolve } from 'node:path';

const demoData = resolve('./data-demo');
const productionData = resolve(process.env.DATA_DIR || './data');
if (demoData === productionData) {
  console.error('DATA_DIR vận hành trùng thư mục demo. Hãy dùng thư mục khác cho vận hành.');
  process.exit(1);
}
const demoPassword = Array.from({ length: 12 }, () => randomInt(10)).join('');
console.log('Mật khẩu tài khoản thử cho lần chạy này: ' + demoPassword);
const child = spawn(process.execPath, ['--watch', 'server.mjs'], {
  stdio: 'inherit', env: { ...process.env, DEMO_MODE: '1', DATA_DIR: demoData,
    DEMO_PASSWORD: demoPassword, ADMIN_EMAIL: '', ADMIN_PASSWORD: '', MAIL_GATEWAY: '', MAIL_GATEWAY_KEY: '' }
});
child.on('exit', code => { process.exitCode = code || 0; });
