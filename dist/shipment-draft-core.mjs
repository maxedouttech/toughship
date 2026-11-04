import {normalizeInternationalCustoms} from './customs-core.mjs';
// Editable typing only. This schema is shared by the browser and protected
// draft store; it cannot carry a quote, permission, payment or label action.
export const SHIPMENT_DRAFT_FIELDS=Object.freeze({destination:30,country:2,shipDate:10,addressType:30,packaging:40,contents:200,signature:40,destinationStreet:100,destinationStreet2:100,destinationCity:80,destinationState:80,contentsKind:30,customsValue:32,manufactureCountry:2,ticketNumber:64,rateMode:20});
export const SHIPMENT_DRAFT_BOX_FIELDS=Object.freeze(['weightLb','weightOz','length','width','height','declaredValue']);
const CARRIERS=['dhl','fedex','ups','usps'],CATEGORIES=['batteries','liquids-aerosols','chemicals-fuel','dry-ice','food-plants-animals','medicine-biological','regulated-goods'];
const KINDS=['box','envelope','pouch','irregular',...CARRIERS,'usps-parcel','usps-letter','usps-flat','usps-letter-postage','usps-flat-postage'];
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
const fail=()=>{throw Object.assign(new Error('This shipment draft contains unsupported details. Your earlier saved work has been kept.'),{code:'DRAFT_DATA_INVALID',status:400});};
const keys=(value,allowed)=>{if(!object(value)||Object.keys(value).some(key=>!allowed.includes(key)))fail();};
const text=(value,max)=>{if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f]/.test(value))fail();return value;};
const strings=(value,fields,extra=[])=>{keys(value,[...Object.keys(fields),...extra]);return Object.fromEntries(Object.entries(fields).map(([key,max])=>[key,text(value[key]===undefined?'':value[key],max)]));};
const list=(value,max,min=0)=>{if(!Array.isArray(value)||value.length<min||value.length>max)fail();return value;};
export function validateShipmentDraftData(value){
 keys(value,['version','fields','packages','sender','recipientContact','customs','contentsScreening','packagingDetails','packing','manualPrices','unitNotes','pendingSavedShipmentId']);if(value.version!==1)fail();
 if(value.pendingSavedShipmentId!==undefined&&(typeof value.pendingSavedShipmentId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value.pendingSavedShipmentId)))fail();
 const fields=strings(value.fields===undefined?{}:value.fields,SHIPMENT_DRAFT_FIELDS),packages=list(value.packages,20,1).map(box=>strings(box,Object.fromEntries(SHIPMENT_DRAFT_BOX_FIELDS.map(key=>[key,32]))));
 let sender;if(value.sender!==undefined){keys(value.sender,['name','phone','address']);keys(value.sender.address,['streetLines','city','state','postalCode','countryCode']);const address=value.sender.address,streetLines=list(address.streetLines,2).map(line=>text(line,100));sender={...strings(value.sender,{name:70,phone:25},['address']),address:{streetLines:[streetLines[0]||'',streetLines[1]||''],...strings(address,{city:80,state:80,postalCode:30,countryCode:2},['streetLines'])}};}
 // Sender/contact wrappers have their own nested field allowlists.
 if(sender){sender.name=text(value.sender.name??'',70);sender.phone=text(value.sender.phone??'',25);}
 const recipientContact=strings(value.recipientContact===undefined?{}:value.recipientContact,{name:70,phone:25,company:70,email:100});
 const unitNotes=strings(value.unitNotes===undefined?{}:value.unitNotes,{sender:100,recipient:100});
 let customs;if(value.customs!==undefined){const input=value.customs;keys(input,['version','reason','signer','exportStatement','invoiceNumber','boxes']);if(input.version!==1||!['','SALE','GIFT','RETURN','SAMPLE','DOCUMENTS'].includes(input.reason))fail();const boxes=list(input.boxes,20).map(box=>{keys(box,['items']);return {items:list(box.items,20).map(item=>strings(item,{description:100,quantity:32,unitValue:32,unitWeightOunces:32,hsCode:30,countryOfManufacture:2}))};});customs={version:1,...strings(input,{reason:20,signer:70,exportStatement:100,invoiceNumber:30},['version','boxes']),boxes};}
 let contentsScreening;if(value.contentsScreening!==undefined){const input=value.contentsScreening;keys(input,['version','answer','categories']);if(input.version!==1||!['','review','unsure'].includes(input.answer)||!Array.isArray(input.categories)||input.categories.length>7||new Set(input.categories).size!==input.categories.length||input.categories.some(id=>!CATEGORIES.includes(id)))fail();contentsScreening={version:1,answer:input.answer,categories:[...input.categories]};}
 let packagingDetails;if(value.packagingDetails!==undefined){const input=value.packagingDetails;keys(input,['version','packages']);if(input.version!==1)fail();packagingDetails={version:1,packages:list(input.packages,20).map(item=>{keys(item,['kind','predefinedPackage','certifiedMail','electronicReturnReceipt']);if(!KINDS.includes(item.kind))fail();for(const key of ['certifiedMail','electronicReturnReceipt'])if(item[key]!==undefined&&typeof item[key]!=='boolean')fail();return {kind:item.kind,predefinedPackage:text(item.predefinedPackage===undefined?'':item.predefinedPackage,80),certifiedMail:item.certifiedMail===true,electronicReturnReceipt:item.electronicReturnReceipt===true};})};}
 const packing=list(value.packing===undefined?[]:value.packing,50).map(item=>{keys(item,['itemId','quantity']);if(typeof item.itemId!=='string'||!/^[a-z][a-z0-9-]{0,49}$/.test(item.itemId)||!Number.isInteger(item.quantity)||item.quantity<0||item.quantity>1000)fail();return {itemId:item.itemId,quantity:item.quantity};});if(new Set(packing.map(line=>line.itemId)).size!==packing.length)fail();
 const manualPrices=list(value.manualPrices===undefined?[]:value.manualPrices,4).map(item=>{keys(item,['carrier','price','service','basis']);if(!CARRIERS.includes(item.carrier)||!['account','retail','website'].includes(item.basis))fail();return {carrier:item.carrier,price:text(item.price,32),service:text(item.service,100),basis:item.basis};});if(new Set(manualPrices.map(item=>item.carrier)).size!==manualPrices.length)fail();
 return {version:1,fields,packages,...(sender?{sender}:{}),recipientContact,unitNotes,...(customs?{customs}:{}),...(contentsScreening?{contentsScreening}:{}),...(packagingDetails?{packagingDetails}:{}),packing,manualPrices,...(value.pendingSavedShipmentId?{pendingSavedShipmentId:value.pendingSavedShipmentId}:{})};
}
export function hasShipmentDraftWork(value){
 const data=validateShipmentDraftData(value),ignored=new Set(['country','shipDate','addressType','packaging','signature','contentsKind','manufactureCountry','rateMode']);
 return Boolean(Object.entries(data.fields).some(([key,v])=>!ignored.has(key)&&v.trim())||data.packages.some(box=>Object.values(box).some(v=>v.trim()))||!!data.sender&&(data.sender.name.trim()||data.sender.phone.trim()||data.sender.address.streetLines.some(v=>v.trim())||data.sender.address.city.trim()||data.sender.address.state.trim()||data.sender.address.postalCode.trim())||Object.values(data.recipientContact).some(v=>v.trim())||Object.values(data.unitNotes).some(v=>v.trim())||data.packing.some(line=>line.quantity>0)||data.manualPrices.some(q=>q.price.trim()||q.service.trim())||!!data.customs&&(data.customs.signer.trim()||data.customs.exportStatement.trim()||data.customs.invoiceNumber.trim()||data.customs.boxes.some(box=>box.items.some(item=>Object.entries(item).some(([key,v])=>key!=='quantity'&&v.trim())))));
}
/** A completed draft must point to the business record made from that typing.
 * Comparison is deliberately conservative: an unsupported historical shape
 * leaves the draft available instead of treating any shipment ID as proof. */
export function shipmentDraftMatchesSavedJob(value,job){
 try{
  const data=validateShipmentDraftData(value),s=job?.shipment;if(!object(s))return false;
  const clean=v=>typeof v==='string'?v.trim().normalize('NFC'):v===undefined||v===null?'':String(v),eq=(a,b)=>clean(a)===clean(b),same=(a,b,upper=false)=>upper?clean(a).toUpperCase()===clean(b).toUpperCase():eq(a,b);
  const address=(a,b)=>!!a&&!!b&&[0,1].every(i=>eq(a.streetLines?.[i],b.streetLines?.[i]))&&eq(a.city,b.city)&&same(a.state,b.state,true)&&eq(a.postalCode,b.postalCode)&&same(a.countryCode,b.countryCode,true);
  const sender=data.sender,typedSender=sender&&(sender.name.trim()||sender.phone.trim()||sender.address.streetLines.some(v=>v.trim())||sender.address.city.trim()||sender.address.state.trim()||sender.address.postalCode.trim());
  if(typedSender?(!s.sender||!eq(sender.name,s.sender.name)||!eq(sender.phone,s.sender.phone)||!address(sender.address,s.sender.address)):!!s.sender)return false;
  if(Object.values(data.unitNotes).some(v=>v.trim()))return false;
  const f=data.fields,canonical=object(s.destination),contact=canonical?s.destination.contact:job.recipientContact;
  if(Object.keys(data.recipientContact).some(key=>!eq(data.recipientContact[key],contact?.[key])))return false;
  if(f.ticketNumber.trim()&&!eq(f.ticketNumber,job.ticketNumber))return false;
  const packing=lines=>{if(!Array.isArray(lines))return null;const result=new Map();for(const line of lines){if(typeof line?.itemId!=='string'||!Number.isInteger(line.quantity)||line.quantity<1)return null;result.set(line.itemId,(result.get(line.itemId)||0)+line.quantity);}return JSON.stringify([...result].sort(([a],[b])=>a.localeCompare(b)));};
  if(packing(data.packing.filter(line=>line.quantity>0))!==packing(job.packingLines||[]))return false;
  if(data.contentsScreening&&(data.contentsScreening.answer||data.contentsScreening.categories.length)){const screening=s.contentsScreening;if(!screening||!eq(data.contentsScreening.answer,screening.answer)||JSON.stringify([...data.contentsScreening.categories].sort())!==JSON.stringify([...(screening.categories||[])].sort()))return false;}
  if(!eq(f.shipDate,s.shipDate)||!eq(f.signature,s.signature))return false;
  const pieces=Array.isArray(s.packages)?s.packages:[s];if(pieces.length!==data.packages.length)return false;
  const money=v=>{const raw=clean(v);if(raw==='')return null;if(!/^\d+(?:\.\d{1,2})?$/.test(raw))return NaN;const[a,b='']=raw.split('.');return Number(a)*100+Number(b.padEnd(2,'0'));};
  const number=v=>{const raw=clean(v);return /^\d+(?:\.\d*)?$/.test(raw)?Number(raw):NaN;};
  if(canonical){
   if(!address({streetLines:[f.destinationStreet,f.destinationStreet2],city:f.destinationCity,state:f.destinationState,postalCode:f.destination,countryCode:f.country},s.destination)||s.destination.residential!==(f.addressType==='residential'))return false;
   for(let i=0;i<pieces.length;i++){const a=data.packages[i],b=pieces[i],raw=(number(a.weightLb||'0')+number(a.weightOz||'0')/16),weight=Math.ceil(raw*10000)/10000;if(!Number.isFinite(weight)||Math.abs(weight-b.weight?.pounds)>0.0000001||['length','width','height'].some(k=>number(a[k])!==b.dimensions?.[k])||money(a.declaredValue)!==(b.declaredValueCents??null))return false;}
   let expectedContents={description:f.contents,kind:f.contentsKind,valueCents:money(f.customsValue||'0'),countryOfManufacture:f.manufactureCountry};
   if(s.customs?.version===2){
    if(!data.customs)return false;
    // These flags exist only in a local comparison input. They are never
    // returned, saved in the draft, restored to controls or used for a request.
    const customs=normalizeInternationalCustoms({...data.customs,version:2,confirmed:true,exportConfirmed:true,dutiesPayer:'recipient',boxes:data.customs.boxes.map((box,index)=>({sequenceNumber:index+1,items:box.items}))},pieces),stable=value=>JSON.stringify(Array.isArray(value)?value.map(item=>JSON.parse(stable(item))):object(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,JSON.parse(stable(value[key]))])):value);
    if(stable(customs)!==stable(s.customs))return false;const items=customs.boxes.flatMap(box=>box.items);expectedContents={description:items.map(item=>item.description).join('; ').slice(0,200)||'Documents only',valueCents:customs.valueCents,kind:customs.reason==='DOCUMENTS'?'documents':'goods',countryOfManufacture:items[0]?.countryOfManufacture||''};
   }else if(data.customs?.boxes.some(box=>box.items.some(item=>item.description.trim())))return false;
   if(!eq(expectedContents.description,s.contents?.description)||!eq(expectedContents.kind,s.contents?.kind)||expectedContents.valueCents!==(s.contents?.valueCents??0)||!same(expectedContents.countryOfManufacture,s.contents?.countryOfManufacture,true))return false;
   for(let i=0;i<pieces.length;i++){
    const requested=data.packagingDetails?.packages[i]||{kind:'box'},choice=pieces[i].packagingChoice;
    const kind=choice?.kind==='carrier'?choice.carrier:choice?.kind==='postal'?choice.predefinedPackage==='Parcel'?'usps-parcel':choice.predefinedPackage==='Letter'?'usps-letter'+(choice.postageOnly?'-postage':''):'usps-flat'+(choice.postageOnly?'-postage':''):choice?.kind||'box';
    if(requested.kind!==kind||['fedex','ups','usps','dhl'].includes(kind)&&!eq(requested.predefinedPackage,choice?.predefinedPackage)||(requested.certifiedMail===true)!==(choice?.uspsMailing?.certifiedMail===true)||(requested.electronicReturnReceipt===true)!==(choice?.uspsMailing?.electronicReturnReceipt===true))return false;
   }
  }else{
   for(const key of ['destination','country','addressType','packaging','contents','destinationStreet','destinationStreet2','destinationCity','destinationState','contentsKind','customsValue','manufactureCountry'])if(!eq(f[key],s[key]))return false;
   for(let i=0;i<pieces.length;i++)for(const key of SHIPMENT_DRAFT_BOX_FIELDS)if(!eq(data.packages[i][key],pieces[i][key]))return false;
   if(data.customs&&(data.customs.reason||data.customs.signer.trim()||data.customs.exportStatement.trim()||data.customs.invoiceNumber.trim()||data.customs.boxes.some(box=>box.items.some(item=>Object.entries(item).some(([key,v])=>key!=='quantity'&&v.trim())))))return false;
   const choices=s.packagingDetails?.packages||[];if(data.packagingDetails)for(let i=0;i<data.packages.length;i++){const requested=data.packagingDetails.packages[i]||{kind:'box'},choice=choices[i],kind=choice?.kind==='carrier'?choice.carrier:choice?.kind||'box';if(requested.kind!==kind||['fedex','ups','usps','dhl'].includes(kind)&&!eq(requested.predefinedPackage,choice?.predefinedPackage)||(requested.certifiedMail===true)!==(choice?.uspsMailing?.certifiedMail===true)||(requested.electronicReturnReceipt===true)!==(choice?.uspsMailing?.electronicReturnReceipt===true))return false;}
  }
  return true;
 }catch{return false;}
}
