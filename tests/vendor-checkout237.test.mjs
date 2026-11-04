import test from 'node:test';import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
const run=promisify(execFile);
test('fresh Windows-style Git checkout preserves every pinned PDF and SMTP byte',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-vendor-checkout-'));t.after(async()=>{assert.equal(path.dirname(root),path.resolve(os.tmpdir()));assert.ok(path.basename(root).startsWith('shipsimple-vendor-checkout-'));await rm(root,{recursive:true,force:true});});
 const source=path.join(root,'source'),checkout=path.join(root,'checkout');await mkdir(source);await mkdir(checkout);await writeFile(path.join(source,'.gitattributes'),await readFile('.gitattributes'));const smtp=JSON.parse(await readFile('lib/notifications-vendor/SOURCE.json','utf8'));
 const names=['lib/mailbox-forms-vendor/pdf-lib.cjs',...Object.keys(smtp.files).map(file=>'lib/notifications-vendor/nodemailer/'+file)];
 // Resolve the pinned PDF bundle from its actual directory instead of assuming its name.
 const {readdir}=await import('node:fs/promises');const pdf=(await readdir('lib/mailbox-forms-vendor')).find(name=>name.endsWith('.cjs'));assert.ok(pdf);names[0]='lib/mailbox-forms-vendor/'+pdf;
 for(const name of names){const target=path.join(source,name);await mkdir(path.dirname(target),{recursive:true});await writeFile(target,await readFile(name));}
 const git=(...args)=>run('git',['-c','core.autocrlf=true',...args],{cwd:source,windowsHide:true,maxBuffer:1024*1024});await git('init','--quiet');await git('add','.');await git('checkout-index','--all','--prefix='+checkout.replaceAll('\\','/')+'/');
 for(const name of names)assert.deepEqual(await readFile(path.join(checkout,name)),await readFile(name),name);assert.ok(names.length>100);
});
