import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {shelfFixture,shelfPreview,request} from './package-shelf-labels-fixtures.mjs';
import {printZpl} from '../lib/printer.mjs';

// Exercise the real printer adapter's second inventory await without Windows,
// network, a spooler, or installed business data.
for(const action of ['staff_expiry','source_moved','restore_started','printer_changed','driver_dpi_changed']){
 test(`shelf final printer inventory: ${action} blocks before spool and retains a failed attempt`,async()=>{
  const f=await shelfFixture(),job=await shelfPreview(f);let spool=0,inventory=0;
  f.printer.printZpl=(payload,options={})=>printZpl(payload,{...options,runner:async({operation})=>{
   if(operation==='list'){
    inventory++;
    if(action==='staff_expiry')f.session.expired=true;
    if(action==='source_moved'){f.tick();await f.mail.correctPackage(job.packageId,{staff:'ISOLATED OWNER',reason:'Moved during final printer inventory',shelf:'C9'});}
    if(action==='restore_started')await f.store.update(s=>{s.maintenanceRestorePending={id:randomUUID()};});
    if(action==='printer_changed')await f.store.update(s=>{s.shipping.dpi=300;});
    const dpi=action==='driver_dpi_changed'?300:203;return JSON.stringify([{name:'ISOLATED Zebra',driverName:`ZDesigner ZD421 ZPL ${dpi} dpi`,horizontalResolution:dpi,verticalResolution:dpi}]);
   }
   spool++;return JSON.stringify({success:true,started:true,jobId:123});
  }});
  const payload=request({confirmed:true}),result=await f.call('/jobs/'+job.id+'/print',payload);
  assert.equal(inventory,1);
  assert.equal(spool,0,'The synthetic Windows spool operation must never start.');
  const saved=f.records.snapshot().jobs[0].attempts;
  assert.equal(saved.length,1);
  assert.equal(saved[0].status,'failed');
  assert.equal(saved[0].windowsJobId,null);
  assert.ok(result.status===200||result.status===401||result.status===409);
  f.session.expired=false;
  await f.call('/jobs/'+job.id+'/print',payload);
  assert.equal(spool,0,'Retrying the same saved request must not spool.');
  assert.equal(f.records.snapshot().jobs[0].attempts.length,1);
 });
}
