import {normalizeContentsScreening} from '../dist/contents-safety-core.mjs';
import {validatePackage,parseMoneyToCents} from '../dist/quote-core.mjs';
import {getShipmentPackages} from './packages.mjs';
import {normalizeSender} from '../dist/sender-core.mjs';
import {normalizeInternationalCustoms} from '../dist/customs-core.mjs';
import {normalizePackagingDetails} from '../dist/packaging-core.mjs';

export class ValidationError extends Error {
  constructor(errors){super('Check the highlighted shipping details.');this.name='ValidationError';this.status=400;this.code='INVALID_SHIPMENT';this.errors=errors;}
}
const clean=(value,max=100)=>typeof value==='string'?value.trim().slice(0,max):'';
const country=value=>/^[A-Z]{2}$/.test(value||'')?value:'';
const goodText=value=>!/[\u0000-\u001f\u007f<>]/.test(value);

export function validateSettings(input){
  const errors={}; const o=input?.origin||{};
  const street=clean(o.streetLines?.[0],100),unit=clean(o.streetLines?.[1],100);
  const origin={streetLines:[street,unit].filter(Boolean),city:clean(o.city,80),state:clean(o.state,30).toUpperCase(),postalCode:clean(o.postalCode,10),countryCode:'US',timeZone:clean(o.timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone,80)};
  if(o.contact)origin.contact={name:clean(o.contact.name,70),company:clean(o.contact.company,70),phone:clean(o.contact.phone,25),email:clean(o.contact.email,100)};
  if(origin.contact&&Object.values(origin.contact).some(value=>!goodText(value)))errors.originContact='Enter plain-text sender contact details.';
  try{new Intl.DateTimeFormat('en-US',{timeZone:origin.timeZone}).format();}catch{errors.timeZone='Choose the store time zone.';}
  if(!street||!goodText(street))errors.originStreet='Enter the store street address.';
  if(!goodText(unit))errors.originStreetUnit='Enter the suite or unit in plain text.';
  if(!origin.city||!goodText(origin.city))errors.originCity='Enter the store city.';
  if(!/^[A-Z]{2}$/.test(origin.state))errors.originState='Enter the two-letter store state code.';
  if(!/^\d{5}(-\d{4})?$/.test(origin.postalCode))errors.originZip='Enter the store ZIP code.';
  const markup=clean(String(input?.markupPercent??''),12), flat=clean(String(input?.flatFee??''),15);
  const basis=parseMoneyToCents(markup),fee=parseMoneyToCents(flat);
  if(basis===null||basis>100000)errors.markupPercent='Use a markup from 0 to 1,000%, with up to two decimals.';
  if(fee===null||fee>10000000)errors.flatFee='Enter a handling fee from $0.00 to $100,000.00.';
  if(Object.keys(errors).length)throw new ValidationError(errors);
  return {origin,markupPercent:String(basis/100),flatFee:`${Math.floor(fee/100)}.${String(fee%100).padStart(2,'0')}`,businessName:clean(input.businessName,100),pickupMethod:input.pickupMethod==='scheduled'?'scheduled':'dropoff',configured:true};
}

export function normalizeShipment(input,settings,today){
  if(!settings?.configured)throw new ValidationError({setup:'Finish Store setup before finding automatic rates.'});
  const p=input&&typeof input==='object'?input:{};
  const sender=normalizeSender(p.sender,{allowIncomplete:true});
  const basic=validatePackage({...p,origin:settings.origin.postalCode},today);
  const errors={...basic.errors};
  const destination={streetLines:[clean(p.destinationStreet,100),clean(p.destinationStreet2,100)].filter(Boolean),city:clean(p.destinationCity,80),state:clean(p.destinationState,30).toUpperCase(),postalCode:clean(p.destination,20),countryCode:country(p.country),residential:p.addressType==='residential'};
  if(p.recipientContact!==undefined){
    const c=p.recipientContact;
    if(!c||typeof c!=='object'||Array.isArray(c))errors['counter-recipient-name']='Enter the recipient name and phone number.';
    else{
      const contact={};
      for(const[key,max]of [['name',70],['company',70],['phone',25],['email',100]]){const value=c[key]??'';if(typeof value!=='string'||value.length>max||!goodText(value))errors['counter-recipient-'+key]='Use plain-text recipient contact details.';contact[key]=clean(value,max);}
      if(contact.name.length<2)errors['counter-recipient-name']='Enter the recipient name before finding automatic prices.';
      if(contact.phone.replace(/\D/g,'').length<8)errors['counter-recipient-phone']='Enter the recipient phone number, including the area code.';
      if(contact.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email))errors['counter-recipient-email']='Enter a valid recipient email address.';
      destination.contact=contact;
    }
  }
  if(!destination.city||!goodText(destination.city))errors.destinationCity='Enter the destination city for accurate carrier rates.';
  if(['US','CA'].includes(destination.countryCode)&&!(/^[A-Z]{2}$/).test(destination.state))errors.destinationState='Enter the two-letter state or province code.';
  if(destination.streetLines.some(s=>!goodText(s)))errors.destinationStreet='Enter a plain-text street address.';
  const uspsOnly=p.packagingDetails?.version===1&&p.packagingDetails.packages?.length===1&&(p.packagingDetails.packages[0]?.carrier==='usps'||p.packagingDetails.packages[0]?.uspsMailing)&&(!p.packages||p.packages.length<=1);
  if(p.addressType==='poBox'&&!uspsOnly)errors.addressType='Use the USPS website for PO Box shipments; automatic PO Box rates are not enabled.';
  if(p.packaging!=='own')errors.packaging='Automatic comparison uses your own box. Use carrier websites for carrier-supplied packaging.';
  const signature=['none','signature','adult'].includes(p.signature)?p.signature:null;
  if(!signature)errors.signature='Choose a signature option.';
  let declaredValueCents=null;
  if(p.declaredValue!==''&&p.declaredValue!==undefined){declaredValueCents=parseMoneyToCents(p.declaredValue);if(declaredValueCents===null||declaredValueCents>10000000)errors.declaredValue='Use a declared value up to $100,000.00 with no more than two decimals.';}
  const intl=p.country!=='US';
  const kind=p.contentsKind==='documents'?'documents':'goods';
  const contents={description:clean(p.contents,200),valueCents:parseMoneyToCents(p.customsValue||'0'),kind,countryOfManufacture:country(p.manufactureCountry)};
  if(intl&&p.customs?.version!==2){
    if(p.customsConfirmed!==true)errors.customs='Confirm customs details and who pays import duties and taxes.';
    if(!contents.description||!goodText(contents.description))errors.contents='Describe the contents for the international rate request.';
    if(contents.valueCents===null||(kind==='goods'&&contents.valueCents<=0)||contents.valueCents>10000000)errors.customsValue='Enter the actual customs value of the goods in USD, up to $100,000.00.';
    if(kind==='goods'&&!contents.countryOfManufacture)errors.manufactureCountry='Choose where the goods were manufactured.';
  }
  if(Object.keys(errors).length)throw new ValidationError(errors);
  // Do not understate packed weight when converting ounces to decimal pounds.
  let packagingChoices;try{packagingChoices=normalizePackagingDetails(p.packagingDetails,p.packages?.length>1?p.packages.length:1);}catch(error){throw new ValidationError({packaging:error.message});}
  // Postal letter boundaries use the entered ounce weight exactly; old parcel rounding stays unchanged.
  const pounds=packagingChoices[0]?.kind==='postal'?(Number(p.weightLb||0)*16+Number(p.weightOz||0))/16:Math.ceil((Number(p.weightLb||0)+Number(p.weightOz||0)/16)*10000)/10000;
  const shipment={shipDate:p.shipDate,origin:structuredClone(settings.origin),destination,weight:{pounds},dimensions:{length:Number(p.length),width:Number(p.width),height:Number(p.height),unit:'IN'},packaging:'CUSTOM',declaredValueCents,signature,contents,dutiesPayer:'recipient',pickupMethod:settings.pickupMethod||'dropoff'};
  if(p.contentsScreening!==undefined){try{shipment.contentsScreening=normalizeContentsScreening(p.contentsScreening);}catch(error){throw new ValidationError(error.errors||{contentsScreening:error.message});}}
  if(packagingChoices[0])shipment.packagingChoice=packagingChoices[0];
  if(sender)shipment.sender=sender;
  if(p.packages?.length>1){
    shipment.packages=p.packages.map((box,index)=>({sequenceNumber:index+1,weight:{pounds:packagingChoices[index]?.kind==='postal'?(Number(box.weightLb||0)*16+Number(box.weightOz||0))/16:Math.ceil((Number(box.weightLb||0)+Number(box.weightOz||0)/16)*10000)/10000},dimensions:{length:Number(box.length),width:Number(box.width),height:Number(box.height),unit:'IN'},declaredValueCents:box.declaredValue===''||box.declaredValue===undefined?null:parseMoneyToCents(box.declaredValue),...(packagingChoices[index]?{packagingChoice:packagingChoices[index]}:{})}));
    try{getShipmentPackages(shipment);}catch{throw new ValidationError({packages:'Check every box. Each declared value must be no more than $100,000.00.'});}
  }
  if(intl&&p.customs?.version===2){try{shipment.customs=normalizeInternationalCustoms(p.customs,getShipmentPackages(shipment));}catch(error){throw new ValidationError(error.errors||{customs:error.message});}const items=shipment.customs.boxes.flatMap(box=>box.items);shipment.contents={description:items.map(item=>item.description).join('; ').slice(0,200)||'Documents only',valueCents:shipment.customs.valueCents,kind:shipment.customs.reason==='DOCUMENTS'?'documents':'goods',countryOfManufacture:items[0]?.countryOfManufacture||''};}
  return shipment;
}
