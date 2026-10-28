import {CARRIER_PACKAGING} from './packaging-core.mjs';
import {presetPackingSnapshot} from './box-packing-core.mjs';
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const fail=()=>{throw Error('Review the actual scanned barcode, measured outside dimensions and exact approved carrier packaging in Store setup. A similar store box does not qualify.');};
export function normalizePresetCarrierPackaging(value){
  if(value===undefined||value===null)return undefined;
  if(!object(value)||Object.keys(value).some(key=>!['version','carrier','predefinedPackage','actualStockConfirmed'].includes(key))||value.version!==1||value.actualStockConfirmed!==true||!CARRIER_PACKAGING.some(row=>row.carrier===value.carrier&&row.code===value.predefinedPackage))fail();
  return {version:1,carrier:value.carrier,predefinedPackage:value.predefinedPackage,actualStockConfirmed:true};
}
export function validatePresetCarrierPackaging(preset){
  const alias=normalizePresetCarrierPackaging(preset.carrierPackaging),review=preset.carrierPackagingReview;
  if(!alias){if(review!==undefined||preset.carrierPackaging!==undefined)fail();return undefined;}
  if(JSON.stringify(alias)!==JSON.stringify(preset.carrierPackaging)||typeof preset.barcode!=='string'||!preset.barcode||preset.unit!=='IN'||!['length','width','height'].every(key=>typeof preset[key]==='number'&&Number.isFinite(preset[key])&&preset[key]>0&&preset[key]<=1000)||!object(review)||Object.keys(review).some(key=>!['version','carrier','predefinedPackage','barcode','length','width','height','unit','approvedAt'].includes(key))||review.version!==1||review.carrier!==alias.carrier||review.predefinedPackage!==alias.predefinedPackage||review.barcode!==preset.barcode||review.length!==preset.length||review.width!==preset.width||review.height!==preset.height||review.unit!=='IN'||!Number.isSafeInteger(review.approvedAt)||review.approvedAt<0)fail();
  return alias;
}
export const presetEditSnapshot=preset=>({id:preset.id,name:preset.name,length:preset.length,width:preset.width,height:preset.height,unit:preset.unit,barcode:preset.barcode||'',carrierPackaging:preset.carrierPackaging||null,carrierPackagingReview:preset.carrierPackagingReview||null,...presetPackingSnapshot(preset)});
export const presetCarrierPackagingLabel=preset=>CARRIER_PACKAGING.find(row=>row.carrier===preset.carrierPackaging?.carrier&&row.code===preset.carrierPackaging?.predefinedPackage)?.label||'';
