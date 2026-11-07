import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {mkdir,mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
import {createStore} from '../lib/store.mjs';
import {createBackupService} from '../lib/backups.mjs';
import {offsiteDestination,publicBackupAddress,verifyOffsiteCopy} from '../lib/offsite-backup.mjs';
import {testCipher} from './cluster-update-r04-fixture.mjs';

const destination={folder:'https://backups.example.com/ShipSimple',username:'test-owner',password:'SYNTHETIC offsite credential'};
const filename='ShipSimple-2026-11-07T21-00-00-000Z-fc595c94-b91a-4b92-99e5-d3935e04b5b4.shipbackup';
const sample=Buffer.from('SYNTHETIC encrypted bytes');
function response(statusCode,bytes=Buffer.alloc(0),headers={}){
  return Object.assign(Readable.from([bytes]),{statusCode,headers});
}

test('offsite transport restricts authority and DNS answers to public HTTPS destinations',()=>{
  for(const folder of ['http://public.example.com/','https://root:pass@public.example.com/','https://127.0.0.1/','https://[::1]/','https://backup.local/','https://public.example.com/?secret=unsafe','https://public.example.com:4173/'])assert.throws(()=>offsiteDestination({...destination,folder}),{code:'OFFSITE_SETTINGS_INVALID'});
  for(const ip of ['0.0.0.0','10.0.0.1','100.100.100.100','127.0.0.1','169.254.169.254','192.168.0.1','::1','fe80::1','fd00::1','::ffff:127.0.0.1','64:ff9b::a00:1','2001:db8::a','2002:7f00:1::'])assert.equal(publicBackupAddress(ip),false,ip);
  assert.equal(publicBackupAddress('8.8.8.8'),true);
  assert.equal(publicBackupAddress('2606:4700:4700::1111'),true);
});

test('an interrupted PUT reopens the same filename and only exact downloaded bytes count as verified',async()=>{
  let stored=null,loseReply=true;
  const calls=[];
  const transport=async(url,{method,headers,body})=>{
    assert.equal(url.href,`https://backups.example.com/ShipSimple/${filename}`);
    assert.match(headers.Authorization,/^Basic /);
    calls.push(method);
    if(method==='GET')return stored?response(200,stored):response(404);
    assert.equal(headers['If-None-Match'],'*');
    stored=Buffer.from(body);
    if(loseReply){loseReply=false;throw Error('Synthetic lost upload reply');}
    return response(201);
  };
  const input={destination,filename,bytes:sample,transport};
  await assert.rejects(verifyOffsiteCopy(input),{code:'OFFSITE_UNAVAILABLE'});
  assert.equal((await verifyOffsiteCopy(input)).filename,filename);
  assert.deepEqual(calls,['GET','PUT','GET']);
  stored=Buffer.alloc(sample.length,5);
  await assert.rejects(verifyOffsiteCopy(input),{code:'OFFSITE_COPY_MISMATCH'});
  assert.equal(calls.at(-1),'GET');
  assert.equal(calls.filter(x=>x==='PUT').length,1);
  await assert.rejects(verifyOffsiteCopy({...input,transport:async()=>response(302,undefined,{location:'https://different.example.com/'})}),{code:'OFFSITE_UNAVAILABLE'});
});

test('a saved offsite copy checks the exact encrypted file and keeps settings private and owner-bound',async t=>{
  const root=await mkdtemp(path.join(tmpdir(),'shipsimple-offsite-fixture-'));
  t.after(async()=>{assert.equal(path.dirname(path.resolve(root)),path.resolve(tmpdir()));assert.match(path.basename(root),/^shipsimple-offsite-fixture-/);await rm(root,{recursive:true,force:true});});
  const directory=path.join(root,'Store'),folder=path.join(root,'Backups'),cipher=testCipher();
  await mkdir(directory);
  const store=await createStore({directory,cipher,restrictPermissions:false});
  await store.update(state=>{state.settings.businessName='SYNTHETIC offsite owner';});
  const objects=new Map();
  let firstReadRelease,firstRead=new Promise(resolve=>{firstReadRelease=resolve;}),arm=false,owner=true,networkWrites=0;
  const transport=async(url,{method,body})=>{
    if(method==='GET'){
      if(arm)await firstRead;
      const existing=objects.get(url.pathname);
      return existing?response(200,existing):response(404);
    }
    networkWrites++;
    objects.set(url.pathname,Buffer.from(body));
    return response(201);
  };
  const options={store,cipher,restrictPermissions:false,offsiteTransport:transport};
  const service=await createBackupService(options);
  const access={authorizeNow(){if(!owner)throw Error('SYNTHETIC owner locked');}};
  const passphrase='SYNTHETIC separate backup password';
  await service.setup({folder,passphrase,automatic:false});
  await service.configureOffsite(destination,access);
  assert.equal(networkWrites,0);
  assert.doesNotMatch(JSON.stringify(service.offsiteStatus()),/credential|password/);
  const original=await service.create();
  assert.equal(networkWrites,0);
  assert.equal((await service.copyOffsite({},access)).running,true);
  async function completed(){
    for(let attempt=0;attempt<200;attempt++){
      const status=service.offsiteStatus();
      if(!status.running)return status;
      await delay(10);
    }
    assert.fail('Offsite check did not finish');
  }
  const checked=await completed(),saved=await readFile(path.join(folder,original.filename));
  assert.equal(checked.current,true);
  assert.equal(checked.checked.id,original.id);
  assert.deepEqual([...objects.values()],[saved]);
  assert.equal(saved.includes(passphrase),false);
  assert.equal(saved.includes(destination.password),false);
  const restart=await createBackupService(options);
  assert.deepEqual(restart.offsiteStatus().checked,checked.checked);
  const remoteName=[...objects.keys()][0],mismatch=Buffer.alloc(saved.length,5);
  objects.set(remoteName,mismatch);
  assert.equal((await service.copyOffsite({},access)).current,false);
  const failed=await completed();
  assert.equal(failed.current,false);
  assert.equal(failed.checked,null);
  assert.match(failed.error,/differs from the saved backup/);
  assert.deepEqual(objects.get(remoteName),mismatch);
  const afterFailure=await createBackupService(options);
  assert.equal(afterFailure.offsiteStatus().current,false);
  assert.equal(afterFailure.offsiteStatus().checked,null);
  const next=await service.create();
  assert.notEqual(next.id,original.id);
  assert.equal(service.offsiteStatus().current,false);
  arm=true;
  assert.equal((await service.copyOffsite({},access)).running,true);
  owner=false;
  firstReadRelease();
  assert.equal((await completed()).current,false);
  assert.equal(networkWrites,1);
  owner=true;
  await service.configureOffsite({disconnect:true},access);
  assert.equal(service.offsiteStatus().folder,'');
  assert.equal(objects.size,1);
});
