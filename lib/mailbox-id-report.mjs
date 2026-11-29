const DAY=86400000;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const MAILBOX_ID_FILTERS=['attention','all','expired','due_soon','missing','no_expiry','unchecked'];
export const MAILBOX_ID_REPORT_NOTICE='Administrative reminder only. Saved dates and checklist entries do not verify identity, document validity or USPS/CMRA compliance. Review the actual documents and current requirements. Nothing is sent to the customer.';
export class MailboxIdReportError extends Error{constructor(code,message,status=400){super(message);this.name='MailboxIdReportError';this.code=code;this.status=status;}}
export const idReportFail=(code,message,status)=>{throw new MailboxIdReportError(code,message,status);};
function calendarDate(value,label,{optional=false}={}){
  if(optional&&(value===undefined||value===null||value===''))return '';
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'0001-01-01'||!Number.isFinite(Date.parse(value+'T00:00:00Z'))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)idReportFail('MAILBOX_ID_DATE_INVALID',`Choose a real calendar date for ${label}.`);
  return value;
}
function plain(value,max,label){if(value===undefined||value===null)return '';if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f-\u009f<>]/.test(value))idReportFail('MAILBOX_ID_SOURCE_INVALID',`The saved ${label} needs owner review.`,409);return value;}
export function mailboxIdToday(now=Date.now(),timeZone='America/Los_Angeles'){
  if(!Number.isSafeInteger(now)||now<0)idReportFail('MAILBOX_ID_DATE_INVALID','The local counter date needs review.');
  try{const parts=new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);return ['year','month','day'].map(key=>parts.find(p=>p.type===key).value).join('-');}catch{idReportFail('MAILBOX_ID_TIMEZONE_INVALID','Review the store time zone before checking document dates.',409);}
}
export function normalizeMailboxIdFilters(input={},business={},now=Date.now()){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['asOf','daysAhead','includeClosed','filter'].includes(key)))idReportFail('MAILBOX_ID_FILTER_INVALID','Choose the report date, days ahead and review group.');
  const timeZone=business.origin?.timeZone||'America/Los_Angeles',today=mailboxIdToday(now,timeZone),asOf=calendarDate(input.asOf||today,'the report');
  if(asOf<'2000-01-01'||asOf>'2199-12-31')idReportFail('MAILBOX_ID_DATE_INVALID','Choose a report date between 2000 and 2199.');
  const daysAhead=input.daysAhead===undefined?30:input.daysAhead;
  if(!Number.isSafeInteger(daysAhead)||daysAhead<0||daysAhead>365||input.includeClosed!==undefined&&typeof input.includeClosed!=='boolean'||!MAILBOX_ID_FILTERS.includes(input.filter||'attention'))idReportFail('MAILBOX_ID_FILTER_INVALID','Choose 0–365 days ahead and a listed review group.');
  return {asOf,daysAhead,throughDate:new Date(Date.parse(asOf+'T00:00:00Z')+daysAhead*DAY).toISOString().slice(0,10),includeClosed:input.includeClosed===true,filter:input.filter||'attention',timeZone,today};
}
function idStatus(identity,key,asOf,throughDate,reviewed){
  const expiryDate=calendarDate(identity[key+'Expiry'],key==='primary'?'the primary ID':'the address ID',{optional:true}),noExpiry=identity[key+'NoExpiry']===true,conflicting=!!expiryDate&&noExpiry;
  const dateStatus=conflicting?'unchecked':noExpiry?'no_expiry':!expiryDate?'missing':expiryDate<asOf?'expired':expiryDate<=throughDate?'due_soon':'current';
  return {expiryDate,noExpiry,dateStatus,unchecked:!reviewed||conflicting,daysRemaining:expiryDate?Math.round((Date.parse(expiryDate+'T00:00:00Z')-Date.parse(asOf+'T00:00:00Z'))/DAY):null,...(conflicting?{note:'Both an expiry date and no expiration are recorded. Review the saved choices.'}:{})};
}
export function buildMailboxIdReport({mailServices,business={},filters={},now=Date.now()}={}){
  const options=normalizeMailboxIdFilters(filters,business,now);
  if(!mailServices||!Array.isArray(mailServices.leases)||!Array.isArray(mailServices.mailboxes)||mailServices.leases.length>5000||mailServices.mailboxes.length>5000)idReportFail('MAILBOX_ID_SOURCE_INVALID','The saved mailbox records need owner review.',409);
  const boxes=new Map(mailServices.mailboxes.map(box=>[box.id,box])),counts={leases:0,ids:0,attention:0,expired:0,due_soon:0,missing:0,no_expiry:0,unchecked:0,current:0,closed:0},all=[];
  for(const lease of mailServices.leases){
    if(!['active','pending_payment','closed'].includes(lease.status)||!UUID.test(lease.id||'')||!UUID.test(lease.mailboxId||''))idReportFail('MAILBOX_ID_SOURCE_INVALID','A saved rental identity needs owner review.',409);
    if(lease.status==='closed'&&!options.includeClosed)continue;
    const box=boxes.get(lease.mailboxId);if(!box)idReportFail('MAILBOX_ID_SOURCE_INVALID','A saved rental is missing its mailbox. Review the original records.',409);
    const identity=lease.identity||{},reviewed=identity.reviewConfirmed===true&&!!identity.form1583Reference&&!!identity.form1583Date;
    const row={leaseId:lease.id,mailboxId:lease.mailboxId,mailboxNumber:plain(box.number,40,'mailbox number'),leaseStatus:lease.status,boxActive:box.active!==false,customer:{name:plain(lease.customer?.name,100,'customer name'),phone:plain(lease.customer?.phone,30,'customer phone'),email:plain(lease.customer?.email,150,'customer email')},rentalEndDate:calendarDate(lease.endDate,'the rental end',{optional:true}),reviewed,primary:idStatus(identity,'primary',options.asOf,options.throughDate,reviewed),address:idStatus(identity,'secondary',options.asOf,options.throughDate,reviewed)};
    counts.leases++;counts.ids+=2;if(lease.status==='closed')counts.closed++;
    for(const id of [row.primary,row.address]){counts[id.dateStatus]++;if(id.unchecked&&id.dateStatus!=='unchecked')counts.unchecked++;if(id.unchecked||['expired','due_soon','missing'].includes(id.dateStatus))counts.attention++;}
    all.push(row);
  }
  const matches=row=>options.filter==='all'||[row.primary,row.address].some(id=>options.filter==='attention'?id.unchecked||['expired','due_soon','missing'].includes(id.dateStatus):options.filter==='unchecked'?id.unchecked:id.dateStatus===options.filter);
  const rows=all.filter(matches).sort((a,b)=>a.mailboxNumber.localeCompare(b.mailboxNumber,undefined,{numeric:true})||a.customer.name.localeCompare(b.customer.name)||a.leaseId.localeCompare(b.leaseId));
  return {options,counts,rows,shownLeases:rows.length,notice:MAILBOX_ID_REPORT_NOTICE};
}
export const mailboxIdStatusLabel=id=>({expired:'Expired',due_soon:'Due soon',missing:'Date missing',no_expiry:'No expiration recorded',unchecked:'Choices need review',current:'Date is later'}[id.dateStatus]||'Needs review');
const csvCell=value=>{let text=String(value??'');if(/^[\s]*[=+\-@]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};
export function mailboxIdReportCsv(report){
  const lines=[['Report date','Through date','Mailbox','Customer','Phone','Email','Rental status','Rental end','ID role','Expiry date','Date status','Checklist reviewed','Review note','Lease reference']];
  for(const row of report.rows)for(const [key,label]of [['primary','Primary photo ID'],['address','Address ID']]){const id=row[key];lines.push([report.options.asOf,report.options.throughDate,row.mailboxNumber,row.customer.name,row.customer.phone,row.customer.email,row.leaseStatus,row.rentalEndDate,label,id.expiryDate,mailboxIdStatusLabel(id),id.unchecked?'Not reviewed':'Recorded as reviewed',id.note||'',row.leaseId]);}
  return '\uFEFF'+lines.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}

export function summarizeCmraReadiness(report){
  const rows=report?.rows||[];
  let readyLeases=0,needsReviewLeases=0,expiredIdLeases=0;
  for(const row of rows){
    const hasExpired=row.primary?.dateStatus==='expired'||row.address?.dateStatus==='expired';
    const hasIssue=!row.reviewed||hasExpired||row.primary?.dateStatus==='missing'||row.address?.dateStatus==='missing'||row.primary?.unchecked||row.address?.unchecked;
    if(hasExpired)expiredIdLeases++;
    if(hasIssue)needsReviewLeases++;
    else readyLeases++;
  }
  return {totalLeases:rows.length,readyLeases,needsReviewLeases,expiredIdLeases};
}

export function cmraQuarterlyRosterCsv({mailServices,business={},asOf,daysAhead=30,includeClosed=false,now=Date.now()}={}){
  const report=buildMailboxIdReport({mailServices,business,filters:{...(asOf?{asOf}:{}),daysAhead,includeClosed,filter:'all'},now});
  const leaseMap=new Map((mailServices?.leases||[]).map(l=>[l.id,l]));
  const cmraName=plain(business.businessName||'ShipSimple',100,'business name');
  const lines=[[
    'CMRA Name','Report Date','PMB Number','Rental Status','Primary Holder Name','Phone','Email',
    'Form 1583 Reference','Form 1583 Date','Primary Photo ID Expiry','Primary ID Status',
    'Address ID Expiry','Address ID Status','Checklist Reviewed','Compliance Readiness','Rental End Date','Lease ID',
  ]];
  for(const row of report.rows){
    const lease=leaseMap.get(row.leaseId);
    const id=lease?.identity||{};
    const hasExpired=row.primary.dateStatus==='expired'||row.address.dateStatus==='expired';
    const ready=row.reviewed&&!hasExpired&&row.primary.dateStatus!=='missing'&&row.address.dateStatus!=='missing'&&!row.primary.unchecked&&!row.address.unchecked;
    const readiness=hasExpired?'Action required: Expired ID':ready?'Ready':'Needs 1583 / ID review';
    lines.push([
      cmraName,
      report.options.asOf,
      row.mailboxNumber,
      row.leaseStatus,
      row.customer.name,
      row.customer.phone,
      row.customer.email,
      plain(id.form1583Reference,80,'Form 1583 reference'),
      calendarDate(id.form1583Date,'Form 1583 date',{optional:true}),
      row.primary.expiryDate||(row.primary.noExpiry?'No expiration':''),
      mailboxIdStatusLabel(row.primary),
      row.address.expiryDate||(row.address.noExpiry?'No expiration':''),
      mailboxIdStatusLabel(row.address),
      row.reviewed?'Yes':'No',
      readiness,
      row.rentalEndDate,
      row.leaseId,
    ]);
  }
  return {
    filename:`ShipSimple-CMRA-quarterly-roster-${report.options.asOf}.csv`,
    csvText:'\uFEFF'+lines.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n',
    summary:summarizeCmraReadiness(report),
    notice:MAILBOX_ID_REPORT_NOTICE,
  };
}
