import {financialLinkReader,checkFinancialLinks} from './financial-link-reader.mjs';
import {createHash} from 'node:crypto';
import {calculateRentalPeriod,validateMailServicesSnapshot} from './mail-services.mjs';
import {activeMailboxBilling} from './square-mailbox-billing.mjs';
import {getShipmentPackages} from './packages.mjs';
import {normalizeSender} from '../dist/sender-core.mjs';
import {classifyReturnTracking} from '../dist/return-labels-core.mjs';
import {shippingFingerprint,packingFingerprint} from './register.mjs';

export const MAIL_SERVICES_EXTRAS_FORMAT='shipsimple-mail-services-extras-v1';
export const MAX_MAIL_SERVICES_EXTRAS_BYTES=8*1024*1024;
const DAY=86400000,UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,HASH=/^[a-f0-9]{64}$/;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
export class MailServicesExtrasError extends Error{constructor(code,message,status=400){super(message);this.name='MailServicesExtrasError';this.code=code;this.status=status;}}
export const extrasFail=(code,message,status)=>{throw new MailServicesExtrasError(code,message,status);};
export const extrasDigest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function extrasId(value){if(typeof value!=='string'||!UUID.test(value))extrasFail('MAIL_EXTRAS_ID_INVALID','Choose a saved mailbox or forwarding request.');return value;}
export function extrasText(value,label,max=100,required=false){if(value===undefined)value='';if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f-\u009f<>]/u.test(value)||required&&!value.trim())extrasFail('MAIL_EXTRAS_INVALID',`Enter ${label} as plain text in ${max} characters or fewer.`);return value.trim().normalize('NFC');}
export function extrasDate(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value+'T00:00:00Z'))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)extrasFail('MAIL_EXTRAS_DATE_INVALID','Choose a valid calendar date.');return value;}
export function extrasToday(now,timeZone){try{const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now));return ['year','month','day'].map(key=>parts.find(part=>part.type===key).value).join('-');}catch{extrasFail('MAIL_EXTRAS_TIME_ZONE','A manager must check the store time zone.');}}
const days=(from,to)=>Math.round((Date.parse(extrasDate(to)+'T00:00:00Z')-Date.parse(extrasDate(from)+'T00:00:00Z'))/DAY);
const personKey=value=>String(value||'').trim().normalize('NFC').replace(/\s+/g,' ').toLocaleLowerCase('en-US');
const find=(snapshot,key,id)=>{const value=snapshot[key].find(row=>row.id===extrasId(id));if(!value)extrasFail('MAIL_EXTRAS_NOT_FOUND','That mailbox record was not found.',404);return value;};
const FORWARDING_OPEN=['draft','linked'];
const FORWARDING_FILTERS=['all','open',...FORWARDING_OPEN,'forwarded','cancelled'];
export const isOpenForwarding=row=>FORWARDING_OPEN.includes(row.status);
const trackingKey=value=>personKey(value).replace(/[ -]/g,'');
const forwardingSummary=row=>({id:row.id,leaseId:row.leaseId,createdAt:row.createdAt,status:row.status,recipient:row.destination.name,packageCount:row.packageIds.length,shipmentId:row.link?.shipmentId||null});

export function legacyForwardingList(requests){
  return {forwarding:requests.map(forwardingSummary).sort((a,b)=>b.createdAt-a.createdAt)};
}

function savedMailboxNumber(row){
  // The approved return address contains the mailbox number at the time of the request.
  const prefix=[row.origin.streetLines[1],'PMB'].filter(Boolean).join(' ')+' ';
  const line=row.sender.address.streetLines[1];
  return line?.startsWith(prefix)?line.slice(prefix.length):null;
}

export function forwardingHistory(snapshot,requests,{query='',status='all',offset=0,limit=25,leaseId='',packageId=''}={}){
  const search=personKey(extrasText(query,'the forwarding search',150));
  if(!FORWARDING_FILTERS.includes(status)||!Number.isSafeInteger(offset)||offset<0||offset>5000||!Number.isSafeInteger(limit)||limit<1||limit>100){
    extrasFail('FORWARDING_FILTER_INVALID','Choose a valid forwarding status or page.');
  }
  if(leaseId)extrasId(leaseId);
  if(packageId)extrasId(packageId);
  const boxes=new Map(snapshot.mailboxes.map(row=>[row.id,row.number]));
  const leases=new Map(search?snapshot.leases.map(row=>[row.id,row.customer.name]):[]);
  const packages=new Map(search?snapshot.packages.map(row=>[row.id,row]):[]);
  const scan=search?classifyReturnTracking(query):null;
  const trackingSearch=trackingKey(search);
  const matchesText=(...values)=>values.some(value=>personKey(value).includes(search));
  const matchesTracking=(number,carrier)=>{
    const key=trackingKey(number);
    if(scan?.barcodeFormat&&scan.candidates.includes(carrier)&&key===trackingKey(scan.normalized))return true;
    return !!trackingSearch&&key.includes(trackingSearch);
  };
  const matchesId=id=>!!id&&(id===search||search.length>=8&&id.startsWith(search));
  const matches=requests.filter(row=>{
    if(leaseId&&row.leaseId!==leaseId||packageId&&!row.packageIds.includes(packageId))return false;
    if(status==='open'?!isOpenForwarding(row):status!=='all'&&row.status!==status)return false;
    if(!search)return true;
    const mailboxNumbers=[savedMailboxNumber(row),boxes.get(row.mailboxId)].filter(Boolean);
    return matchesText(row.sender.name,row.destination.name,leases.get(row.leaseId),...mailboxNumbers.map(number=>'Mailbox '+number),row.approvalReference,row.link?.receiptNumber)
      ||matchesId(row.id)||matchesId(row.link?.shipmentId)
      ||row.link?.trackingNumbers.some(number=>matchesTracking(number,row.link.carrier))
      ||row.packageIds.some(id=>matchesId(id)||matchesTracking(packages.get(id)?.trackingNumber,packages.get(id)?.carrier));
  }).sort((a,b)=>b.createdAt-a.createdAt||a.id.localeCompare(b.id));
  const forwarding=matches.slice(offset,offset+limit).map(row=>({...forwardingSummary(row),customerName:row.sender.name,mailboxNumber:savedMailboxNumber(row)||boxes.get(row.mailboxId)||null}));
  return {forwarding,total:matches.length,offset,limit,hasMore:offset+limit<matches.length};
}
export function forwardingAuthorizationFingerprint(lease,box){return extrasDigest({leaseId:lease.id,mailboxId:box.id,number:box.number,active:box.active,status:lease.status,startDate:lease.startDate,endDate:lease.endDate,squareBillingLinked:!!activeMailboxBilling(lease),customer:lease.customer,occupants:lease.occupants,agreement:lease.agreement,identity:lease.identity,paymentReviewRequired:lease.paymentReviewRequired===true});}
export function mailboxForwardingReadiness(snapshot,leaseId,{today,origin}={}){
  const lease=find(snapshot,'leases',leaseId),box=find(snapshot,'mailboxes',lease.mailboxId),reasons=[];
  if(!box.active||lease.status!=='active')reasons.push('This mailbox needs an active rental.');
  if(lease.startDate>today||lease.endDate<=today&&!activeMailboxBilling(lease))reasons.push('Renew the rental so today is within its paid rental period.');
  if(lease.paymentReviewRequired)reasons.push('A manager must reconcile the rental payment.');
  if(!lease.agreement?.acknowledged||!lease.agreement.reference||!lease.identity?.reviewConfirmed||!lease.identity.form1583Reference||['primary','secondary'].some(key=>!lease.identity[key+'NoExpiry']&&(!lease.identity[key+'Expiry']||lease.identity[key+'Expiry']<today)))reasons.push('A manager must review the current mailbox authorization documents.');
  let sender;
  try{sender=normalizeSender({name:lease.customer.name,phone:lease.customer.phone,address:{streetLines:[origin?.streetLines?.[0]||'',[origin?.streetLines?.[1],`PMB ${box.number}`].filter(Boolean).join(' ')],city:origin?.city,state:origin?.state,postalCode:origin?.postalCode,countryCode:'US'}});}catch{reasons.push('Check the mailbox customer’s phone and the store return address.');}
  return {ready:reasons.length===0,reasons,leaseId:lease.id,mailboxId:box.id,mailboxNumber:box.number,customer:{name:lease.customer.name,phone:lease.customer.phone,email:lease.customer.email,address:lease.customer.address},recipients:[...new Set([lease.customer.name,...lease.occupants])],sender:sender||null,authorizationFingerprint:forwardingAuthorizationFingerprint(lease,box),packages:snapshot.packages.filter(row=>row.leaseId===lease.id&&row.status==='received').map(row=>({id:row.id,trackingNumber:row.trackingNumber,shelf:row.shelf,carrier:row.carrier})),notices:['Only the customer’s current forwarding instructions authorize a destination. Pickup-only delegates are not forwarding recipients.']};
}
export function normalizeForwardingDestination(input,recipients){
  if(!object(input)||!object(input.address))extrasFail('FORWARDING_ADDRESS_REQUIRED','Enter the customer-approved forwarding name and address.');
  const name=extrasText(input.name,'recipient name',70,true);if(!recipients.some(value=>personKey(value)===personKey(name)))extrasFail('FORWARDING_RECIPIENT_NOT_AUTHORIZED','Choose the mailbox customer or an authorized person receiving mail at this mailbox.');
  const phone=extrasText(input.phone,'recipient phone',25,true),email=extrasText(input.email,'recipient email',100),company=extrasText(input.company,'recipient company',70),raw=input.address;
  if(phone.replace(/\D/g,'').length<8||!/^[+0-9 ()-]+$/.test(phone)||email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))extrasFail('FORWARDING_CONTACT_INVALID','Check the recipient’s phone number and email.');
  if(!Array.isArray(raw.streetLines)||raw.streetLines.length<1||raw.streetLines.length>2)extrasFail('FORWARDING_ADDRESS_REQUIRED','Enter one or two street-address lines.');
  const streetLines=raw.streetLines.map((value,index)=>extrasText(value,index?'apartment or suite':'street address',100,index===0)).filter(Boolean),city=extrasText(raw.city,'city',80,true),state=extrasText(raw.state,'state or province',30),postalCode=extrasText(raw.postalCode,'postal code',20,true),countryCode=extrasText(raw.countryCode,'two-letter country code',2,true).toUpperCase();
  if(!/^[A-Z]{2}$/.test(countryCode)||['US','CA'].includes(countryCode)&&!/^[A-Za-z]{2}$/.test(state)||countryCode==='US'&&!/^\d{5}(?:-\d{4})?$/.test(postalCode))extrasFail('FORWARDING_ADDRESS_INVALID','Check the country, state and postal code.');
  return {name,phone,email,company,address:{streetLines,city,state:state.toUpperCase(),postalCode,countryCode,residential:raw.residential===true}};
}
export function validateCurrentForwarding(snapshot,draft,{today,origin}={}){
  const readiness=mailboxForwardingReadiness(snapshot,draft.leaseId,{today,origin});if(!readiness.ready)extrasFail('FORWARDING_REVIEW_REQUIRED',readiness.reasons.join(' '),409);
  if(readiness.authorizationFingerprint!==draft.authorizationFingerprint||extrasDigest(origin)!==extrasDigest(draft.origin)||extrasDigest(readiness.sender)!==extrasDigest(draft.sender))extrasFail('FORWARDING_DETAILS_CHANGED','The rental, customer authorization or store address changed. Review and prepare a new forwarding request.',409);
  normalizeForwardingDestination(draft.destination,readiness.recipients);
  for(const id of draft.packageIds){const record=find(snapshot,'packages',id);if(record.status!=='received'||record.leaseId!==draft.leaseId||record.mailboxId!==draft.mailboxId)extrasFail('FORWARDING_CUSTODY_CHANGED','A selected package is no longer held for this mailbox customer. Check its custody record.',409);}
  return readiness;
}
function addressKey(address){const countryCode=personKey(address?.countryCode),postal=personKey(address?.postalCode).replace(/\s/g,'');return {streetLines:address?.streetLines?.filter(Boolean).map(personKey)||[],city:personKey(address?.city),state:personKey(address?.state),postalCode:countryCode==='us'&&/^\d{5}(?:-\d{4})?$/.test(postal)?postal.slice(0,5):postal,countryCode};}
function contactKey(contact){return {name:personKey(contact?.name),company:personKey(contact?.company),phone:String(contact?.phone||'').replace(/\D/g,''),email:personKey(contact?.email)};}
export function verifyForwardingShipment(draft,result){
  const {job,proof,canonicalShipment:shipment}=result||{};
  if(!job||!proof||!shipment||!UUID.test(job.id||'')||!['purchased','external_completed'].includes(job.status)||job.paymentSource!=='shipsimple_register'||proof.paymentSource!=='shipsimple_register'||!UUID.test(proof.saleId||'')||job.saleId!==proof.saleId||job.receiptNumber!==proof.receiptNumber||!proof.receiptNumber||!Number.isSafeInteger(job.customerTotalCents)||job.customerTotalCents!==proof.customerTotalCents)extrasFail('FORWARDING_PAID_SHIPMENT_REQUIRED','Choose the exact saved, paid and completed shipment. An invoice, typed receipt or checkbox cannot replace its register proof.',409);
  const jobCreatedAt=typeof job.createdAt==='number'?job.createdAt:Date.parse(job.createdAt);if(!Number.isSafeInteger(jobCreatedAt)||jobCreatedAt<draft.createdAt)extrasFail('FORWARDING_OLD_LABEL_REJECTED','Create a new shipment for this approved forwarding request. An older saved label cannot be reused for another mailing.',409);
  if(job.status==='purchased'&&(job.physicalLabelConfirmed!==true||job.documents?.length&&job.documentsConfirmed!==true)||job.status==='external_completed'&&job.externalCompletionConfirmed!==true)extrasFail('FORWARDING_LABEL_CHECK_REQUIRED','Finish the saved shipment’s physical label and required document checks before forwarding.',409);
  assertForwardingParties(draft,shipment);
  const packages=getShipmentPackages(shipment),trackingNumbers=(job.packages||[]).map(box=>typeof box.trackingNumber==='string'?box.trackingNumber.trim().toUpperCase():box.trackingNumber);
  if(job.packageCount!==undefined&&job.packageCount!==packages.length||trackingNumbers.length!==packages.length||trackingNumbers.some(value=>typeof value!=='string'||!value.trim()||value.length>100||/[\u0000-\u001f<>]/.test(value))||new Set(trackingNumbers).size!==trackingNumbers.length||job.status==='purchased'&&job.labels?.length!==packages.length)extrasFail('FORWARDING_ALL_BOXES_REQUIRED','The saved shipment must include a unique tracking number and completed label for every outgoing box.',409);
  const snapshot={shipmentId:job.id,saleId:proof.saleId,receiptNumber:proof.receiptNumber,customerTotalCents:job.customerTotalCents,carrier:job.carrier,packageCount:packages.length,trackingNumbers,packages,canonicalShipment:shipment,jobCreatedAt,statusAtLink:job.status,labelsCheckedAtLink:true,documentsCheckedAtLink:true};
  return {...snapshot,fingerprint:extrasDigest(snapshot)};
}
export function assertForwardingParties(draft,shipment){if(extrasDigest(addressKey(shipment?.origin))!==extrasDigest(addressKey(draft.origin))||extrasDigest(contactKey(shipment?.origin?.contact))!==extrasDigest(contactKey(draft.origin?.contact))||extrasDigest(normalizeSender(shipment?.sender))!==extrasDigest(normalizeSender(draft.sender))||extrasDigest(addressKey(shipment?.destination))!==extrasDigest(addressKey(draft.destination.address))||extrasDigest(contactKey(shipment?.destination?.contact))!==extrasDigest(contactKey(draft.destination)))extrasFail('FORWARDING_SHIPMENT_MISMATCH','The forwarding name, street, apartment or return address changed. Update the customer’s forwarding approval before taking payment or buying a new label.',409);return true;}
export function renewalWorklist(snapshot,notes,{today,daysAhead=30}={}){
  validateMailServicesSnapshot(snapshot);extrasDate(today);if(!Number.isSafeInteger(daysAhead)||daysAhead<0||daysAhead>365)extrasFail('RENEWAL_RANGE_INVALID','Show renewals due within 0–365 days.');
  const until=new Date(Date.parse(today+'T00:00:00Z')+daysAhead*DAY).toISOString().slice(0,10),rows=[];
  for(const lease of snapshot.leases.filter(row=>row.status==='active'&&!row.squareBilling?.some(link=>!link.unlinked)&&row.endDate<=until)){
    const box=find(snapshot,'mailboxes',lease.mailboxId),plan=snapshot.ratePlans.find(row=>row.id===lease.ratePlanId),pending=snapshot.charges.find(row=>row.recordId===lease.id&&row.kind==='renewal'&&row.status==='pending'),remainingDays=days(today,lease.endDate),history=notes.filter(note=>note.leaseId===lease.id&&note.endDate===lease.endDate).sort((a,b)=>b.at-a.at);let amountCents=null,period=null,amountBasis='A manager must choose a current rental price.';
    if(pending){amountCents=pending.amountCents;period=pending.period;amountBasis='Saved unpaid renewal charge before register tax.';}else if(plan?.enabled&&plan.size===box.size){period=calculateRentalPeriod(plan,lease.endDate);amountCents=period.amountCents;amountBasis='Current rental plan before register tax; prepare the final renewal in Mailboxes.';}
    rows.push({leaseId:lease.id,mailboxNumber:box.number,customer:{name:lease.customer.name,phone:lease.customer.phone,email:lease.customer.email},dueDate:lease.endDate,status:lease.paymentReviewRequired?'payment_review':remainingDays<0?'overdue':remainingDays===0?'due_today':'upcoming',daysUntil:remainingDays,amountCents,amountBasis,period:period?{startDate:period.startDate,endDate:period.endDate,endDateExclusive:true}:null,pendingChargeId:pending?.id||null,lastContact:history[0]||null,notes:history});
  }
  rows.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.mailboxNumber.localeCompare(b.mailboxNumber,undefined,{numeric:true}));return {today,until,daysAhead,rows,counts:{overdue:rows.filter(row=>row.daysUntil<0).length,dueToday:rows.filter(row=>row.daysUntil===0).length,upcoming:rows.filter(row=>row.daysUntil>0).length},notificationsConnected:false,message:'Local follow-up list only. ShipSimple has not sent any email, text or reminder.'};
}
const csvCell=value=>'"'+String(value??'').replace(/^([\s]*[=+@-])/u,"'$1").replaceAll('"','""')+'"';
export function mailboxCustomerCsv(snapshot,{includeClosed=false}={}){validateMailServicesSnapshot(snapshot);const headings=['Mailbox','Rental status','Customer name','Phone','Email','Customer address','Rental starts','Renewal due (end exclusive)','People receiving mail','Authorized pickup people'];const rows=snapshot.leases.filter(lease=>includeClosed||lease.status!=='closed').map(lease=>[find(snapshot,'mailboxes',lease.mailboxId).number,lease.status,lease.customer.name,lease.customer.phone,lease.customer.email,lease.customer.address,lease.startDate,lease.endDate,lease.occupants.join('; '),lease.authorizedPickup.join('; ')]);return {filename:'ShipSimple-mailbox-customers.csv',csvText:'\uFEFF'+[headings,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n',rowCount:rows.length};}
export function renewalWorklistCsv(worklist){const headings=['Mailbox','Customer','Phone','Email','Renewal due (end exclusive)','Days until due','Status','Amount before register tax (USD)','Amount basis','Last manual contact','Manual contact note'];const rows=worklist.rows.map(row=>[row.mailboxNumber,row.customer.name,row.customer.phone,row.customer.email,row.dueDate,row.daysUntil,row.status,row.amountCents===null?'':(row.amountCents/100).toFixed(2),row.amountBasis,row.lastContact?new Date(row.lastContact.at).toISOString():'',row.lastContact?.note||'']);return {filename:'ShipSimple-mailbox-renewals.csv',csvText:'\uFEFF'+[headings,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n',rowCount:rows.length};}
export function initialMailServicesExtrasState(){return {version:1,forwarding:[],reminderNotes:[]};}
export function validateMailServicesExtrasSnapshot(value){
  const bad=()=>extrasFail('MAIL_EXTRAS_STORAGE_INVALID','Protected forwarding and renewal notes need review. Existing records have not been replaced.',500);
  try{
    if(!object(value)||value.version!==1||Object.keys(value).sort().join(',')!=='forwarding,reminderNotes,version'||!Array.isArray(value.forwarding)||value.forwarding.length>5000||!Array.isArray(value.reminderNotes)||value.reminderNotes.length>10000||Buffer.byteLength(JSON.stringify(value))>MAX_MAIL_SERVICES_EXTRAS_BYTES)bad();
    const ids=new Set(),shipments=new Set();for(const draft of value.forwarding){if(!object(draft)||!UUID.test(draft.id||'')||ids.has(draft.id)||!UUID.test(draft.leaseId||'')||!UUID.test(draft.mailboxId||'')||!HASH.test(draft.fingerprint||'')||!HASH.test(draft.authorizationFingerprint||'')||!Number.isSafeInteger(draft.createdAt)||draft.createdAt<0||!Number.isSafeInteger(draft.updatedAt)||draft.updatedAt<draft.createdAt||!['draft','linked','forwarded','cancelled'].includes(draft.status)||!Array.isArray(draft.packageIds)||!draft.packageIds.length||draft.packageIds.length>100||new Set(draft.packageIds).size!==draft.packageIds.length||draft.packageIds.some(id=>!UUID.test(id)))bad();ids.add(draft.id);extrasText(draft.staff,'staff',40,true);extrasText(draft.approvalReference,'customer approval reference',500,true);extrasDate(draft.expiresDate);normalizeSender(draft.sender);normalizeForwardingDestination(draft.destination,[draft.destination.name]);if(!object(draft.origin)||draft.origin.countryCode!=='US'||!draft.origin.streetLines?.length)bad();
      const immutable={leaseId:draft.leaseId,mailboxId:draft.mailboxId,packageIds:draft.packageIds,sender:draft.sender,destination:draft.destination,origin:draft.origin,authorizationFingerprint:draft.authorizationFingerprint,approvalReference:draft.approvalReference,expiresDate:draft.expiresDate};if(draft.fingerprint!==extrasDigest(immutable))bad();
      if(draft.link){const link=draft.link;if(!UUID.test(link.shipmentId||'')||!UUID.test(link.saleId||'')||!HASH.test(link.fingerprint||'')||!Number.isSafeInteger(link.linkedAt)||link.linkedAt<draft.createdAt||!Number.isSafeInteger(link.packageCount)||link.packageCount<1||link.packageCount>20||!Array.isArray(link.trackingNumbers)||link.trackingNumbers.length!==link.packageCount||new Set(link.trackingNumbers).size!==link.trackingNumbers.length||!Array.isArray(link.packages)||link.packages.length!==link.packageCount||typeof link.receiptNumber!=='string'||!link.receiptNumber||!Number.isSafeInteger(link.jobCreatedAt)||link.jobCreatedAt<draft.createdAt||!['purchased','external_completed'].includes(link.statusAtLink)||link.labelsCheckedAtLink!==true||link.documentsCheckedAtLink!==true||!object(link.canonicalShipment))bad();const{fingerprint,linkedAt,staff,...original}=link;if(fingerprint!==extrasDigest(original)||JSON.stringify(getShipmentPackages(link.canonicalShipment))!==JSON.stringify(link.packages))bad();for(const number of link.trackingNumbers)extrasText(number,'tracking number',100,true);if(draft.status!=='cancelled'){if(shipments.has(link.shipmentId))bad();shipments.add(link.shipmentId);}extrasText(link.staff,'staff',40,true);}
      if(['linked','forwarded'].includes(draft.status)&&!draft.link)bad();if(draft.status==='forwarded'&&(!draft.handoff||!UUID.test(draft.handoff.requestId||'')||!Number.isSafeInteger(draft.handoff.at)||draft.handoff.at<draft.createdAt||draft.handoff.carrierAcceptanceConfirmed!==false))bad();if(draft.status==='cancelled'){extrasText(draft.cancelled?.reason,'cancellation reason',500,true);extrasText(draft.cancelled?.staff,'staff',40,true);if(!Number.isSafeInteger(draft.cancelled?.at))bad();}}
    const noteIds=new Set();for(const note of value.reminderNotes){if(!object(note)||!UUID.test(note.id||'')||noteIds.has(note.id)||!UUID.test(note.leaseId||'')||!Number.isSafeInteger(note.at)||note.at<0||!['phone','in_person','other'].includes(note.method)||!['spoke','left_message','no_answer','note'].includes(note.outcome)||note.automaticallySent!==false||note.sentAt!==undefined||note.status!==undefined)bad();noteIds.add(note.id);extrasDate(note.endDate);if(note.followUpDate)extrasDate(note.followUpDate);extrasText(note.staff,'staff',40,true);extrasText(note.note,'follow-up note',500,true);if(!HASH.test(note.fingerprint||'')||note.fingerprint!==extrasDigest({leaseId:note.leaseId,endDate:note.endDate,method:note.method,outcome:note.outcome,note:note.note,followUpDate:note.followUpDate}))bad();}
    return value;
  }catch(error){if(error?.code==='MAIL_EXTRAS_STORAGE_INVALID')throw error;bad();}
}
/** Pure backup validation. Refunds/voids after a recorded link are historical;
 * runtime handoff always obtains a new paid-source check before custody changes. */
export function validateMailServicesExtrasLinks({extras,mailServices,shipments,registerState}={}){
  const bad=()=>extrasFail('MAIL_EXTRAS_LINK_INVALID','Forwarding records do not match their original custody, shipment or register source. Keep the original records for a manager review.',500);
  try{
    const forwarded=(mailServices?.packages||[]).filter(row=>row.status==='forwarded');if(!extras){if(forwarded.length)bad();return true;}validateMailServicesExtrasSnapshot(extras);if(!mailServices)bad();validateMailServicesSnapshot(mailServices);const jobs=shipments instanceof Map?shipments:new Map((shipments||[]).map(job=>[job.id,job])),drafts=new Map(extras.forwarding.map(row=>[row.id,row]));
    for(const note of extras.reminderNotes)if(!mailServices.leases.some(lease=>lease.id===note.leaseId))bad();
    for(const draft of extras.forwarding){const lease=mailServices.leases.find(row=>row.id===draft.leaseId),box=mailServices.mailboxes.find(row=>row.id===draft.mailboxId),records=draft.packageIds.map(id=>mailServices.packages.find(row=>row.id===id));if(!lease||!box||lease.mailboxId!==box.id||records.some(row=>!row||row.leaseId!==lease.id||row.mailboxId!==box.id))bad();
      if(draft.link){const link=draft.link,job=jobs.get(link.shipmentId),sale=registerState?.sales?.[link.saleId];if(!job||!sale||sale.status!=='paid'||job.saleId!==sale.id||sale.receiptNumber!==link.receiptNumber||job.receiptNumber!==link.receiptNumber||job.customerTotalCents!==link.customerTotalCents||job.paymentSource!=='shipsimple_register')bad();
        const id=link.statusAtLink==='external_completed'?job.manualShippingId:job.id,f=registerState.fulfillments?.[id],lines=sale.lines.filter(line=>line.shipping?.shipmentId===id);if(!f||f.saleId!==sale.id||!lines.length||lines.reduce((sum,line)=>sum+line.subtotalCents,0)!==link.customerTotalCents||f.customerTotalCents!==link.customerTotalCents||f.shipmentFingerprint!==shippingFingerprint(link.canonicalShipment)||f.packingFingerprint!==packingFingerprint(job.packingLines||[])||lines.some(line=>line.shipping.shipmentFingerprint!==f.shipmentFingerprint||line.shipping.packingFingerprint!==f.packingFingerprint))bad();
        if(link.statusAtLink==='external_completed'&&(!f.manual||f.fulfilledJobId!==job.id||lines.some(line=>!line.shipping.manual))||link.statusAtLink==='purchased'&&(f.manual||f.quoteId!==job.quoteId||shippingFingerprint(job.shipment)!==f.shipmentFingerprint))bad();
        const historical={...job,status:link.statusAtLink,physicalLabelConfirmed:true,documentsConfirmed:true,externalCompletionConfirmed:true};const proof={saleId:sale.id,receiptNumber:sale.receiptNumber,customerTotalCents:link.customerTotalCents,paymentSource:'shipsimple_register'},checked=verifyForwardingShipment(draft,{job:historical,proof,canonicalShipment:link.canonicalShipment});if(checked.fingerprint!==link.fingerprint)bad();
      }
      const custody=records.filter(row=>row.status==='forwarded'&&row.forwarding.id===draft.id);if(draft.status==='forwarded'&&custody.length!==records.length||custody.length&&(!['linked','forwarded'].includes(draft.status)||custody.length!==records.length))bad();
      if(custody.length){const f=custody[0].forwarding;if(!draft.link||f.shipmentId!==draft.link.shipmentId||f.saleId!==draft.link.saleId||f.receiptNumber!==draft.link.receiptNumber||f.proofFingerprint!==draft.link.fingerprint||f.authorizationFingerprint!==draft.authorizationFingerprint||JSON.stringify(f.packageIds)!==JSON.stringify(draft.packageIds)||JSON.stringify(f.trackingNumbers)!==JSON.stringify(draft.link.trackingNumbers)||f.packageCount!==draft.link.packageCount||draft.handoff&&(draft.handoff.requestId!==f.requestId||draft.handoff.at!==f.at||draft.handoff.staff!==f.staff))bad();}
    }
    for(const record of forwarded)if(!drafts.has(record.forwarding.id)||!drafts.get(record.forwarding.id).packageIds.includes(record.id))bad();return true;
  }catch(error){if(error?.code==='MAIL_EXTRAS_LINK_INVALID')throw error;bad();}
}

export async function validateMailServicesExtrasLinksReader({extras,mailServices,shipments,registerReader}={}){
  const reader=financialLinkReader(registerReader);
  const bad=()=>extrasFail('MAIL_EXTRAS_LINK_INVALID','Forwarding records do not match their original custody, shipment or register source. Keep the original records for a manager review.',500);
  try{
    const forwarded=(mailServices?.packages||[]).filter(row=>row.status==='forwarded');if(!extras){if(forwarded.length)bad();checkFinancialLinks(reader,{current:true});return true;}validateMailServicesExtrasSnapshot(extras);if(!mailServices)bad();validateMailServicesSnapshot(mailServices);const jobs=shipments instanceof Map?shipments:new Map((shipments||[]).map(job=>[job.id,job])),drafts=new Map(extras.forwarding.map(row=>[row.id,row]));
    for(const note of extras.reminderNotes)if(!mailServices.leases.some(lease=>lease.id===note.leaseId))bad();
    for(const draft of extras.forwarding){const lease=mailServices.leases.find(row=>row.id===draft.leaseId),box=mailServices.mailboxes.find(row=>row.id===draft.mailboxId),records=draft.packageIds.map(id=>mailServices.packages.find(row=>row.id===id));if(!lease||!box||lease.mailboxId!==box.id||records.some(row=>!row||row.leaseId!==lease.id||row.mailboxId!==box.id))bad();
      if(draft.link){const link=draft.link,job=jobs.get(link.shipmentId),sale=await reader.get('sales',link.saleId);checkFinancialLinks(reader);if(!job||!sale||sale.status!=='paid'||job.saleId!==sale.id||sale.receiptNumber!==link.receiptNumber||job.receiptNumber!==link.receiptNumber||job.customerTotalCents!==link.customerTotalCents||job.paymentSource!=='shipsimple_register')bad();
        const id=link.statusAtLink==='external_completed'?job.manualShippingId:job.id,f=await reader.get('fulfillments',id),lines=sale.lines.filter(line=>line.shipping?.shipmentId===id);checkFinancialLinks(reader);if(!f||f.saleId!==sale.id||!lines.length||lines.reduce((sum,line)=>sum+line.subtotalCents,0)!==link.customerTotalCents||f.customerTotalCents!==link.customerTotalCents||f.shipmentFingerprint!==shippingFingerprint(link.canonicalShipment)||f.packingFingerprint!==packingFingerprint(job.packingLines||[])||lines.some(line=>line.shipping.shipmentFingerprint!==f.shipmentFingerprint||line.shipping.packingFingerprint!==f.packingFingerprint))bad();
        if(link.statusAtLink==='external_completed'&&(!f.manual||f.fulfilledJobId!==job.id||lines.some(line=>!line.shipping.manual))||link.statusAtLink==='purchased'&&(f.manual||f.quoteId!==job.quoteId||shippingFingerprint(job.shipment)!==f.shipmentFingerprint))bad();
        const historical={...job,status:link.statusAtLink,physicalLabelConfirmed:true,documentsConfirmed:true,externalCompletionConfirmed:true};const proof={saleId:sale.id,receiptNumber:sale.receiptNumber,customerTotalCents:link.customerTotalCents,paymentSource:'shipsimple_register'},checked=verifyForwardingShipment(draft,{job:historical,proof,canonicalShipment:link.canonicalShipment});if(checked.fingerprint!==link.fingerprint)bad();
      }
      const custody=records.filter(row=>row.status==='forwarded'&&row.forwarding.id===draft.id);if(draft.status==='forwarded'&&custody.length!==records.length||custody.length&&(!['linked','forwarded'].includes(draft.status)||custody.length!==records.length))bad();
      if(custody.length){const f=custody[0].forwarding;if(!draft.link||f.shipmentId!==draft.link.shipmentId||f.saleId!==draft.link.saleId||f.receiptNumber!==draft.link.receiptNumber||f.proofFingerprint!==draft.link.fingerprint||f.authorizationFingerprint!==draft.authorizationFingerprint||JSON.stringify(f.packageIds)!==JSON.stringify(draft.packageIds)||JSON.stringify(f.trackingNumbers)!==JSON.stringify(draft.link.trackingNumbers)||f.packageCount!==draft.link.packageCount||draft.handoff&&(draft.handoff.requestId!==f.requestId||draft.handoff.at!==f.at||draft.handoff.staff!==f.staff))bad();}
    }
    for(const record of forwarded)if(!drafts.has(record.forwarding.id)||!drafts.get(record.forwarding.id).packageIds.includes(record.id))bad();checkFinancialLinks(reader,{current:true});return true;
  }catch(error){if(error?.name==='RegisterError'||error?.code==='MAIL_EXTRAS_LINK_INVALID')throw error;bad();}
}
