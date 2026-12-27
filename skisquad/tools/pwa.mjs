// Zamienia dist/ w stronę instalowaną na ekranie głównym: ikona, pełny ekran, start bez zasięgu.
// Użycie: node tools/pwa.mjs dist [/sciezka-bazowa]
import { createHash } from 'node:crypto';
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const [dir, b = ''] = process.argv.slice(2), base = b.replace(/\/$/, '');
const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.relative(dir, path.join(f.parentPath, f.name)));
copyFileSync('assets/icon/icon.png', path.join(dir, 'icon.png'));
writeFileSync(path.join(dir, 'manifest.webmanifest'), JSON.stringify({ name: 'SkiSquad', short_name: 'SkiSquad', lang: 'pl', start_url: `${base}/`, scope: `${base}/`, display: 'standalone', orientation: 'portrait', background_color: '#164E75', theme_color: '#164E75', icons: [{ src: `${base}/icon.png`, sizes: '1024x1024', type: 'image/png' }] }));
let html = readFileSync(path.join(dir, 'index.html'), 'utf8').replace('lang="en"', 'lang="pl"').replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />')
  .replace('</head>', `<meta name="robots" content="noindex" /><meta name="theme-color" content="#164E75" /><meta name="mobile-web-app-capable" content="yes" /><meta name="apple-mobile-web-app-capable" content="yes" /><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" /><meta name="apple-mobile-web-app-title" content="SkiSquad" /><link rel="apple-touch-icon" href="${base}/icon.png" /><link rel="manifest" href="${base}/manifest.webmanifest" /><style>body{background:#164E75;overscroll-behavior:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}/* iOS w trybie pełnoekranowym zaniża 100% wysokości o pasek stanu */@media (display-mode:standalone){html{min-height:calc(100% + env(safe-area-inset-top))}html,body,#root{height:100vh!important}}input,textarea{-webkit-user-select:text;user-select:text}</style></head>`)
  .replace('</body>', `<script>if('serviceWorker'in navigator)addEventListener('load',()=>navigator.serviceWorker.register('${base}/sw.js').catch(()=>{}));navigator.storage&&navigator.storage.persist&&navigator.storage.persist().catch(()=>{})</script></body>`);
writeFileSync(path.join(dir, 'index.html'), html); writeFileSync(path.join(dir, '404.html'), html); writeFileSync(path.join(dir, '.nojekyll'), '');
const list = ['', 'icon.png', 'manifest.webmanifest', ...files.filter((f) => /\.(js|ttf|png|jpg)$/.test(f) && f !== 'sw.js')].map((f) => `${base}/${f.split(path.sep).map(encodeURIComponent).join('/')}`);
const v = createHash('sha256').update(html + list.join()).digest('hex').slice(0, 12);
writeFileSync(path.join(dir, 'sw.js'), `const C='skisquad-${v}',B='${base}/',L=${JSON.stringify(list)};
addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(L)).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('skisquad-')&&x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==location.origin||!u.pathname.startsWith(B)||/\\.(apk|zip)$/.test(u.pathname))return;
// ekran: najpierw sieć (nowa wersja), bez zasięgu – kopia z telefonu; pliki mają skrót w nazwie, więc najpierw kopia
if(r.mode==='navigate')e.respondWith(fetch(B,{cache:'no-store'}).then(x=>{if(!x.ok)throw 0;return x}).catch(()=>caches.match(B)));
else e.respondWith(caches.match(r,{ignoreSearch:true}).then(x=>x||fetch(r)))});
`);
console.log(`PWA ${v}, plików: ${list.length}, baza: ${base || '/'}`);
