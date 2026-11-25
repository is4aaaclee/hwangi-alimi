// 내 컴퓨터에서 Vercel처럼 실행해 보기:  node dev-server.mjs  → http://localhost:3000
// - 정적 파일(index.html, app.js, style.css, data/...)을 보여 주고
// - /api/이름 요청은 api/이름.js 서버 함수로 보낸다 (Vercel과 같은 req/res 모양)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname.startsWith('/api/')) {
    const name = url.pathname.slice(5).replace(/[^a-z0-9_-]/gi, '');
    const file = path.join(ROOT, 'api', `${name}.js`);
    if (!name || name.startsWith('_') || !fs.existsSync(file)) { res.writeHead(404); return res.end('Not found'); }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    req.body = raw && (req.headers['content-type'] || '').includes('application/json') ? JSON.parse(raw) : raw;
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (obj) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(obj)); return res; };
    const { default: handler } = await import(pathToFileURL(file).href);
    try { await handler(req, res); } catch (e) { console.error(e); res.statusCode = 500; res.end('Server error'); }
    return;
  }

  let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  if (p === '' || p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || p.startsWith('api') || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`환기 알리미 로컬 실행: http://localhost:${PORT}`));
