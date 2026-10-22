import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../browser-helper/',import.meta.url));
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname).replace(/^\//,''),file=path.resolve(root,name);if(!file.startsWith(root)||!['.mjs','.html'].includes(path.extname(file)))throw Error();res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8'});res.end(await readFile(file));}catch{res.writeHead(404);res.end('Fixture not found');}});
server.listen(4192,'127.0.0.1',()=>console.log('Offline quote form fixture http://127.0.0.1:4192 — no carrier network, purchases or customer records'));
