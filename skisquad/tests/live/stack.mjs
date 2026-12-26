// Prawdziwy serwer logowania Supabase (GoTrue) + PostgREST + PostgreSQL + skrzynka SMTP na localhost.
import { spawn, execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import http from 'node:http'; import net from 'node:net'; import path from 'node:path';
import pg from 'pg';
const root = path.resolve(import.meta.dirname, '../..'), DB = process.env.TEST_DATABASE_URL, BIN = process.env.SUPA_BIN, SECRET = 'tylko-do-testow-lokalnych-0123456789abcdef';
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
export const jwt = (p) => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: 'supabase', iat: 1700000000, exp: 4000000000, ...p })}`; return `${h}.${createHmac('sha256', SECRET).update(h).digest('base64url')}`; };
export async function up() {
  const c = new pg.Client({ connectionString: DB }); await c.connect(); const u = new URL(DB), url = (user) => `postgres://${user}:x@${u.host}${u.pathname}`;
  await c.query(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role supabase_auth_admin login createrole noinherit; create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator; create role supabase_admin superuser; create schema auth authorization supabase_auth_admin; alter role supabase_auth_admin set search_path = auth; grant usage on schema auth, public to anon, authenticated, service_role`);
  const mail = [], smtp = net.createServer((s) => { let data = false, buf = ''; s.write('220 test\r\n'); s.on('error', () => {}); s.on('data', (d) => { if (data) { buf += d; if (buf.endsWith('\r\n.\r\n')) { mail.push(buf); buf = ''; data = false; s.write('250 ok\r\n'); } return; } for (const l of String(d).split('\r\n').filter(Boolean)) { if (/^EHLO/i.test(l)) s.write('250-test\r\n250 8BITMIME\r\n'); else if (/^DATA/i.test(l)) { data = true; s.write('354 go\r\n'); } else if (/^QUIT/i.test(l)) { s.write('221 bye\r\n'); s.end(); } else s.write('250 ok\r\n'); } }); });
  await new Promise((r) => smtp.listen(54925, '127.0.0.1', r));
  const G = 54921, P = 54922, gw = http.createServer((q, r) => {
    if (q.url.startsWith('/templates/')) { r.end(readFileSync(path.join(root, 'supabase/templates', path.basename(q.url)))); return; }
    const auth = q.url.startsWith('/auth/v1'), port = auth ? G : P; if (!auth && !q.url.startsWith('/rest/v1')) { r.statusCode = 404; r.end('{"message":"brak"}'); return; }
    const f = http.request({ port, host: '127.0.0.1', method: q.method, path: q.url.replace(/^\/(auth|rest)\/v1/, '') || '/', headers: q.headers }, (x) => { r.writeHead(x.statusCode, x.headers); x.pipe(r); }); f.on('error', () => { r.statusCode = 502; r.end(); }); q.pipe(f); });
  await new Promise((r) => gw.listen(54920, '127.0.0.1', r));
  const env = { ...process.env, GOTRUE_DB_DRIVER: 'postgres', DATABASE_URL: `${url('supabase_auth_admin')}?sslmode=disable&search_path=auth`, GOTRUE_DB_MIGRATIONS_PATH: `${BIN}/gotrue/usr/local/etc/auth/migrations`, GOTRUE_SITE_URL: 'skisquad://', API_EXTERNAL_URL: 'http://127.0.0.1:54920/auth/v1', GOTRUE_API_HOST: '127.0.0.1', PORT: String(G), GOTRUE_JWT_SECRET: SECRET, GOTRUE_JWT_EXP: '3600', GOTRUE_JWT_AUD: 'authenticated', GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated', GOTRUE_JWT_ADMIN_ROLES: 'service_role', GOTRUE_PASSWORD_MIN_LENGTH: '8', GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true', GOTRUE_MAILER_AUTOCONFIRM: 'false', GOTRUE_MAILER_OTP_LENGTH: '6', GOTRUE_SMTP_HOST: '127.0.0.1', GOTRUE_SMTP_PORT: '54925', GOTRUE_SMTP_ADMIN_EMAIL: 'test@skisquad.test', GOTRUE_SMTP_MAX_FREQUENCY: '1s', GOTRUE_MAILER_TEMPLATES_CONFIRMATION: 'http://127.0.0.1:54920/templates/confirmation.html', GOTRUE_MAILER_TEMPLATES_RECOVERY: 'http://127.0.0.1:54920/templates/recovery.html', GOTRUE_RATE_LIMIT_EMAIL_SENT: '1000', GOTRUE_LOG_LEVEL: 'warn', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' };
  const auth = `${BIN}/gotrue/usr/local/bin/auth`; execFileSync(auth, ['migrate'], { env, cwd: `${BIN}/gotrue`, stdio: 'pipe' });
  const stub = readFileSync(path.join(root, 'tests/db/stub.sql'), 'utf8').split('\n').filter((l) => !/^do \$\$|create schema auth|auth\.users|function auth\.uid/.test(l)).join('\n');
  await c.query(`create schema storage; grant usage on schema storage to anon, authenticated, service_role; ${stub}`);
  for (const f of readdirSync(path.join(root, 'supabase/migrations')).sort()) await c.query(readFileSync(path.join(root, 'supabase/migrations', f), 'utf8'));
  const kids = [spawn(auth, ['serve'], { env, cwd: `${BIN}/gotrue`, stdio: ['ignore', 'ignore', 'pipe'] }), spawn(`${BIN}/postgrest/bin/postgrest`, [], { env: { ...process.env, PGRST_DB_URI: url('authenticator'), PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: SECRET, PGRST_SERVER_PORT: String(P), PGRST_SERVER_HOST: '127.0.0.1' }, stdio: ['ignore', 'ignore', 'pipe'] })];
  let log = ''; kids.forEach((k) => k.stderr.on('data', (d) => { log += d; }));
  for (let i = 0; ; i++) { const ok = await Promise.all([fetch(`http://127.0.0.1:${G}/health`), fetch(`http://127.0.0.1:${P}/`)]).then((r) => r.every((x) => x.ok)).catch(() => false); if (ok) break; if (i > 60) throw new Error('Serwer nie wstał: ' + log.slice(-1500)); await new Promise((r) => setTimeout(r, 250)); }
  return { url: 'http://127.0.0.1:54920', anon: jwt({ role: 'anon' }), db: c, log: () => log, mail, code: async (to) => { for (let i = 0; i < 40; i++) { const k = mail.findIndex((m) => m.includes(`To: ${to}`)); if (k >= 0) { const [m] = mail.splice(k, 1); const t = m.replace(/=\r\n/g, ''); return />\s*(\d{6})\s*</.exec(t)?.[1]; } await new Promise((r) => setTimeout(r, 100)); } throw new Error('brak wiadomości do ' + to); },
    down: async () => { kids.forEach((k) => k.kill()); await c.end(); gw.close(); gw.closeAllConnections(); smtp.close(); } };
}
