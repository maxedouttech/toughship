import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMailServicesExtrasApi} from '../lib/mail-services-extras-api.mjs';

export async function seedForwardingHistory({store, mail, extras, shift, now = Date.now()}) {
  const staff = 'Synthetic owner';
  const plan = await mail.saveRatePlan({staff, name:'Forwarding fixture monthly', size:'Small', periodUnit:'months', periodCount:1, amountCents:0, enabled:true});
  let seedTime = now;
  const api = createMailServicesExtrasApi({store, extrasStore:extras, getMailService:async()=>mail,
    memory:true, now:()=>seedTime, security:{assertMutation(){}, rateLimit(){}, requireManager(session){assert.ok(session.managerUnlocked);}}});
  async function write(route, payload) {
    let status, body;
    await api.handle({method:'POST'}, {writeHead(code){status=code;}, end(value){body=JSON.parse(value);}},
      new URL('/api/mail-services-extras/forwarding'+route, 'http://127.0.0.1'), {managerUnlocked:true}, payload);
    assert.equal(status, 200, body?.error);
    return body.forwarding;
  }
  async function saved({mailbox, customer, tracking, recipient = customer, age, approvalOffset = 7, cancel = false}) {
    const box = await mail.saveMailbox({staff, number:mailbox, size:'Small', active:true});
    const {lease} = await mail.createLease({staff, requestId:randomUUID(), mailboxId:box.id, ratePlanId:plan.id, startDate:shift(-16),
      customer:{name:customer, phone:'2095550120', email:'forwarding-fixture@example.test', address:'18 Example Lane'},
      occupants:recipient===customer?[]:[recipient], authorizedPickup:[], authorizationConfirmed:true});
    await mail.saveCompliance(lease.id, {staff, reason:'Synthetic authorization fixture',
      agreement:{acknowledged:true, reference:'SYNTHETIC-AGREEMENT', date:shift(-16)},
      identity:{reviewConfirmed:true, form1583Reference:'SYNTHETIC-1583', form1583Date:shift(-16), primaryExpiry:shift(50), secondaryExpiry:shift(50)}});
    const parcel = await mail.receive({staff, requestId:randomUUID(), trackingNumber:tracking, carrier:'ups', kind:'mailbox', mailboxId:box.id,
      shelf:'Synthetic forwarding shelf', authorizationConfirmed:true});
    seedTime = now - age*86400000;
    let record = await write('', {requestId:randomUUID(), leaseId:lease.id, packageIds:[parcel.id], expiresDate:shift(approvalOffset),
      destination:{name:recipient, phone:'2095550130', email:'recipient@example.test', address:{streetLines:['400 Example Avenue','Apt 3'], city:'Sacramento', state:'CA', postalCode:'95814', countryCode:'US', residential:true}},
      approvalReference:'Synthetic written forwarding request', customerApproved:true, addressReviewed:true});
    if(cancel)record = await write('/'+record.id+'/cancel', {reason:'Synthetic customer cancelled'});
    return {id:record.id, record, customer, recipient, mailbox, mailboxId:box.id, tracking, packageId:parcel.id};
  }
  const old = await saved({mailbox:'151', customer:'Avery Older Mailbox Tenant', recipient:'Robin Older Recipient', tracking:'SYNTHETIC-OLDER-INCOMING-SCAN', age:5});
  const expired = await saved({mailbox:'152', customer:'Elliot Expired Mailbox Tenant', tracking:'SYNTHETIC-EXPIRED-INCOMING-152', age:6, approvalOffset:-1});
  const closed = await saved({mailbox:'153', customer:'Jordan Closed Mailbox Tenant', tracking:'SYNTHETIC-CLOSED-INCOMING-153', age:4, cancel:true});
  const recent = await saved({mailbox:'154', customer:'Parker Recent Mailbox Tenant', tracking:'SYNTHETIC-RECENT-INCOMING-154', age:1, cancel:true});
  const recentCount = 110;
  await extras.update(state=>{
    for(let index=1;index<recentCount;index++){
      const createdAt=recent.record.createdAt+index*1000;
      state.forwarding.push({...recent.record,id:randomUUID(),createdAt,updatedAt:createdAt,cancelled:{...recent.record.cancelled,at:createdAt}});
    }
  });
  const reference=({record,...info})=>info;
  return {old:reference(old), expired:reference(expired), closed:reference(closed), recentCount,cancellationReason:'Synthetic expired forwarding instructions'};
}
