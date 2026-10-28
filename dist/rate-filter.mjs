// Only carrier-supplied estimates participate in a speed filter.
export function filterCarrierRates(quotes,{carrier='all',sort='price',maxDays=0}={}){
  const days=quote=>Number.isSafeInteger(quote.deliveryDays)&&quote.deliveryDays>0&&quote.deliveryDays<=365?quote.deliveryDays:null;
  return [...quotes].filter(quote=>(carrier==='all'||quote.carrier===carrier)&&(!maxDays||days(quote)!==null&&days(quote)<=maxDays)).sort((a,b)=>(sort==='fastest'?(days(a)??Infinity)-(days(b)??Infinity):0)||a.totalCents-b.totalCents||String(a.serviceName).localeCompare(String(b.serviceName))||String(a.id).localeCompare(String(b.id)));
}
