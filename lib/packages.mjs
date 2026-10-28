import {CarrierError} from './carriers/common.mjs';
export {MAX_PACKAGES} from '../dist/quote-core.mjs';
import {MAX_PACKAGES} from '../dist/quote-core.mjs';
import {normalizePackagingChoice} from '../dist/packaging-core.mjs';
const fail=()=>{throw new CarrierError('INVALID_SHIPMENT',`Check the actual weight, dimensions and declared value of every box. Use no more than ${MAX_PACKAGES} boxes for one recipient.`);};
/** Canonical carrier pieces; legacy one-box records remain readable unchanged. */
export function getShipmentPackages(shipment){
  if(!shipment||typeof shipment!=='object')fail();
  const values=shipment.packages===undefined?[shipment]:shipment.packages;
  if(!Array.isArray(values)||!values.length||values.length>MAX_PACKAGES)fail();
  if(shipment.packageCount!==undefined&&shipment.packageCount!==values.length)fail();
  return values.map((box,index)=>{
    if(!box||typeof box!=='object'||Array.isArray(box)||box.sequenceNumber!==undefined&&box.sequenceNumber!==index+1)fail();
    const dimensions=box.dimensions,weight=box.weight,declaredValueCents=box.declaredValueCents??null;
    if(dimensions?.unit!=='IN'||![weight?.pounds,dimensions.length,dimensions.width,dimensions.height].every(x=>typeof x==='number'&&Number.isFinite(x)&&x>0)||weight.pounds>10000||[dimensions.length,dimensions.width,dimensions.height].some(x=>x>1000)||declaredValueCents!==null&&(!Number.isSafeInteger(declaredValueCents)||declaredValueCents<0||declaredValueCents>10000000))fail();
    let packagingChoice;try{packagingChoice=normalizePackagingChoice(box.packagingChoice);}catch(error){throw new CarrierError('PACKAGING_REQUIRED',error.message);}
    if(index===0&&shipment.packages!==undefined&&shipment.packagingChoice!==undefined&&JSON.stringify(packagingChoice)!==JSON.stringify(normalizePackagingChoice(shipment.packagingChoice)))throw new CarrierError('PACKAGING_REQUIRED','The first package’s packing choice changed. Review every package and find fresh prices.');
    return {sequenceNumber:index+1,weight:{pounds:weight.pounds},dimensions:{length:dimensions.length,width:dimensions.width,height:dimensions.height,unit:'IN'},declaredValueCents,...(packagingChoice?{packagingChoice}:{})};
  });
}
export function assertLegacyPackaging(shipment){if(getShipmentPackages(shipment).some(piece=>piece.packagingChoice))throw new CarrierError('PACKAGING_REQUIRES_EASYPOST','This packing choice needs the connected EasyPost FedEx / UPS workflow or the carrier website. The direct carrier adapter cannot preserve it.');}
export function totalPackageWeight(shipment){
  // Add integer ten-thousandths; binary addition must not invent another unit.
  const units=getShipmentPackages(shipment).reduce((sum,box)=>{
    const[mantissa,exponent='0']=String(box.weight.pounds).toLowerCase().split('e'),fraction=mantissa.split('.')[1]||'',digits=BigInt(mantissa.replace('.','')),shift=4+Number(exponent)-fraction.length;
    const scale=10n**BigInt(Math.abs(shift));return sum+(shift>=0?digits*scale:(digits+scale-1n)/scale);
  },0n);
  return Number(units)/10000;
}
export function totalPackageValue(shipment){const pieces=getShipmentPackages(shipment);return pieces.every(x=>x.declaredValueCents===null)?null:pieces.reduce((sum,box)=>sum+(box.declaredValueCents||0),0);}
