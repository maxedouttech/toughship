// Read-only shortcuts to the same counter searches used by each existing tool.
import {privateViewIdentity} from './private-view-scope.mjs';
export const FIND_LIMIT=8;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const text=(v,max=180)=>typeof v==='string'?v.slice(0,max):'';
const join=(...parts)=>parts.filter(Boolean).join(' · ');
const currency=n=>Number.isSafeInteger(n)&&n>=0?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100):'';
export function findQuery(value){
 if(typeof value==='string'&&/[\u0000-\u001f\u007f]/.test(value))return {valid:false,query:'',message:'Use a name or reference without hidden control characters.'};
 const query=typeof value==='string'?value.trim().replace(/\s+/g,' '):'';
 if(query.length>100||/[\u0000-\u001f\u007f]/.test(query))return {valid:false,query:'',message:'Use a name or reference up to 100 characters.'};
 return {valid:query.length>=2||/^\d$/.test(query),query,message:query?'Type at least two characters, or a mailbox number.':'Type a name, phone, receipt, tracking or mailbox number.'};
}
export function findSources(query){
 const q=findQuery(query);if(!q.valid)return [];
 const encoded=encodeURIComponent(q.query);
 return [
  {key:'receipts',title:'Sales receipts',path:'/api/register/sales?query='+encoded,method:'GET'},
  {key:'shipments',title:'Shipping labels',path:'/api/shipments?query='+encoded+'&limit=8&offset=0',method:'GET'},
  {key:'operations',title:'Returns & drop-offs',path:'/api/operations/search',method:'POST',payload:{query:q.query,includeClosed:true}},
  {key:'packages',title:'Packages held here',path:'/api/mail-services/search',method:'POST',payload:{query:q.query,view:'packages',includeClosed:true}},
  {key:'mailboxes',title:'Mailboxes',path:'/api/mail-services/search',method:'POST',payload:{query:q.query,view:'mailboxes',includeClosed:true}},
  {key:'customers',title:'Customer accounts',path:'/api/customer-accounts?query='+encoded+'&view=customers',method:'GET'},
  {key:'recipients',title:'Saved recipients',path:'/api/counter/suggest',method:'POST',payload:{query:q.query,source:'local'}}
 ];
}
export function findRows(key,data={}){
 let source=[];
 if(key==='receipts')source=(data.sales||[]).map(r=>({kind:'receipt',id:r.id,title:text(r.receiptNumber)||'Saved receipt',detail:join(currency(r.totalCents),text(r.stationName)),reference:text(r.receiptNumber)}));
 else if(key==='shipments')source=(data.shipments||[]).map(r=>({kind:'shipment',id:r.id,title:join(text(r.carrier).toUpperCase(),text(r.serviceName))||'Saved shipment',detail:join(r.recipientName?'To '+text(r.recipientName):'',r.senderName?'From '+text(r.senderName):''),reference:(r.trackingNumbers||[]).map(v=>text(v,80)).slice(0,3).join(' · ')||text(r.trackingNumber)||text(r.receiptNumber)||text(r.ticketNumber),status:text(r.status)}));
 else if(key==='operations')source=(data.records||[]).map(r=>{const count=Number.isSafeInteger(r.packageCount)&&r.packageCount>0?r.packageCount:1;return {kind:'operation',id:r.id,title:text(r.customerName)||(r.returnDetails?'Customer return':'Prepaid drop-off'),detail:join(text(r.carrier).toUpperCase(),String(count)+' box'+(count===1?'':'es')),reference:Array.isArray(r.trackingNumbers)?r.trackingNumbers.map(v=>text(v,80)).slice(0,3).join(' · '):text(r.ticketNumber),status:text(r.status)};});
 else if(key==='packages')source=(data.records||[]).map(r=>({kind:'package',id:r.id,title:text(r.customerName)||'Held package',detail:join(text(r.carrier).toUpperCase(),text(r.shelf)),reference:text(r.trackingNumber),status:text(r.status)}));
 else if(key==='mailboxes')source=(data.records||[]).map(r=>({kind:r.mailboxId?'lease':'mailbox',id:r.id,title:text(r.number)||text(r.mailboxNumber)?'Mailbox '+(text(r.number)||text(r.mailboxNumber)):'Previous mailbox rental',detail:join(text(r.customerName)||text(r.customer?.name),text(r.size)),reference:text(r.endDate)?'Renewal date '+text(r.endDate):'',leaseId:r.mailboxId?r.id:r.leaseId,status:text(r.occupancy)||text(r.status)}));
 else if(key==='customers')source=(data.customers||[]).map(r=>({kind:'customer',id:r.id,title:text(r.name)||text(r.company)||'Saved customer',detail:join(text(r.company),text(r.phone)),reference:text(r.email),status:r.active===false?'archived':''}));
 else if(key==='recipients')source=(data.contacts||[]).map(r=>({kind:'recipient',id:r.id,title:text(r.name)||text(r.company)||'Saved recipient',detail:join(text(r.phone),text(r.address?.city),text(r.address?.postalCode)),reference:text(r.email)}));
 const seen=new Set(),rows=[];
 for(const row of source){if(!UUID.test(row.id||'')||seen.has(row.kind+':'+row.id))continue;seen.add(row.kind+':'+row.id);if(row.leaseId&&!UUID.test(row.leaseId))delete row.leaseId;rows.push(row);if(rows.length===FIND_LIMIT)break;}
 const total=Number.isSafeInteger(data.totalMatches)?data.totalMatches:Number.isSafeInteger(data.total)?data.total:source.length;
 const explicitCount=Number.isSafeInteger(data.totalMatches)||Number.isSafeInteger(data.total);
 return {rows,more:data.hasMore===true||total>rows.length||(!explicitCount&&data.hasMore!==false&&source.length>=FIND_LIMIT),returned:source.length};
}
export function findViewer(state,flags={},now=Date.now()){
 const staff=state?.staff,current=staff?.current;
 const blocked=!state||flags.offline||flags.entryRequired||staff?.signInRequired||!current||!Number.isFinite(current.expiresAt)||current.expiresAt<=now;
 return {allowed:!blocked,key:blocked?'locked':privateViewIdentity(state)};
}
