import {createMultiRegister233Fixture} from './multi-register233-fixture.mjs';
import {STAFF_PRESETS} from '../dist/staff-policy-core.mjs';
import {randomUUID} from 'node:crypto';
import {importedLabelInput,syntheticLabelPdf} from './imported-labels-fixtures.mjs';
const f=await createMultiRegister233Fixture({enforceRelease:true}),request=f.request,people=f.metadata.people;
try{
 await request(0,'/api/unlock',{pin:f.metadata.ownerPin});const admin=await request(0,'/api/staff/admin');await request(0,'/api/staff/permissions',{requestId:randomUUID(),expectedRevision:admin.settings.revision,enabled:true,confirmed:true,refundApprovalAboveCents:0,discountApprovalAboveCents:0});
 await request(0,'/api/staff/sign-in',{staffId:people[0].id,pin:people[0].pin});await request(0,'/api/unlock',{pin:f.metadata.ownerPin});
 const bookkeeper=await request(0,'/api/staff/people',{requestId:randomUUID(),name:'SYNTHETIC private bookkeeper',role:'bookkeeper',active:true,pin:'975310'});people.push({...bookkeeper,pin:'975310'});
 await request(0,'/api/staff/people',{requestId:randomUUID(),id:people[0].id,name:people[0].name,role:people[0].role,active:true,permissions:[...STAFF_PRESETS.supervisor,'cost_view']});await request(0,'/api/staff/sign-in',{staffId:people[0].id,pin:people[0].pin});await request(0,'/api/unlock',{pin:f.metadata.ownerPin});
 const id=randomUUID();await request(0,'/api/imported-labels',{requestId:id,...importedLabelInput({filename:'SYNTHETIC private original.pdf',original:syntheticLabelPdf()})});
 console.log(JSON.stringify({...f.metadata,labelId:id,pdfBase64:syntheticLabelPdf().toString('base64'),bookkeeperId:bookkeeper.id}));
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>f.stop().then(()=>process.exit(0)));
}catch(error){await f.stop();throw error;}
