const SERVICES={
  dhl:/\bDHL\s+EXPRESS\s+(?:WORLDWIDE|12:00|9:00|10:30|ENVELOPE|DOMESTIC|EASY)(?:\s+(?:DOC|NON[- ]?DOC|IMPORT|EXPORT))?\b|\bEXPRESS\s+(?:WORLDWIDE|12:00|9:00|10:30)\b/ig,
  fedex:/\bFedEx\s+(?:International\s+(?:Priority(?:\s+Express)?|Economy|First|Connect\s+Plus)|First\s+Overnight|Priority\s+Overnight|Standard\s+Overnight|2Day(?:\s+A\.?M\.?)?|Express\s+Saver|Home\s+Delivery|Ground(?:\s+Economy)?|One\s+Rate)\b/ig,
  ups:/\bUPS\s+(?:Next\s+Day\s+Air(?:\s+(?:Early|Saver))?|2nd\s+Day\s+Air(?:\s+A\.?M\.?)?|3\s+Day\s+Select|Ground(?:\s+Saver)?|Worldwide\s+(?:Express(?:\s+Plus)?|Saver|Expedited)|Standard)\b/ig,
  usps:/\b(?:USPS\s+)?(?:Ground\s+Advantage(?:\s+Cubic)?|Priority\s+Mail(?:\s+Express)?(?:\s+International)?(?:\s+Cubic)?|First[- ]Class\s+Package\s+International(?:\s+Service)?|Media\s+Mail|Library\s+Mail)\b/ig
};
export function carrierForUrl(value){let url;try{url=new URL(value);}catch{return null;}if(url.protocol!=='https:'||url.username||url.password||url.port&&url.port!=='443')return null;const hosts={dhl:['mydhl.express.dhl'],fedex:['www.fedex.com'],ups:['www.ups.com','wwwapps.ups.com'],usps:['cns.usps.com','cnsb.usps.com']};for(const[id,list]of Object.entries(hosts))if(list.includes(url.hostname))return id;return null;}
/** Explicit USD only. Ambiguous multi-price cards remain manual instead of guessing. */
export function parseRateBlocks(blocks,carrier){
  if(!SERVICES[carrier]||!Array.isArray(blocks))return [];
  const found=[],seen=new Set();
  for(const raw of blocks.slice(0,250)){
    if(typeof raw!=='string'||raw.length>1600)continue;
    const evidenceText=raw.replace(/[®™]/g,'').replace(/\s+/g,' ').trim();
    if(!evidenceText||/\b(?:CAD|AUD|NZD|HKD|SGD|MXN|EUR|GBP|Canadian\s+dollars|Australian\s+dollars)\b|[€£]/i.test(evidenceText))continue;
    const names=[...evidenceText.matchAll(new RegExp(SERVICES[carrier].source,'ig'))].map(match=>match[0].trim());const uniqueNames=[...new Set(names.map(value=>value.toLowerCase()))];if(uniqueNames.length!==1)continue;
    const prices=[...evidenceText.matchAll(/(?:\bUSD\s*\$?\s*|\bUS\$\s*)(\d{1,7}(?:,\d{3})*\.\d{2})\b|\$?\s*(\d{1,7}(?:,\d{3})*\.\d{2})\s*USD\b/gi)].map(match=>(match[1]||match[2]).replaceAll(',',''));
    const amounts=[...new Set(prices)];if(amounts.length!==1||Number(amounts[0])<=0||Number(amounts[0])>1000000)continue;
    // A second currency-style price could be a base, surcharge or discounted rate.
    const allPrices=[...evidenceText.matchAll(/(?:\$|\bUSD\s*)\s*(\d{1,7}(?:,\d{3})*\.\d{2})\b/gi)].map(match=>match[1].replaceAll(',',''));
    if(allPrices.some(value=>value!==amounts[0]))continue;
    const key=uniqueNames[0]+':'+amounts[0];if(seen.has(key))continue;seen.add(key);
    found.push({serviceName:names[0].slice(0,100),baseAmountUSD:amounts[0],evidenceText:evidenceText.slice(0,1000)});if(found.length===20)break;
  }
  return found;
}
