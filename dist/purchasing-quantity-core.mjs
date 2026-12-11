// A new count describes everything that arrived. Legacy usable quantities are
// interpreted only by the original API path and are never silently converted.
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v),sha=/^[a-f0-9]{64}$/,uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fail=message=>{throw Error(message);},whole=(value,label,max=1000000)=>{if(!Number.isSafeInteger(value)||value<0||value>max)fail('Enter a whole number from 0 to '+max.toLocaleString('en-US')+' for '+label+'.');return value;};
export function purchasingCount(value){
 if(!object(value)||value.version!==1||Object.keys(value).some(key=>!['version','mode','arrivedUnits','damagedUnits','caseCode','caseCount','looseUnits','unitsPerCase','aliasId','resolutionFingerprint','usableUnits'].includes(key))||!['units','cases'].includes(value.mode))fail('Review this count using individual items or an approved case barcode.');
 const damagedUnits=whole(value.damagedUnits,'damaged individual items');let arrivedUnits,result;
 if(value.mode==='units'){
  if(['caseCode','caseCount','looseUnits','unitsPerCase','aliasId','resolutionFingerprint'].some(key=>value[key]!==undefined))fail('Individual-item counts cannot include a case multiplier.');arrivedUnits=whole(value.arrivedUnits,'all individual items that arrived');result={version:1,mode:'units',arrivedUnits,damagedUnits};
 }else{
  const caseCount=whole(value.caseCount,'full cases that arrived'),looseUnits=whole(value.looseUnits,'loose individual items'),unitsPerCase=whole(value.unitsPerCase,'individual items per approved case',1000);if(unitsPerCase<2||typeof value.caseCode!=='string'||value.caseCode.length>80||!/^[A-Za-z0-9 _.-]+$/.test(value.caseCode)||value.caseCode!==value.caseCode.trim()||!uuid.test(value.aliasId||'')||!sha.test(value.resolutionFingerprint||''))fail('Choose an approved case barcode for this product. Ask the owner to review its case quantity if it is missing.');const count=BigInt(caseCount)*BigInt(unitsPerCase)+BigInt(looseUnits);if(count>1000000n)fail('This delivery exceeds 1,000,000 individual items. Split it into smaller counted deliveries.');arrivedUnits=Number(count);if(value.arrivedUnits!==undefined&&value.arrivedUnits!==arrivedUnits)fail('The case calculation changed. Review the individual-item total.');result={version:1,mode:'cases',caseCode:value.caseCode,caseCount,looseUnits,unitsPerCase,aliasId:value.aliasId,resolutionFingerprint:value.resolutionFingerprint,arrivedUnits,damagedUnits};
 }
 if(damagedUnits>arrivedUnits)fail('Damaged items are part of the delivery. They cannot exceed all items that arrived.');const usableUnits=arrivedUnits-damagedUnits;if(value.usableUnits!==undefined&&value.usableUnits!==usableUnits)fail('Review the usable individual-item total after subtracting damage.');return {...result,usableUnits};
}
// A pending post or cancellation may already have reached the register.
// Until the receipt is settled, the number added is unknown, even for zero-cost items.
export function deliveryStockResult(status, usableUnits) {
  if (status === 'posted') return { confirmation: 'posted', addedUnits: usableUnits };
  if (status === 'cancelled') return { confirmation: 'cancelled', addedUnits: 0 };
  return { confirmation: 'pending', addedUnits: null };
}

function usableSummary(usableUnits, status) {
  if (status === 'preview') return usableUnits + ' to add';
  const result = deliveryStockResult(status, usableUnits);
  if (result.confirmation === 'pending') return usableUnits + ' usable · stock update pending';
  if (result.confirmation === 'cancelled') return usableUnits + ' not added';
  return result.addedUnits + ' added';
}

export function countSummary(value, { status = 'preview' } = {}) {
  const count = purchasingCount(value);
  return count.arrivedUnits + ' arrived · ' + count.damagedUnits + ' damaged · ' + usableSummary(count.usableUnits, status);
}

export function deliveryLineSummary(line, status) {
  if (line.quantityEvidence) return countSummary(line.quantityEvidence, { status });
  return usableSummary(line.quantity, status) + ' · ' + line.damagedQuantity + ' damaged, not added';
}
