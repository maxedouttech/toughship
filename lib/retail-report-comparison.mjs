import {createHash} from 'node:crypto';
import {buildRetailReportReader} from './retail-report-reader.mjs';
import {RetailReportError,RETAIL_REPORT_MAX_CSV_BYTES} from './retail-reports.mjs';
import {accountingCsvRow,accountingMoney} from './accounting-export-format.mjs';

export const RETAIL_COMPARISON_PATH='/api/register/retail-reports/comparison';
export const RETAIL_COMPARISON_LIMITS=Object.freeze({jsonBytes:2*1024*1024,csvBytes:RETAIL_REPORT_MAX_CSV_BYTES});
export const COMPARISON_METRICS=Object.freeze(['salesCount','refundCount','unitsSold','unitsRefunded','netUnits','grossBeforeDiscountCents','discountCents','refundDiscountCents','netDiscountCents','soldSubtotalCents','refundedSubtotalCents','netSalesCents','soldTaxCents','refundedTaxCents','netTaxCents','collectedCents','refundedCents','netCollectedCents']);
const PERCENT_METRICS=Object.freeze(['netSalesCents','netTaxCents','netCollectedCents']);
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fail=(code,message,status=400)=>{throw new RetailReportError(code,message,status);};
const large=()=>fail('RETAIL_COMPARISON_TOO_LARGE','This comparison exceeds its supported view. Original records were kept. Open an ordinary report for one period.',413);
const changed=()=>fail('RETAIL_COMPARISON_CHANGED','The source or store calendar changed. View the comparison again before downloading.',409);
const source=()=>fail('RETAIL_COMPARISON_SOURCE_REQUIRED','This comparison needs its complete original receipt reader. Nothing was substituted.',503);
const bytes=value=>Buffer.byteLength(JSON.stringify(value));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const sync=work=>{const value=work();if(value===false||value?.then){value?.catch?.(()=>{});changed();}};
const integer=value=>{if(!Number.isSafeInteger(value))fail('RETAIL_COMPARISON_SOURCE_INVALID','An original report amount needs review.',409);return value;};
const signed=value=>{if(value>BigInt(Number.MAX_SAFE_INTEGER)||value<BigInt(Number.MIN_SAFE_INTEGER))large();return Number(value);};
const calendarDate=(instant,timeZone)=>{try{if(!Number.isSafeInteger(instant)||instant<0)source();const p=new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(instant);return ['year','month','day'].map(k=>p.find(v=>v.type===k).value).join('-');}catch(error){if(error instanceof RetailReportError)throw error;fail('RETAIL_REPORT_TIME_ZONE','Review the store time zone before comparing periods.',409);}};
// Arithmetic here is on ISO calendar labels, never elapsed transaction hours.
const shift=(day,amount)=>{const n=new Date(day+'T12:00:00Z');n.setUTCDate(n.getUTCDate()+amount);const value=n.toISOString().slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'1970-01-01')fail('RETAIL_COMPARISON_DATE_RANGE','There is no supported earlier calendar period for this date.',400);return value;};
export function retailComparisonPeriods({days=7,capturedAt=Date.now(),timeZone='America/Los_Angeles'}={}){
 if(![1,7,30].includes(days))fail('RETAIL_COMPARISON_FILTER','Choose 1, 7 or 30 completed days.');
 const today=calendarDate(capturedAt,timeZone),to=shift(today,-1),from=shift(to,1-days),priorTo=shift(from,-1),priorFrom=shift(priorTo,1-days);
 return {today,days,current:{from,to,complete:true},prior:{from:priorFrom,to:priorTo,complete:true}};
}
export function retailComparisonChange(current,prior){
 const deltaCents=signed(BigInt(integer(current))-BigInt(integer(prior)));let percentBasisPoints=null,percentReason=prior===0?'zero_baseline':prior<0?'negative_baseline':null;
 if(prior>0){const n=BigInt(deltaCents),absolute=(n<0n?-n:n)*10000n,d=BigInt(prior),rounded=absolute/d+(absolute%d*2n>=d?1n:0n),value=n<0n?-rounded:rounded;if(value>BigInt(Number.MAX_SAFE_INTEGER)||value<BigInt(Number.MIN_SAFE_INTEGER))percentReason='percentage_too_large';else percentBasisPoints=Number(value);}
 return {deltaCents,percentBasisPoints,percentReason};
}
function query(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['days','stationId','format','captureFingerprint'].includes(k)))fail('RETAIL_COMPARISON_FILTER','Use only the comparison choices shown on screen.');
 if(input.days!==undefined&&typeof input.days!=='string')fail('RETAIL_COMPARISON_FILTER','Choose the completed-day preset shown on screen.');
 const days=input.days===undefined?7:Number(input.days);if(input.days!==undefined&&!['1','7','30'].includes(input.days)||![1,7,30].includes(days))fail('RETAIL_COMPARISON_FILTER','Choose 1, 7 or 30 completed days.');
 const stationId=input.stationId??'all';if(typeof stationId!=='string'||!['all','current','unassigned'].includes(stationId)&&!UUID.test(stationId))fail('RETAIL_COMPARISON_FILTER','Choose an original register from the list.');
 if(input.format!==undefined&&!['json','csv'].includes(input.format))fail('RETAIL_COMPARISON_FILTER','Choose the on-screen comparison or its CSV.');
 if(input.captureFingerprint!==undefined&&!/^[a-f0-9]{64}$/.test(input.captureFingerprint))fail('RETAIL_COMPARISON_FILTER','View this comparison again before downloading.');
 return {days,stationId,format:input.format||'json',captureFingerprint:input.captureFingerprint};
}
const metrics=row=>Object.fromEntries(COMPARISON_METRICS.map(k=>[k,integer(row[k])]));
const zero=()=>Object.fromEntries(COMPARISON_METRICS.map(k=>[k,0]));
const differences=(a,b)=>Object.fromEntries(COMPARISON_METRICS.map(k=>{const change=retailComparisonChange(a[k],b[k]);return [k,k.endsWith('Cents')?change:{delta:change.deltaCents,percentBasisPoints:change.percentBasisPoints,percentReason:change.percentReason}];}));
function daily(report,period,days){
 if(report.hasMore||report.rowCount!==report.rows.length||report.rowCount>days)source();const map=new Map();
 for(const row of report.rows){if(row.date<period.from||row.date>period.to||map.has(row.date))source();map.set(row.date,metrics(row));}
 return Array.from({length:days},(_,index)=>{const date=shift(period.from,index);return {date,...(map.get(date)||zero())};});
}
function csv(result,limit){
 const columns=['row_type','current_from','current_through','previous_from','previous_through','store_time_zone','register_id','day_number','current_date','previous_date'];
 for(const k of COMPARISON_METRICS){const name=k.replace(/Cents$/,'Usd').replace(/[A-Z]/g,c=>'_'+c.toLowerCase());columns.push('current_'+name,'previous_'+name,'change_'+name);}for(const k of PERCENT_METRICS)columns.push('change_'+k.replace(/Cents$/,'').replace(/[A-Z]/g,c=>'_'+c.toLowerCase())+'_percent');
 const chunks=[Buffer.from('\uFEFF')];let used=chunks[0].length;const append=row=>{const chunk=accountingCsvRow(row);used+=chunk.length;if(used>limit)large();chunks.push(chunk);};append(columns);
 const appendValues=(kind,index,current,prior,change)=>{const row=[kind,result.current.from,result.current.to,result.prior.from,result.prior.to,result.timeZone,result.filters.stationId,index,current.date||'',prior.date||''];for(const k of COMPARISON_METRICS){const values=[current[k],prior[k],change[k].deltaCents??change[k].delta];row.push(...values.map(v=>k.endsWith('Cents')?accountingMoney(v):String(v)));}for(const k of PERCENT_METRICS)row.push(change[k].percentBasisPoints===null?'':accountingMoney(change[k].percentBasisPoints));append(row);};
 appendValues('TOTAL','',result.current.summary,result.prior.summary,result.changes);for(const row of result.rows)appendValues('DAY',row.day,row.current,row.prior,row.changes);return Buffer.concat(chunks,used).toString('utf8');
}
/** One purpose-specific paired report. No financial state reconstruction/costs. */
export async function buildRetailComparisonReader(reader,input={},options={}){
 if(reader?.protocol!==1||typeof reader.token!=='string'||!/^[a-f0-9]{64}$/.test(reader.token)||!['has','checkAccess','checkCurrent'].every(k=>typeof reader[k]==='function')||typeof options.authorizeNow!=='function'||typeof options.settingsFingerprint!=='string'||!/^[a-f0-9]{64}$/.test(options.settingsFingerprint))source();
 const bounds={...RETAIL_COMPARISON_LIMITS};for(const[k,v]of Object.entries(options.limits||{})){if(!(k in bounds)||!Number.isSafeInteger(v)||v<1||v>bounds[k])throw TypeError('Comparison test limits may only reduce the existing bounds.');bounds[k]=v;}
 const check=()=>{sync(options.authorizeNow);reader.checkAccess();return true;};check();const parsed=query(input),timeZone=options.timeZone||'America/Los_Angeles',capturedAt=options.capturedAt??Date.now(),periods=retailComparisonPeriods({days:parsed.days,capturedAt,timeZone});
 for(const map of ['sales','refunds']){check();if(!await reader.has(map))source();check();}
 const fold=period=>buildRetailReportReader(reader,{kind:'daily',from:period.from,to:period.to,stationId:parsed.stationId,limit:'500'},{...options,capturedAt,timeZone});
 const current=await fold(periods.current);check();reader.checkCurrent();const prior=await fold(periods.prior);check();reader.checkCurrent();
 if(current.filters.stationId!==prior.filters.stationId||JSON.stringify(current.stations)!==JSON.stringify(prior.stations))changed();
 const currentDays=daily(current,periods.current,parsed.days),priorDays=daily(prior,periods.prior,parsed.days),currentSummary=metrics(current.summary),priorSummary=metrics(prior.summary);
 for(const k of COMPARISON_METRICS){if(signed(currentDays.reduce((n,row)=>n+BigInt(row[k]),0n))!==currentSummary[k]||signed(priorDays.reduce((n,row)=>n+BigInt(row[k]),0n))!==priorSummary[k])source();}
 const rows=currentDays.map((row,index)=>({day:index+1,current:row,prior:priorDays[index],changes:differences(row,priorDays[index])})),filters={days:parsed.days,stationId:current.filters.stationId};
 // Precise capture time is display-only. Calendar/head/data/settings bind reuse.
 const captureFingerprint=hash({version:1,head:reader.token,settings:options.settingsFingerprint??null,timeZone,today:periods.today,filters,current:current.captureFingerprint,prior:prior.captureFingerprint,periods:{current:periods.current,prior:periods.prior}});
 if(parsed.captureFingerprint&&parsed.captureFingerprint!==captureFingerprint)changed();if(parsed.format==='csv'&&!parsed.captureFingerprint)fail('RETAIL_COMPARISON_REVIEW_REQUIRED','View the comparison first, then download its spreadsheet.',409);
 const result={version:1,kind:'comparison',capturedAt,today:periods.today,timeZone,businessName:options.businessName||'ShipSimple',periodMode:'completed_calendar_days',filters,stations:current.stations,current:{...periods.current,summary:currentSummary},prior:{...periods.prior,summary:priorSummary},changes:differences(currentSummary,priorSummary),rows,costBasis:'not_reported',captureFingerprint,notices:['Only saved paid receipts and recorded refunds are included. Unfinished sales are excluded.','Refunds use their own recorded date and register, even when the original sale was earlier.','These are equal calendar spans, not adjusted for opening hours, holidays or changes in the business. Today is incomplete and excluded.','Sales are before tax; tax and money collected remain separate. This comparison does not calculate profit or historical stock.']};
 if(bytes(result)>bounds.jsonBytes)large();if(parsed.format==='csv'){check();result.csv=csv(result,bounds.csvBytes);result.filename=`ShipSimple-comparison-${periods.current.from}-to-${periods.current.to}.csv`;}
 check();reader.checkCurrent();return result;
}
