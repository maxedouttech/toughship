import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {deflateSync} from 'node:zlib';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createMemoryStore,createStore} from '../lib/store.mjs';
import {createBackupService,applyPendingRestore} from '../lib/backups.mjs';
import {createReceiptBrandingApi,normalizeReceiptLogo,validateReceiptBrandingSnapshot,receiptLogoFromStore,receiptLogoHtml,receiptLogoCrc32} from '../lib/receipt-branding.mjs';
import {renderRegisterReceiptHtml,buildCustomerReceipt,renderReceiptHtml} from '../lib/receipts.mjs';
import {staffPermission} from '../lib/staff-permissions.mjs';
import {createApi} from '../lib/api.mjs';
import {createSecurity} from '../lib/security.mjs';
import {easyPostApiFixture,settings as setupSettings} from './easypost-fixture.mjs';

const SIGNATURE=Buffer.from([137,80,78,71,13,10,26,10]);
function chunk(type,data){const bytes=Buffer.alloc(data.length+12);bytes.writeUInt32BE(data.length);bytes.write(type,4);data.copy(bytes,8);bytes.writeUInt32BE(receiptLogoCrc32(bytes.subarray(4,-4)),bytes.length-4);return bytes;}
function logo({width=8,height=4,colour=0,metadata=false,raw,extra=Buffer.alloc(0)}={}){
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
  const rows=Buffer.alloc(height*(width*4+1));for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=y*(width*4+1)+x*4+1;rows[i]=rows[i+1]=rows[i+2]=colour;rows[i+3]=255;}
  const bytes=Buffer.concat([SIGNATURE,chunk('IHDR',header),...(metadata?[chunk('gAMA',Buffer.from([0,0,177,143]))]:[]),chunk('IDAT',deflateSync(raw||rows)),chunk('IEND',Buffer.alloc(0)),extra]);
  return {dataUrl:'data:image/png;base64,'+bytes.toString('base64'),width,height};
}
function direct(){
  const store=createMemoryStore({settings:{businessName:'SYNTHETIC logo business'},carriers:{ups:{clientSecret:'SYNTHETIC secret'}}}),session={id:randomUUID(),managerUnlocked:true};let deviceCurrent=true;
  const security={requireManager(value){if(!value.managerUnlocked)throw Object.assign(Error('Owner access ended'),{name:'SecurityError',status:401,code:'MANAGER_REQUIRED'});},assertMutation(req){if(req.badCsrf)throw Object.assign(Error('CSRF refused'),{name:'SecurityError',status:403});},rateLimit(){}};
  session.counterPermissionCheckNow=()=>{if(!deviceCurrent)throw Object.assign(Error('Device revoked'),{code:'STATION_REVOKED'});return {kind:'owner',authenticated:true};};
  const api=createReceiptBrandingApi({store,security});
  const call=async(payload,method=payload===undefined?'GET':'POST',req={})=>{let body,status;await api.handle({method,...req},{writeHead(n){status=n;},end(value){body=JSON.parse(value);}},new URL('/api/receipt-branding','http://127.0.0.1'),session,payload);return {status,body};};
  return {store,session,api,call,revoke(){deviceCurrent=false;}};
}

function setupFixture(t,initial){
  const memory=createMemoryStore(initial),commits=[];
  const store={...memory,async update(...args){const value=await memory.update(...args);commits.push(value);return value;}};
  const security=createSecurity({store});
  const session=security.getSession({headers:{}},{setHeader(){}});
  const api=createApi({store,security,requireStaffIdentity:true,fetchImpl:async()=>{throw Error('Outside network disabled for setup tests');}});
  t.after(()=>api.close());
  const base='http://127.0.0.1:42935';
  async function request(path,payload){
    const method=payload===undefined?'GET':'POST';
    const req=Readable.from(method==='GET'?[]:[Buffer.from(JSON.stringify(payload))]);
    req.method=method;
    req.headers={host:new URL(base).host,origin:base,'content-type':'application/json','x-csrf-token':session.csrfToken};
    let status,body;
    await api(req,{setHeader(){},writeHead(value){status=value;},end(value){body=JSON.parse(value);}},new URL(path,base),{session});
    return {status,body};
  }
  return {store,commits,request};
}

test('first store setup validates the optional logo before committing the PIN and details together',async t=>{
  const f=setupFixture(t),original=f.store.read(),image=logo({metadata:true});
  const setup={settings:setupSettings,pin:'824691'};
  const invalid=await f.request('/api/setup',{...setup,logo:{...image,width:401}});
  assert.equal(invalid.status,400);
  assert.equal(invalid.body.code,'RECEIPT_LOGO_INVALID');
  assert.deepEqual(f.store.read(),original);
  assert.equal(f.commits.length,0);

  const saved=await f.request('/api/setup',{...setup,logo:image});
  const expectedLogo=normalizeReceiptLogo(image);
  assert.equal(saved.status,200);
  assert.equal(saved.body.manager.configured,true);
  assert.equal(saved.body.manager.unlocked,true);
  assert.deepEqual(saved.body.storeBranding.logo,expectedLogo);
  assert.ok(f.commits[0].managerPinHash);
  assert.equal(f.commits[0].settings.configured,true);
  assert.deepEqual(f.commits[0].receiptBranding,{revision:1,logo:expectedLogo});
  assert.deepEqual((await f.request('/api/session')).body.storeBranding.logo,expectedLogo);

  const after=f.store.read();
  const replay=await f.request('/api/setup',{...setup,logo:logo({colour:255})});
  assert.equal(replay.status,409);
  assert.equal(replay.body.code,'already_configured');
  assert.deepEqual(f.store.read(),after);
});

test('first store setup keeps existing receipt branding when a new logo is omitted',async t=>{
  const existing={revision:3,logo:normalizeReceiptLogo(logo())};
  const f=setupFixture(t,{receiptBranding:existing}),original=f.store.read();
  const setup={settings:setupSettings,pin:'824691'};
  const conflict=await f.request('/api/setup',{...setup,logo:logo({colour:255})});
  assert.equal(conflict.status,409);
  assert.equal(conflict.body.code,'RECEIPT_LOGO_CHANGED');
  assert.deepEqual(f.store.read(),original);
  assert.equal(f.commits.length,0);

  const saved=await f.request('/api/setup',setup);
  assert.equal(saved.status,200);
  assert.deepEqual(saved.body.storeBranding.logo,existing.logo);
  assert.deepEqual(f.store.read().receiptBranding,existing);
});

test('receipt logo validation keeps only bounded static PNG pixels and strips ancillary metadata',()=>{
  const original=logo({metadata:true}),normalized=normalizeReceiptLogo(original);assert.equal(normalized.width,8);assert.equal(normalized.height,4);assert.notEqual(normalized.dataUrl,original.dataUrl);assert.equal(Buffer.from(normalized.dataUrl.split(',')[1],'base64').includes(Buffer.from('gAMA')),false);assert.deepEqual(normalizeReceiptLogo(normalized),normalized);
  assert.deepEqual(validateReceiptBrandingSnapshot({revision:0,logo:null}),{revision:0,logo:null});assert.deepEqual(receiptLogoFromStore({receiptBranding:{revision:1,logo:normalized}}),normalized);
});

test('external, active, malformed, mismatched and over-expanded receipt images are rejected without rendering an image',()=>{
  const valid=logo(),bytes=Buffer.from(valid.dataUrl.split(',')[1],'base64');bytes[30]^=1;
  for(const value of [{...valid,dataUrl:'https://example.invalid/logo.png'},{...valid,dataUrl:'data:image/svg+xml;base64,'+Buffer.from('<svg onload="alert(1)"/>').toString('base64')},{...valid,width:9},{...valid,width:401},{...valid,height:201},{...valid,dataUrl:'data:image/png;base64,'+bytes.toString('base64')},logo({extra:Buffer.from('<script>never</script>')}),logo({raw:Buffer.alloc(100000)})]){
    assert.throws(()=>normalizeReceiptLogo(value),{code:'RECEIPT_LOGO_INVALID'});assert.equal(receiptLogoHtml(value),'');
  }
  assert.throws(()=>validateReceiptBrandingSnapshot({revision:1,logo:logo({metadata:true})}));assert.throws(()=>validateReceiptBrandingSnapshot({revision:-1,logo:null}));
});

test('receipt branding is shared independently from store settings; concurrent stale changes cannot overwrite a newer logo',async()=>{
  const f=direct(),before=f.store.read();assert.deepEqual((await f.call()).body,{revision:0,logo:null});const saved=await f.call({expectedRevision:0,logo:logo()});assert.equal(saved.body.revision,1);assert.equal(saved.body.logo.width,8);assert.deepEqual(f.store.read().settings,before.settings);assert.deepEqual(f.store.read().carriers,before.carriers);
  const attempts=await Promise.allSettled([f.call({expectedRevision:1,logo:logo({colour:255})}),f.call({expectedRevision:1,logo:null})]);assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1);assert.equal(attempts.find(result=>result.status==='rejected').reason.code,'RECEIPT_LOGO_CHANGED');assert.equal((await f.call()).body.revision,2);
  await f.call({expectedRevision:2,logo:null});assert.deepEqual((await f.call()).body,{revision:3,logo:null});
});

test('receipt logo saves require mutation and current owner authority before entering a queued store mutation',async()=>{
  const f=direct();f.session.managerUnlocked=false;assert.deepEqual((await f.call()).body,{revision:0,logo:null});await assert.rejects(f.call({expectedRevision:0,logo:logo()}),{code:'MANAGER_REQUIRED'});f.session.managerUnlocked=true;
  await assert.rejects(f.call({expectedRevision:0,logo:logo()},'POST',{badCsrf:true}),/CSRF refused/);assert.equal(f.store.read().receiptBranding,undefined);
  let release,entered;const gate=new Promise(resolve=>release=resolve),started=new Promise(resolve=>entered=resolve),block=f.store.update(async()=>{entered();await gate;});await started;const saving=f.call({expectedRevision:0,logo:logo()});f.revoke();release();await block;await assert.rejects(saving,{code:'STATION_REVOKED'});assert.equal(f.store.read().receiptBranding,undefined);
  assert.equal(staffPermission('GET',new URL('http://127.0.0.1/api/receipt-branding')),'counter');assert.equal(staffPermission('POST',new URL('http://127.0.0.1/api/receipt-branding')),'owner');
});

test('register and shipment logo rendering preserves financial records and never embeds remote image references',()=>{
  const image=normalizeReceiptLogo(logo()),sale={id:randomUUID(),status:'paid',payment:{status:'paid'},createdAt:Date.UTC(2099,0,2),receiptNumber:'SYNTHETIC-1',business:{name:'Sample business',address:{},receiptFooter:'Thank you'},lines:[{name:'Packing',quantity:1,subtotalCents:500}],subtotalCents:500,taxCents:0,totalCents:500,tenders:[{method:'cash',amountCents:1000}],changeCents:500},original=JSON.stringify(sale);
  for(const paper of ['letter','4x6']){const html=renderRegisterReceiptHtml(sale,{paper,logo:image});assert.ok(html.includes('<img src="data:image/png;base64,'));assert.ok(html.includes('alt="Store logo"'));assert.ok(html.includes('max-height:100px'));assert.ok(html.includes('$5.00'));assert.equal(JSON.stringify(sale),original);assert.equal(renderRegisterReceiptHtml(sale,{paper}).includes('<img '),false);}
  const job={id:randomUUID(),createdAt:Date.UTC(2099,0,2),status:'purchased',carrier:'ups',serviceName:'Ground',trackingNumber:'SYNTHETIC-1',customerTotalCents:1200,payment:{confirmed:true}},saved=JSON.stringify(job),receipt=buildCustomerReceipt(job,{businessName:'Sample business'},{logo:image});assert.deepEqual(receipt.receiptLogo,image);assert.ok(renderReceiptHtml(receipt).includes(image.dataUrl));assert.equal(JSON.stringify(job),saved);assert.equal(renderReceiptHtml({...receipt,receiptLogo:{...image,dataUrl:'https://example.invalid/logo'}}).includes('<img '),false);
});

test('real local API returns current logos on receipt views while its original paid ledger sale remains unchanged',async t=>{
  const f=await easyPostApiFixture(t,{useRealRegister:true}),image=logo();assert.equal((await f.request('/api/receipt-branding',{expectedRevision:0,logo:image})).status,200);
  const taxRules=Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]));assert.equal((await f.request('/api/register/settings',{requestId:randomUUID(),expectedRevision:0,taxRules})).status,200);
  const cart=(await f.request('/api/register/carts',{requestId:randomUUID()})).body,priced=(await f.request('/api/register/carts/'+cart.id+'/service',{requestId:randomUUID(),expectedRevision:cart.revision,name:'SYNTHETIC logo service',amountCents:500})).body;
  const paid=(await f.request('/api/register/carts/'+cart.id+'/pay',{requestId:randomUUID(),expectedRevision:priced.revision,tenderType:'cash',tenderedCents:1000})).body;assert.equal(paid.receiptLogo,undefined);
  const receipt=await f.request('/api/register/sales/'+paid.id+'/receipt');assert.deepEqual(receipt.body.receiptLogo,normalizeReceiptLogo(image));assert.equal(receipt.body.totalCents,500);assert.equal(receipt.body.changeCents,500);
  const html=await fetch(f.base+'/api/register/sales/'+paid.id+'/receipt?format=html');assert.equal(html.status,200);assert.ok(html.headers.get('content-security-policy').includes('img-src data:'));assert.ok((await html.text()).includes(normalizeReceiptLogo(image).dataUrl));
  assert.equal((await f.request('/api/receipt-branding',{expectedRevision:1,logo:null})).status,200);const without=(await f.request('/api/register/sales/'+paid.id+'/receipt')).body;assert.equal(without.receiptLogo,undefined);assert.deepEqual(without,paid);assert.equal(f.buyCount(),0);assert.equal(f.prints(),0);
  const bad=await f.request('/api/receipt-branding',{expectedRevision:2,logo:{...image,dataUrl:'https://example.invalid/logo'}});assert.equal(bad.status,400);assert.equal(bad.body.code,'RECEIPT_LOGO_INVALID');
});

test('encrypted backup and recovery preserve the logo without copying it into receipt ledgers; invalid backup branding fails validation',async t=>{
  const root=path.resolve(await mkdtemp(path.join(tmpdir(),'shipsimple-receipt-logo-'))),prefix=path.resolve(tmpdir())+path.sep+'shipsimple-receipt-logo-';t.after(async()=>{if(!root.startsWith(prefix))throw Error('Fixture cleanup escaped its temporary root');await rm(root,{recursive:true,force:true});});
  const cipher={id:'synthetic-receipt-logo-only',encrypt:async text=>Buffer.from(text).toString('base64'),decrypt:async text=>Buffer.from(text,'base64').toString()},directory=path.join(root,'Store'),store=await createStore({directory,cipher,restrictPermissions:false}),image=normalizeReceiptLogo(logo());await store.update(data=>{data.receiptBranding={revision:1,logo:image};});
  const backups=await createBackupService({store,cipher,restrictPermissions:false});await backups.setup({folder:path.join(root,'Backups'),passphrase:'Synthetic logo recovery only',automatic:false});const metadata=await backups.create(),backup=(await backups.download(metadata.id)).bytes.toString('utf8');assert.equal(backup.includes(image.dataUrl),false);
  const target=path.join(root,'Replacement'),replacement=await createStore({directory:target,cipher,restrictPermissions:false}),recovery=await createBackupService({store:replacement,cipher,restrictPermissions:false}),input={backup,passphrase:'Synthetic logo recovery only'},inspection=await recovery.inspect(input);await recovery.stageRestore({...input,confirmed:true,inspectionDigest:inspection.inspectionDigest});await applyPendingRestore({directory:target,cipher,restrictPermissions:false});assert.deepEqual(receiptLogoFromStore((await createStore({directory:target,cipher,restrictPermissions:false})).read()),image);
  await store.update(data=>{data.receiptBranding={revision:2,logo:{...image,dataUrl:'data:image/svg+xml;base64,PHN2Zz4='}};});await assert.rejects(backups.create(),{code:'BACKUP_INVALID_DATA'});
});
