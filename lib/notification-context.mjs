// Canonical server-side source projection. Never include carrier keys or label/PDF bytes.
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const copy=value=>value===undefined?undefined:structuredClone(value);
export function notificationShipmentView(job){
  if(!job||job.kind==='untracked_postage')return null;
  return {id:job.id,status:job.status,carrier:job.carrier,serviceName:job.serviceName,createdAt:job.createdAt,updatedAt:job.updatedAt,trackingNumber:job.trackingNumber||null,recipientContact:copy(job.recipientContact||job.shipment?.destination?.contact||{}),shipment:{carrierOptions:{provider:job.shipment?.carrierOptions?.provider},destination:{contact:copy(job.shipment?.destination?.contact||{})}},packages:(job.packages||[]).map(row=>({sequenceNumber:row.sequenceNumber,trackingNumber:row.trackingNumber}))};
}
export function createNotificationSources({getBusiness,getRegister,getAccounts,getMail,getShipments,getTracking}={}){
  return async function getSources({sourceRefs=[],trackingFor=[],parties=[],discovery=false,kind='',query=''}={}){
    const register=await getRegister(),accounts=await getAccounts(),mail=await getMail(),jobs=await getShipments(),ids=new Set();
    for(const ref of sourceRefs.slice(0,100))if(ref?.kind==='delivery'&&UUID.test(ref.id||''))ids.add(ref.id);
    const trackingIds=[];for(const value of trackingFor.slice(0,100)){const id=typeof value==='string'?value:value?.id||value?.shipmentId;if(UUID.test(id||'')){ids.add(id);if(!trackingIds.includes(id))trackingIds.push(id);}}
    if(discovery&&(!kind||kind==='delivery')){const search=String(query||'').slice(0,100).trim().toLowerCase();const index=await jobs.listAll();for(const row of index.filter(row=>!search||[row.id,row.trackingNumber,row.carrier,row.serviceName].filter(Boolean).join(' ').toLowerCase().includes(search)).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,100))ids.add(row.id);}
    const shipments=[];for(const id of ids){const view=notificationShipmentView(await jobs.get(id));if(view)shipments.push(view);}
    const eligibleTracking=new Set(shipments.map(row=>row.id)),trackingSnapshots=[];for(const id of trackingIds){if(!eligibleTracking.has(id))continue;try{const tracking=await getTracking(id);trackingSnapshots.push({...tracking,shipmentId:id});}catch{/* Missing/disabled carrier verification never becomes a made-up delivery event. */}}
    const financial=register.read(),billing=accounts.read(),custody=mail.snapshot(),refs=new Map(),people=new Map();
    for(const ref of sourceRefs.slice(0,2000))if(UUID.test(ref?.id||'')){if(!refs.has(ref.kind))refs.set(ref.kind,new Set());refs.get(ref.kind).add(ref.id);}
    for(const ref of parties.slice(0,2000))if(UUID.test(ref?.id||'')){if(!people.has(ref.kind))people.set(ref.kind,new Set());people.get(ref.kind).add(ref.id);}
    // Retain every original spelling for a selected folded reference. The
    // single-source builder must see a case twin instead of adopting its peer.
    const referenced=(type,id)=>refs.get(type)?.has(id)||['receipt','invoice','package','renewal'].includes(type)&&typeof id==='string'&&refs.get(type)?.has(id.toLowerCase()),person=(type,id)=>people.get(type)?.has(id),automatic=parties.length>0;
    const choose=(rows,type,related,title,at)=>{const exact=rows.filter(row=>referenced(type,row.id)||related(row));if(discovery&&(!kind||kind===type)){const search=String(query||'').slice(0,100).trim().toLowerCase();const candidates=rows.filter(row=>(!automatic||related(row))&&(!search||(row.id+' '+title(row)).toLowerCase().includes(search))).sort((a,b)=>(Number(at(b))||Date.parse(at(b))||0)-(Number(at(a))||Date.parse(at(a))||0)).slice(0,automatic?2000:100);for(const row of candidates)if(!exact.some(current=>current.id===row.id))exact.push(row);}return exact;};
    const invoices=choose(billing.invoices||[],'invoice',row=>person('account_customer',row.customerId),row=>row.number+' '+row.customer?.name,row=>row.createdAt),invoiceIds=new Set(invoices.map(row=>row.id));
    const packages=choose(custody.packages||[],'package',row=>person('package',row.id)||person('lease',row.leaseId),row=>row.trackingNumber+' '+row.customerName,row=>row.receivedAt),packageLeaseIds=new Set(packages.map(row=>row.leaseId));
    const leases=choose(custody.leases||[],'renewal',row=>person('lease',row.id)||packageLeaseIds.has(row.id),row=>row.customer?.name+' '+(custody.mailboxes||[]).find(box=>box.id===row.mailboxId)?.number,row=>row.createdAt),leaseIds=new Set(leases.map(row=>row.id)),mailboxIds=new Set(leases.map(row=>row.mailboxId));
    const charges=(custody.charges||[]).filter(row=>leaseIds.has(row.recordId)||packages.some(p=>p.id===row.recordId)),paidMailSales=new Set(charges.map(row=>row.saleId));
    const sales=choose(Object.values(financial.sales||{}),'receipt',row=>person('receipt',row.id)||paidMailSales.has(row.id)||row.lines?.some(line=>invoiceIds.has(line.sourceInvoiceId)),row=>row.receiptNumber,row=>row.createdAt),saleIds=new Set(sales.map(row=>row.id)),customerIds=new Set(invoices.map(row=>row.customerId));
    return {business:copy(getBusiness()),registerState:{sales:Object.fromEntries(sales.map(row=>[row.id,row])),refunds:Object.fromEntries(Object.values(financial.refunds||{}).filter(row=>saleIds.has(row.saleId)).map(row=>[row.id,row]))},customerAccounts:{customers:(billing.customers||[]).filter(row=>customerIds.has(row.id)||person('account_customer',row.id)),invoices,charges:(billing.charges||[]).filter(row=>invoiceIds.has(row.invoiceId))},mailServices:{packages,leases,mailboxes:(custody.mailboxes||[]).filter(row=>mailboxIds.has(row.id)),charges},shipments,trackingSnapshots};
  };
}
