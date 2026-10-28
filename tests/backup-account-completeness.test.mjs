import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createStore} from '../lib/store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createBackupService} from '../lib/backups.mjs';

const request=value=>({requestId:randomUUID(),...value});
function isolatedCipher(){const key=randomBytes(32);return {id:'isolated-account-completeness-aes',async encrypt(value){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(value),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(value){const bytes=Buffer.from(value,'base64'),d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));d.setAuthTag(bytes.subarray(-16));return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString();}};}
async function fixture(t,options={}){
  const root=await mkdtemp(path.join(tmpdir(),'shipsimple-account-completeness-'));t.after(async()=>{assert.equal(path.dirname(path.resolve(root)),path.resolve(tmpdir()));assert.ok(path.basename(root).startsWith('shipsimple-account-completeness-'));await rm(root,{recursive:true,force:true});});
  const directory=path.join(root,'Live'),cipher=isolatedCipher(),store=await createStore({directory,cipher,restrictPermissions:false}),register=await createRegisterStore({directory:path.join(directory,'register'),cipher,restrictPermissions:false,...options});await store.update(state=>{state.settings.businessName='ISOLATED MISSING CUSTOMER ACCOUNTS';});
  const backups=await createBackupService({store,cipher,restrictPermissions:false});await backups.setup({folder:path.join(root,'Backups'),passphrase:'Synthetic account completeness phrase',automatic:false});return {register,backups};
}
const binding=()=>{const invoiceId=randomUUID();return {invoiceId,invoiceFingerprint:createHash('sha256').update('ISOLATED invoice '+invoiceId).digest('hex'),taxSnapshotId:randomUUID(),items:[],expectedCatalogRevision:0,staff:'ISOLATED REVIEW'};};

test('backup rejects a missing customer-account file when the canonical journal holds invoice stock',async t=>{
  const {register,backups}=await fixture(t),item={id:randomUUID(),name:'Synthetic invoice stock box',category:'packing',unitPriceCents:100,trackStock:true,stockQuantity:2,reorderPoint:0,active:true};await register.saveCatalog(request({expectedRevision:0,items:[item]}));const frozen={...binding(),items:[{itemId:item.id,quantity:2,unitPriceCents:100,trackStock:true}],expectedCatalogRevision:1};await register.reserveInvoiceStock(request(frozen));assert.equal(register.catalog().items[0].stockQuantity,0);assert.equal(Object.keys(register.read().invoiceStockReservations).length,1);
  await assert.rejects(backups.create(),{code:'BACKUP_INCOMPLETE'});
});
test('backup rejects a missing customer-account file for a canonical paid customer source without an invoice reservation',async t=>{
  const sourceId=randomUUID(),taxSnapshotId=randomUUID(),{register,backups}=await fixture(t,{resolveSource:async()=>({sourceType:'customer-accounts',sourceId,name:'Synthetic customer service charge',amountCents:100,taxCategory:'services',revision:1,sourceTax:{version:1,subtotalCents:100,taxCents:0,totalCents:100,taxSnapshotId}})});await register.configure(request({expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))}));let cart=await register.createCart(request());cart=await register.addSource(cart.id,request({expectedRevision:cart.revision,sourceType:'customer-accounts',sourceId}));const sale=await register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:100}));assert.equal(sale.lines[0].sourceType,'customer-accounts');assert.equal(sale.lines[0].sourceId,sourceId);assert.equal(register.read().invoiceStockReservations,undefined);
  await assert.rejects(backups.create(),{code:'BACKUP_INCOMPLETE'});
});
test('backup rejects a missing customer-account file for an invoice stock-release tombstone with no reservation',async t=>{
  const {register,backups}=await fixture(t),frozen=binding(),released=await register.releaseInvoiceStock(request({...frozen,reason:'Synthetic cancelled invoice before stock reservation'}));assert.equal(released.status,'released');assert.equal(released.stockReserved,false);assert.equal(register.read().invoiceStockReservations,undefined);assert.equal(Object.keys(register.read().invoiceStockReleases).length,1);
  await assert.rejects(backups.create(),{code:'BACKUP_INCOMPLETE'});
});
test('legacy register history without any customer-account references still backs up without a customer-account file',async t=>{
  const {register,backups}=await fixture(t);assert.equal(register.read().invoiceStockReservations,undefined);assert.equal(register.read().invoiceStockReleases,undefined);const saved=await backups.create();assert.equal(saved.counts.hasCustomerAccounts,false);assert.equal(saved.counts.registerSales,0);
});
