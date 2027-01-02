import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
/** Statyczny serwer eksportu web; nieznane ścieżki → index.html (router po stronie klienta). */
export const serve = (dir, port = 0) => new Promise((ok) => { const s = http.createServer((q, r) => { let f = path.join(dir, path.normalize(decodeURIComponent(q.url.split('?')[0]))); if (!f.startsWith(dir) || !existsSync(f) || statSync(f).isDirectory()) f = path.join(dir, 'index.html'); r.setHeader('content-type', MIME[path.extname(f)] ?? 'application/octet-stream'); createReadStream(f).pipe(r); }).listen(port, '127.0.0.1', () => ok(s)); });
