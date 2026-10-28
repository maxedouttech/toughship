// Isolated UI fixture: synthetic saved summaries only, no stores, carriers or devices.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {buildStoreReadiness} from '../lib/readiness.mjs';
const stamp=Date.now(),taxRules=Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true,percent:'0',rateMillionths:0}]));
const result=buildStoreReadiness({now:stamp,local:{available:true,protected:true},settings:{configured:true},register:{settings:{configured:true,taxRules},sales:{},refunds:{},fulfillments:{},tillShifts:{},tillClosures:{}},staff:{enabled:false},easypost:{configured:true,environment:'production',carrierAccounts:{ups:'ca_isolatedfixture'},resaleConfirmed:true},shipping:{verified:true,dpi:203,widthInches:4,heightInches:6},backups:{available:true,configured:true,automatic:true,lastSuccessAt:stamp-1000},shipments:[]});
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Isolated readiness check</title><style>body{font-family:Arial,sans-serif;background:#edf3f3;margin:24px}button{font:inherit;padding:14px}</style><button id="open">Open owner check</button><script type="module">
import {initReadiness} from '/readiness-ui.mjs';
const state={manager:{unlocked:true,expiresAt:Date.now()+300000}},calls=[],actions=[];
let delay=0,result=${JSON.stringify(result)};
const tools=initReadiness({getContext:()=>({state}),api:async(path,payload,method)=>{calls.push({path,method,payload});await new Promise(resolve=>setTimeout(resolve,delay));return structuredClone(result);},actions:Object.fromEntries(['setup','register','staff','printer','backups','history'].map(id=>[id,()=>actions.push(id)]))});
window.fixture={state,calls,actions,tools,setDelay:value=>delay=value,setResult:value=>result=value,unlock:()=>{state.manager.unlocked=true;state.manager.expiresAt=Date.now()+300000;}};document.getElementById('open').addEventListener('click',()=>tools.open());
</script></html>`;
const files={'/readiness-ui.mjs':new URL('../dist/readiness-ui.mjs',import.meta.url),'/readiness-ui.css':new URL('../dist/readiness-ui.css',import.meta.url)};
const server=http.createServer(async(req,res)=>{try{if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);return;}if(files[req.url]){res.writeHead(200,{'Content-Type':req.url.endsWith('.css')?'text/css':'text/javascript'});res.end(await readFile(files[req.url]));return;}res.writeHead(404);res.end();}catch{res.writeHead(500);res.end();}});
server.listen(4291,'127.0.0.1',()=>console.log('ISOLATED READINESS QA4291: synthetic summaries only; no storage, providers or devices.'));
