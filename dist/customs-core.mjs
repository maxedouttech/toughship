// Itemized customs belongs to the quote and to each actual box.
import {parseMoneyToCents} from './quote-core.mjs';
export class CustomsError extends Error{constructor(message,field='customs'){super(message);this.name='CustomsError';this.code='CUSTOMS_REQUIRED';this.status=400;this.errors={[field]:message};}}
const fail=message=>{throw new CustomsError(message);};
const plain=(value,max,required=false)=>{if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f<>]/.test(value)||required&&!value.trim())fail('Use plain text for customs details and complete every required field.');return value.trim();};
const integer=(value,min,max)=>{if(!Number.isSafeInteger(value)||value<min||value>max)fail('Check the quantities, values and net weights in every box.');return value;};
function mills(value){if(typeof value!=='string'||!/^\d+(?:\.\d{1,3})?$/.test(value.trim()))fail('Enter each item’s net weight in ounces, with no more than three decimals.');const [whole,fraction='']=value.trim().split('.');return integer(Number(whole)*1000+Number(fraction.padEnd(3,'0')),1,160000000);}
export function normalizeInternationalCustoms(input,pieces){
  if(!input||input.version!==2||input.confirmed!==true||input.exportConfirmed!==true||input.dutiesPayer!=='recipient')fail('Check the customs details and applicable export statement with the shipper. The recipient must agree to pay import duties and taxes.');
  const reason=['SALE','GIFT','RETURN','SAMPLE','DOCUMENTS'].includes(input.reason)?input.reason:null;if(!reason)fail('Choose the reason for this international shipment.');
  const signer=plain(input.signer,70,true),exportStatement=plain(input.exportStatement,100,true),invoiceNumber=plain(input.invoiceNumber??'',30);
  if(signer.length<2||exportStatement.length<6)fail('Enter the shipper’s full customs signer name and actual applicable export filing or exemption statement. Ask a manager if unsure.');
  if(!Array.isArray(pieces)||!pieces.length||!Array.isArray(input.boxes)||input.boxes.length!==pieces.length)fail('List the contents of every box separately before finding international prices.');
  let valueCents=0,itemCount=0;
  const boxes=input.boxes.map((box,index)=>{
    if(box?.sequenceNumber!==index+1||!Array.isArray(box.items)||box.items.length>20||reason!=='DOCUMENTS'&&!box.items.length||reason==='DOCUMENTS'&&box.items.length)fail('Goods need itemized entries for every box. Choose Documents only only when all boxes contain documents without goods.');
    let netWeight=0;
    const items=box.items.map(raw=>{
      if(++itemCount>100)fail('Use no more than 100 customs entries across the shipment.');
      const description=plain(raw.description,70,true),hsCode=plain(raw.hsCode,14,true).replace(/[. ]/g,''),countryOfManufacture=plain(raw.countryOfManufacture,2,true).toUpperCase(),quantity=integer(Number(raw.quantity),1,9999);
      if(!/^\d{6,10}$/.test(hsCode)||!(/^[A-Z]{2}$/).test(countryOfManufacture))fail('Enter a checked 6–10 digit HS code and two-letter manufacture country for every item.');
      const unitValueCents=raw.unitValueCents===undefined?parseMoneyToCents(raw.unitValue):raw.unitValueCents,unitWeightMilliOunces=raw.unitWeightMilliOunces===undefined?mills(raw.unitWeightOunces):raw.unitWeightMilliOunces;
      integer(unitValueCents,1,10000000);integer(unitWeightMilliOunces,1,160000000);integer(quantity*unitValueCents,1,10000000);integer(quantity*unitWeightMilliOunces,1,160000000);
      valueCents+=quantity*unitValueCents;netWeight+=quantity*unitWeightMilliOunces;
      return {description,hsCode,countryOfManufacture,quantity,unitValueCents,unitWeightMilliOunces};
    });
    if(netWeight>Math.floor(pieces[index].weight.pounds*16000+0.00001))fail(`Box ${index+1}: item net weights exceed its packed weight. Check the actual measurements.`);
    return {sequenceNumber:index+1,items};
  });
  integer(valueCents,reason==='DOCUMENTS'?0:1,10000000);
  return {version:2,reason,signer,exportStatement,invoiceNumber,confirmed:true,exportConfirmed:true,dutiesPayer:'recipient',boxes,valueCents};
}
export function easyPostCustomsInfo(customs,box){return {contents_type:{SALE:'merchandise',GIFT:'gift',RETURN:'returned_goods',SAMPLE:'sample',DOCUMENTS:'documents'}[customs.reason],customs_certify:true,customs_signer:customs.signer,eel_pfc:customs.exportStatement,non_delivery_option:'return',restriction_type:'none',customs_items:box.items.map(item=>({description:item.description,hs_tariff_number:item.hsCode,origin_country:item.countryOfManufacture,quantity:item.quantity,value:(item.unitValueCents*item.quantity/100).toFixed(2),weight:item.unitWeightMilliOunces*item.quantity/1000,currency:'USD'}))};}
