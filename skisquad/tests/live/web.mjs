// Wersja internetowa z prawdziwym kontem: rejestracja, GPS przeglądarki, przeładowanie w trakcie jazdy, import GPX, start bez sieci.
// Użycie: npm run test:web (buduje dist-live i stawia lokalny serwer Supabase)
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http'; import path from 'node:path';
import { createServer } from 'vite';
import { up } from './stack.mjs';
const vite = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true } }), gpx = (await vite.ssrLoadModule('/tests/live/day.ts')).gpx(); await vite.close();
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = path.resolve(import.meta.dirname, '../../dist-live'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json' };
const s = await up(), BASE = '/skisquad';
// jak GitHub Pages: strona w podkatalogu, nieznany adres → 404.html
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); let f = path.join(dir, u.startsWith(BASE + '/') ? u.slice(BASE.length) : '/404.html'); if (u.endsWith('/')) f = path.join(f, 'index.html'); if (!existsSync(f) || statSync(f).isDirectory()) { r.statusCode = 404; f = path.join(dir, '404.html'); } r.setHeader('content-type', MIME[path.extname(f)] ?? 'application/octet-stream'); r.end(readFileSync(f)); });
await new Promise((ok) => srv.listen(54930, '127.0.0.1', ok));
const url = `http://127.0.0.1:54930${BASE}/`, br = await chromium.launch({ args: ['--disable-web-security'] }); let bad = 0;
const c = await br.newContext({ viewport: { width: 393, height: 852 }, locale: 'pl-PL', timezoneId: 'Europe/Warsaw', permissions: ['geolocation'], geolocation: { latitude: 49.39, longitude: 20.1, accuracy: 5 } }), p = await c.newPage(), errs = [];
p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
const go = (x) => p.evaluate((y) => { history.pushState({}, '', y); dispatchEvent(new PopStateEvent('popstate')); }, BASE + x), btn = (n) => p.getByRole('button', { name: n, exact: true }).last(), see = (x) => p.getByText(x).last().waitFor();
const step = async (n, f) => { try { await f(); console.log('✓', n); } catch (e) { bad++; console.log('✗', n, '\n', String(e.message).slice(0, 700)); if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/blad${bad}.png` }); } };
const shot = (n) => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}/${n}.png` });
const move = async (n) => { for (let i = 0; i < n; i++) { lat += 0.00007; await c.setGeolocation({ latitude: lat, longitude: 20.1, accuracy: 5 }); await p.waitForTimeout(400); } }; let lat = 49.39;
await step('rejestracja na prawdziwym serwerze logowania', async () => {
  await p.goto(url); await p.getByText('Nie masz konta? Zarejestruj się').click(); await p.getByLabel(/Imię|Nazwa/).first().fill('Zosia'); await p.getByLabel('E-mail').fill('zosia@skisquad.test'); await p.getByLabel('Hasło (min. 8 znaków)').fill('zimowe-haslo-1'); await p.getByRole('checkbox').first().click(); await btn('Załóż konto').click();
  await p.getByLabel(/Kod/).first().fill(await s.code('zosia@skisquad.test')); await btn('Potwierdź').click(); await btn('Rozpocznij jazdę').waitFor();
});
await step('jazda z GPS przeglądarki, tryb kieszonkowy', async () => {
  await go('/jazda'); await see(/Schowaj do kieszeni/); await shot('jazda'); await btn('Rozpocznij jazdę').click(); await btn('Pauza').waitFor(); await move(12); await shot('w-jezdzie'); await p.getByText(/^±\d+ m$/).waitFor(); assert.equal(await p.getByText('Symulator GPS').count(), 0);
  await btn('Schowaj do kieszeni').click(); await see(/nie naciskaj bocznego/); await shot('kieszen'); await p.mouse.click(196, 300); await p.waitForTimeout(300); const b = await btn('Odblokuj').boundingBox(); await p.mouse.move(b.x + 60, b.y + 30); await p.mouse.down(); await p.waitForTimeout(500); await p.mouse.up(); await p.waitForTimeout(400); assert.ok(await btn('Odblokuj').isVisible(), 'krótkie dotknięcie nie odblokowuje');
  await p.mouse.down(); await p.waitForTimeout(1800); await p.mouse.up(); await btn('Pauza').waitFor();
});
await step('przeładowanie strony w trakcie jazdy: dane zostają, można wznowić', async () => { await move(14); await p.goto(url); await see('Znaleziono niedokończoną jazdę'); await shot('wznowienie'); await btn('Wznów nagrywanie').click(); await go('/jazda'); await btn('Pauza').waitFor(); });
await step('import GPX → historia i serwer', async () => {
  await go('/historia'); await btn('Wczytaj plik GPX').waitFor(); const [fc] = await Promise.all([p.waitForEvent('filechooser'), btn('Wczytaj plik GPX').click()]); await fc.setFiles({ name: 'dzien.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpx) });
  await p.waitForURL(/sesja/); for (let i = 0; ; i++) { const n = (await s.db.query('select count(*)::int n from public.runs where verified')).rows[0].n; if (n === 3) break; assert.ok(i < 25, `na serwerze ${n} z 3 zjazdów`); await p.waitForTimeout(400); }
});
await step('ekran nagrywania z zablokowanym telefonem daje działające połączenie', async () => {
  await go('/ustawienia'); await btn('Nagrywanie z zablokowanym ekranem').click(); await btn('2. Utwórz połączenie').click(); await btn('3. Otwórz i ustaw Overland').waitFor(); await shot('nagrywanie'); await p.evaluate(() => { navigator.clipboard.writeText = async (x) => { window.__c = x; }; }); await btn('Kopiuj kod (Device ID)').click(); await see('Skopiowano'); const code = await p.evaluate(() => window.__c); assert.match(code, /^[0-9a-f]{64}$/);
  const r = await fetch(`${s.url}/rest/v1/rpc/tracker_ingest`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ locations: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [20.1, 49.39] }, properties: { timestamp: new Date().toISOString(), device_id: code } }] }) }); assert.deepEqual(await r.json(), { result: 'ok' }); await p.getByText('Ostatni sygnał: przed chwilą').waitFor({ timeout: 13000 }); await shot('polaczone');
});
await step('zmiana hasła w ustawieniach', async () => { await go('/ustawienia'); await btn('Zmień hasło').click(); await p.getByLabel('Nowe hasło (min. 8 znaków)').fill('calkiem-nowe-9'); await btn('Zapisz hasło').click(); await see('Hasło zmienione'); const lg = (password) => fetch(`${s.url}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: s.anon }, body: JSON.stringify({ email: 'zosia@skisquad.test', password }) }).then((r) => r.status); assert.equal(await lg('calkiem-nowe-9'), 200); assert.equal(await lg('zimowe-haslo-1'), 400); });
await step('link w głębi strony i start bez sieci', async () => { await p.goto(url + 'dolacz/ABCD2345'); await see('Znajomi zapraszają Cię do ekipy'); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await c.setOffline(true); await p.goto(url); await p.getByText('SkiSquad').first().waitFor(); await see(/przerwan|niedokończon|Wznów|Rozpocznij/i); await c.setOffline(false); });
if (errs.length) { bad++; console.log('✗ błędy JS', errs.slice(0, 5)); }
await br.close(); srv.close(); srv.closeAllConnections(); await s.down(); console.log(bad ? `NIEUDANE: ${bad}` : 'Wersja internetowa: wszystko OK'); process.exit(bad ? 1 : 0);
