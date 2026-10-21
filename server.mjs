import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root = path.resolve(fileURLToPath(new URL('./dist/', import.meta.url)));
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
const server = http.createServer(async (req,res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const requested = decodeURIComponent(url.pathname) === '/' ? 'index.html' : decodeURIComponent(url.pathname).slice(1);
    const target = path.resolve(root, requested);
    if (!target.startsWith(root + path.sep) || !types[path.extname(target)] || !['GET','HEAD'].includes(req.method)) {
      res.writeHead(404); return res.end('Not found');
    }
    const data = await readFile(target);
    res.writeHead(200, {'Content-Type': types[path.extname(target)], 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {res.writeHead(404); res.end('Not found');}
});
server.listen(4173, '127.0.0.1', () => console.log('Local: http://127.0.0.1:4173'));
