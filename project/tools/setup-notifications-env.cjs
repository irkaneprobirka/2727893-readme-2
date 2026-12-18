const { randomBytes } = require('node:crypto');
const { existsSync, readFileSync, writeFileSync, appendFileSync } = require('node:fs');
const path = require('node:path');
require('./setup-auth-env.cjs');
const root = path.join(__dirname, '..');
const file = path.join(root, 'apps/notifications/.env');
if (!existsSync(file)) {
  const mongoPassword = randomBytes(24).toString('hex');
  const rabbitPassword = randomBytes(24).toString('hex');
  writeFileSync(file, [
    'PORT=3004', `MONGO_URL=mongodb://readme:${mongoPassword}@127.0.0.1:27019/readme-notifications?authSource=admin`,
    'MONGO_USER=readme', `MONGO_PASSWORD=${mongoPassword}`, 'MONGO_PORT=27019',
    'RABBITMQ_USER=readme', `RABBITMQ_PASSWORD=${rabbitPassword}`, 'RABBITMQ_PORT=5672', 'RABBITMQ_MANAGEMENT_PORT=15672',
    'SMTP_HOST=127.0.0.1', 'SMTP_PORT=1025', 'SMTP_SECURE=false', 'MAIL_FROM=no-reply@readme.local', '',
  ].join('\n'), { flag: 'wx', mode: 0o600 });
}
const contents = readFileSync(file, 'utf8');
const user = /^RABBITMQ_USER=(.+)$/mu.exec(contents)?.[1]?.trim();
const password = /^RABBITMQ_PASSWORD=(.+)$/mu.exec(contents)?.[1]?.trim();
if (!user || !password) throw new Error('Set RABBITMQ_USER and RABBITMQ_PASSWORD in notifications .env');
const shared = path.join(root, '.env');
if (!/^RABBITMQ_URL=/mu.test(readFileSync(shared, 'utf8'))) appendFileSync(shared, `RABBITMQ_URL=amqp://${encodeURIComponent(user)}:${encodeURIComponent(password)}@127.0.0.1:5672\n`);
if (!/^PUBLIC_API_URL=/mu.test(readFileSync(shared, 'utf8'))) appendFileSync(shared, 'PUBLIC_API_URL=http://localhost:3003/api\n');
console.log('Prepared local notification settings; existing values preserved, secrets not printed.');
