import {randomUUID} from 'node:crypto';
import {calculateQuote,parseMoneyToCents,formatMoney} from '../dist/quote-core.mjs';
import {validateSettings,normalizeShipment,ValidationError} from './shipment.mjs';
import {getRates as fedex} from './carriers/fedex.mjs';
import {getRates as ups} from './carriers/ups.mjs';
import {getRates as dhl} from './carriers/dhl.mjs';
import {getRates as usps} from './carriers/usps.mjs';

const IDS=['dhl','fedex','ups','usps'];
const NAMES={dhl:'DHL Express',fedex:'FedEx',ups:'UPS',usps:'USPS'};
const FIELDS={dhl:['username','password','accountNumber'],fedex:['clientId','clientSecret','accountNumber'],ups:['clientId','clientSecret','accountNumber'],usps:['clientId','clientSecret','accountNumber']};
const TTL=15*60*1000;
const MONEY_LIMIT=1000000000; // Fail closed on implausible retail parcel totals, not a carrier limit.
const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
function storeDate(timeZone,timestamp){const parts=new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(timestamp));const get=type=>parts.find(p=>p.type===type).value;return `${get('year')}-${get('month')}-${get('day')}`;}
function safeCredentials(id,input,previous={}){
  if(!input||typeof input!=='object')throw new ValidationError({credentials:'Enter the API credentials issued by this carrier.'});
  const result={environment:input.environment==='sandbox'?'sandbox':'production'};
  for(const field of FIELDS[id]){
    const raw=input[field];
    if(raw!==undefined&&(typeof raw!=='string'||raw.length>4096||/[\u0000-\u001f\u007f]/.test(raw)))throw new ValidationError({credentials:'Use the API credential exactly as issued, without line breaks.'});
    result[field]=typeof raw==='string'&&raw.trim()?raw.trim():previous[field]||'';
    if(!result[field]&&!(id==='usps'&&field==='accountNumber'))throw new ValidationError({credentials:'Complete all required API credential fields. Existing saved values may be left blank.'});
  }
  if(id==='usps'){result.pricingType=['COMMERCIAL','RETAIL','CONTRACT'].includes(input.pricingType)?input.pricingType:'COMMERCIAL';result.accountType=input.accountType==='EPS'?'EPS':'';}
  return result;
}

/** All real quotes originate here. No route buys labels, sends mail, or writes to a POS. */
export function createApi({store,security,fetchImpl=fetch,adapters={dhl,fedex,ups,usps},now=()=>Date.now()}){
  const quotes=new Map(), latestSearch=new Map(), connectionState=new Map();
  let inFlight=0,configRevision=0;
  const sessionKey=session=>session.id||session.csrfToken;
  const publicState=session=>{
    const data=store.read();
    return {app:'shipsimple',version:'1.0.0',csrfToken:session.csrfToken,manager:{configured:!!data.managerPinHash,unlocked:!!session.managerUnlocked},settings:data.settings,
      carriers:IDS.map(id=>({id,name:NAMES[id],configured:!!data.carriers?.[id]?.clientId||!!data.carriers?.[id]?.username,environment:data.carriers?.[id]?.environment||'production',pricingType:data.carriers?.[id]?.pricingType||null,...connectionState.get(id)}))};
  };
  const prune=()=>{for(const[id,q]of quotes)if(q.expiresAt<=now())quotes.delete(id);if(quotes.size>1000)quotes.clear();};
  return async function api(req,res,url,{session}){
    if(!url.pathname.startsWith('/api/'))return false;
    try{
      if(req.method==='GET'&&url.pathname==='/api/session'){send(res,200,publicState(session));return true;}
      if(req.method!=='POST'&&req.method!=='DELETE'){send(res,404,{error:'This action is not available.'});return true;}
      security.assertMutation(req,session);
      const payload=await security.readJson(req);
      if(url.pathname==='/api/setup'&&req.method==='POST'){
        const settings=validateSettings(payload.settings);
        await security.setupManager(payload.pin);await security.unlock(session,payload.pin);
        await store.update(data=>{data.settings=settings;});configRevision++;quotes.clear();
        send(res,200,publicState(session));return true;
      }
      if(url.pathname==='/api/unlock'&&req.method==='POST'){await security.unlock(session,payload.pin);send(res,200,publicState(session));return true;}
      if(url.pathname==='/api/lock'&&req.method==='POST'){security.lock(session);send(res,200,publicState(session));return true;}
      if(url.pathname==='/api/settings'&&req.method==='POST'){
        security.requireManager(session);const settings=validateSettings(payload);
        await store.update(data=>{data.settings=settings;});configRevision++;quotes.clear();send(res,200,publicState(session));return true;
      }
      const match=url.pathname.match(/^\/api\/carriers\/(dhl|fedex|ups|usps)$/);
      if(match){
        security.requireManager(session);const id=match[1];
        if(req.method==='DELETE'){await store.update(data=>{delete data.carriers[id];});configRevision++;connectionState.delete(id);quotes.clear();send(res,200,publicState(session));return true;}
        const credentials=safeCredentials(id,payload,store.read().carriers[id]);
        await store.update(data=>{data.carriers[id]=credentials;});configRevision++;quotes.clear();connectionState.delete(id);send(res,200,publicState(session));return true;
      }
      if(url.pathname==='/api/rates'&&req.method==='POST'){
        security.rateLimit(session,'rates',{limit:20,windowMs:60000});
        if(inFlight>=3){send(res,429,{error:'Other rate searches are finishing. Please try again in a moment.',code:'BUSY'});return true;}
        const data=store.read(),shipment=normalizeShipment(payload,data.settings,storeDate(data.settings.origin?.timeZone||'America/Los_Angeles',now())),fingerprint=JSON.stringify(data.settings);
        if(!IDS.some(id=>data.carriers[id])){send(res,409,{error:'Connect at least one carrier in Store setup to find automatic rates.',code:'NO_CARRIERS'});return true;}
        const requestId=randomUUID(),key=sessionKey(session),searchRevision=configRevision;latestSearch.set(key,requestId);prune();
        const createdAt=now(),expiresAt=createdAt+TTL,results=[],statuses=[];
        inFlight++;
        try{
          await Promise.all(IDS.map(async id=>{
            const credentials=data.carriers[id];
            if(!credentials){statuses.push({id,status:'not_configured',message:'Connect this carrier in Store setup.'});return;}
            try{
              const response=await adapters[id](shipment,credentials,{fetchImpl,timeoutMs:12000,now});
              const seen=new Set();let count=0;
              for(const rate of response.rates||[]){
                if(rate.carrier!==id||rate.currency!=='USD'||!Number.isSafeInteger(rate.baseCents)||rate.baseCents<=0||rate.baseCents>MONEY_LIMIT||!rate.serviceName||!rate.serviceCode)continue;
                const duplicate=`${rate.serviceCode}:${rate.baseCents}`;if(seen.has(duplicate))continue;seen.add(duplicate);
                const price=calculateQuote(rate.baseCents,data.settings.markupPercent,parseMoneyToCents(data.settings.flatFee));if(!price)continue;
                const quote={id:randomUUID(),carrier:id,serviceCode:String(rate.serviceCode).slice(0,100),serviceName:String(rate.serviceName).slice(0,150),...price,currency:'USD',deliveryDate:typeof rate.deliveryDate==='string'?rate.deliveryDate.slice(0,30):null,deliveryText:typeof rate.deliveryText==='string'?rate.deliveryText.slice(0,200):null,pricingBasis:['account','retail','commercial','contract'].includes(rate.pricingBasis)?rate.pricingBasis:'account',environment:credentials.environment,createdAt,expiresAt,warnings:[...new Set([...(rate.warnings||[]),...(response.warnings||[])])].filter(s=>typeof s==='string').map(s=>s.slice(0,400))};
                if(credentials.environment==='sandbox')quote.warnings.unshift('SANDBOX TEST RATE — do not charge a customer from this result.');
                if(shipment.destination.countryCode!=='US')quote.warnings.push('Import duties, taxes, customs brokerage and destination charges may be additional. Confirm them with the carrier.');
                results.push(quote);quotes.set(quote.id,{quote,session:key,requestId,fingerprint,expiresAt,shipment,configRevision:searchRevision});count++;
              }
              const state={lastSuccessAt:count?now():null,lastError:null};connectionState.set(id,state);
              statuses.push({id,status:count?'ready':'no_services',count,message:count?`${count} service${count===1?'':'s'} returned${credentials.environment==='sandbox'?' · sandbox':''}.`:'No supported USD services were returned for this shipment.'});
            }catch(error){
              const allowed=['AUTH_FAILED','RATE_LIMITED','TIMEOUT','NETWORK_ERROR','CARRIER_UNAVAILABLE','SHIPMENT_REJECTED','INVALID_RESPONSE','UNSUPPORTED_OPTION','UNSUPPORTED_OPTIONS','UNSUPPORTED_SHIPMENT','NO_RATES','ACCOUNT_RATE_UNAVAILABLE','ACCOUNT_RATES_UNAVAILABLE','OPTION_NOT_CONFIRMED','SETUP_REQUIRED','INVALID_CREDENTIALS'];
              const message=error?.name==='CarrierError'?String(error.message).slice(0,500):'This carrier could not return rates. Check the connection and shipment details, or use its website.';
              const code=allowed.includes(error?.code)?error.code:'CARRIER_ERROR';connectionState.set(id,{lastError:message,lastSuccessAt:connectionState.get(id)?.lastSuccessAt||null});statuses.push({id,status:'error',message,code});
            }
          }));
        }finally{inFlight--;}
        if(latestSearch.get(key)!==requestId||configRevision!==searchRevision){for(const[id,record]of quotes)if(record.requestId===requestId)quotes.delete(id);send(res,409,{error:'A newer search or store configuration replaced this result. Find fresh rates.',code:'SUPERSEDED'});return true;}
        results.sort((a,b)=>a.totalCents-b.totalCents||a.serviceName.localeCompare(b.serviceName));statuses.sort((a,b)=>IDS.indexOf(a.id)-IDS.indexOf(b.id));
        send(res,200,{requestId,createdAt,expiresAt,quotes:results,carriers:statuses,markupPercent:data.settings.markupPercent,flatFee:data.settings.flatFee});return true;
      }
      if(url.pathname==='/api/quote'&&req.method==='POST'){
        prune();const record=quotes.get(payload.id);const key=sessionKey(session);
        if(!record||record.session!==key||record.requestId!==latestSearch.get(key)||record.expiresAt<=now()||record.configRevision!==configRevision||record.fingerprint!==JSON.stringify(store.read().settings)){send(res,409,{error:'This price is no longer current. Find fresh rates for this package.',code:'STALE_QUOTE'});return true;}
        if(record.quote.environment==='sandbox'){send(res,409,{error:'This is a sandbox test rate. Connect production API credentials to quote a customer.',code:'SANDBOX_QUOTE'});return true;}
        if(record.shipment.shipDate<storeDate(record.shipment.origin.timeZone,now())){quotes.delete(payload.id);send(res,409,{error:'The ship date has passed. Choose a current date and find fresh rates.',code:'STALE_QUOTE'});return true;}
        const {quote:q,shipment:s}=record,cents=BigInt(q.totalCents),amount=`${cents/100n}.${String(cents%100n).padStart(2,'0')}`;
        send(res,200,{...q,copyAmount:amount,shippingNote:[`${NAMES[q.carrier]} — ${q.serviceName}`,`Shipping charge: ${formatMoney(q.totalCents)} USD before POS tax`,`${s.origin.postalCode} → ${s.destination.countryCode} ${s.destination.postalCode}`,`Ship date: ${s.shipDate}`,s.destination.countryCode!=='US'?'Duties and import charges may be additional; confirm payer with carrier.':'','Rate estimate only. No shipping label purchased by ShipSimple.'].filter(Boolean).join('\n')});return true;
      }
      send(res,404,{error:'This action is not available.'});return true;
    }catch(error){
      if(error instanceof ValidationError){send(res,400,{error:error.message,code:error.code,fields:error.errors});return true;}
      if(error?.name==='SecurityError'){send(res,error.status||403,{error:error.message,code:error.code});return true;}
      send(res,500,{error:'ShipSimple could not complete that action. Please try again. No label or payment was created.',code:'INTERNAL_ERROR'});return true;
    }
  };
}
