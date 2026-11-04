import {createMultiRegister233Fixture} from './multi-register233-fixture.mjs';
import {STAFF_PRESETS} from '../dist/staff-policy-core.mjs';
import {randomUUID} from 'node:crypto';
const f=await createMultiRegister233Fixture({enforceRelease:true}),request=f.request,people=f.metadata.people;
try{
 await request(0,'/api/unlock',{pin:f.metadata.ownerPin});const admin=await request(0,'/api/staff/admin');await request(0,'/api/staff/permissions',{requestId:randomUUID(),expectedRevision:admin.settings.revision,enabled:true,confirmed:true,refundApprovalAboveCents:0,discountApprovalAboveCents:0});
 await request(0,'/api/staff/sign-in',{staffId:people[0].id,pin:people[0].pin});await request(0,'/api/unlock',{pin:f.metadata.ownerPin});
 for(const[name,role]of [['Synthetic Bookkeeper','bookkeeper'],['Synthetic Receiver','receiving']]){const value=await request(0,'/api/staff/people',{requestId:randomUUID(),name,role,active:true,pin:'975310'});people.push({...value,pin:'975310'});}
 await request(0,'/api/staff/people',{requestId:randomUUID(),id:people[0].id,name:people[0].name,role:people[0].role,active:true,permissions:[...STAFF_PRESETS.supervisor,'cost_view']});await request(0,'/api/staff/sign-in',{staffId:people[0].id,pin:people[0].pin});await request(0,'/api/unlock',{pin:f.metadata.ownerPin});
 const supplier=await request(0,'/api/inventory-purchasing/suppliers',{requestId:randomUUID(),name:'Synthetic delivery supplier',active:true}),order=await request(0,'/api/inventory-purchasing/orders',{requestId:randomUUID(),supplierId:supplier.supplier.id,lines:[{itemId:f.metadata.items[0].id,quantity:3,unitCostCents:123}]});await request(0,'/api/inventory-purchasing/orders/'+order.order.id+'/approve',{requestId:randomUUID(),expectedRevision:order.order.revision,confirmed:true});
 await request(0,'/api/staff/people',{requestId:randomUUID(),id:people[2].id,name:people[2].name,role:people[2].role,active:true,permissions:[...STAFF_PRESETS.supervisor,'cost_view']});
 await request(0,'/api/register/till/open',{requestId:randomUUID(),openingCashCents:0});let cart=await request(0,'/api/register/carts',{requestId:randomUUID()});cart=await request(0,'/api/register/carts/'+cart.id+'/lines',{requestId:randomUUID(),expectedRevision:cart.revision,itemId:f.metadata.items[0].id,quantity:1});const paid=await request(0,'/api/register/carts/'+cart.id+'/pay',{requestId:randomUUID(),expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents});
 console.log(JSON.stringify({...f.metadata,strictReleaseChecks:true,saleId:paid.id}));
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>f.stop().then(()=>process.exit(0)));
}catch(error){await f.stop();throw error;}
