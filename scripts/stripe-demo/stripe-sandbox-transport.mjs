const STRIPE_ORIGIN='https://api.stripe.com';
const USPS_NOTICE='https://pe.usps.com/text/dmm300/Notice123.htm';
const TEST_AUTH=/^Bearer (?:sk|rk)_test_[A-Za-z0-9]{8,512}$/;
const UUID='[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}';
const READER_ID=/^tmr_[A-Za-z0-9]{1,124}$/;
const LOCATION_ID=/^tml_[A-Za-z0-9]{1,124}$/;
const INTENT_ID=/^pi_[A-Za-z0-9]{1,125}$/;
const WRITE_FIELDS={
  reader:['registration_code','location','label'],
  intent:['amount','currency','capture_method','allowed_payment_method_types[]','metadata[shipsimple_reference]','metadata[shipsimple_reader]','metadata[shipsimple_location]'],
  process:['payment_intent','process_config[enable_customer_cancellation]','process_config[skip_tipping]'],
  present:['type']
};

function denied(){
  return Object.assign(new Error('This ShipSimple demo only sends approved Stripe test and postage guide requests.'),{code:'STRIPE_DEMO_OUTBOUND_BLOCKED'});
}

function exactFields(form,keys){
  if(!(form instanceof URLSearchParams)||[...form].length!==keys.length||!keys.every(key=>form.getAll(key).length===1))throw denied();
}

function validateRead(parts,query){
  const [,version,resource,section,id,extra]=parts;
  if(version!=='v1')return false;
  if(resource==='terminal'&&section==='locations'&&parts.length===4){
    const limit=query.get('limit'), after=query.get('starting_after');
    return limit==='100'&&(!after||LOCATION_ID.test(after))&&query.size===(after?2:1);
  }
  if(resource==='terminal'&&section==='readers'&&id&&!extra&&parts.length===5){
    return READER_ID.test(id)&&query.size===0;
  }
  if(resource==='payment_intents'&&section&&parts.length===4){
    return INTENT_ID.test(section)&&(query.size===0||query.size===1&&query.get('expand[]')==='latest_charge');
  }
  return false;
}

function validateWrite(url,body,key){
  if(url.search)throw denied();
  const pathname=url.pathname,segments=pathname.split('/');
  let prefix;
  if(pathname==='/v1/terminal/readers'){
    prefix='shipsimple-test-reader-';
    exactFields(body,WRITE_FIELDS.reader);
    if(body.get('registration_code')!=='simulated-wpe'||!LOCATION_ID.test(body.get('location'))||body.get('label')!=='ShipSimple test reader')throw denied();
  }else if(pathname==='/v1/payment_intents'){
    prefix='shipsimple-create-intent-';
    exactFields(body,WRITE_FIELDS.intent);
    if(body.get('amount')!=='100'||body.get('currency')!=='usd'||body.get('capture_method')!=='automatic'||
      body.get('allowed_payment_method_types[]')!=='card_present'||!READER_ID.test(body.get('metadata[shipsimple_reader]'))||
      !LOCATION_ID.test(body.get('metadata[shipsimple_location]'))||
      !new RegExp('^'+UUID+'$').test(body.get('metadata[shipsimple_reference]'))||
      key!==prefix+body.get('metadata[shipsimple_reference]'))throw denied();
  }else if(segments.length===6&&pathname.startsWith('/v1/terminal/readers/')&&segments[5]==='process_payment_intent'&&READER_ID.test(segments[4])){
    prefix='shipsimple-process-intent-';
    exactFields(body,WRITE_FIELDS.process);
    if(!INTENT_ID.test(body.get('payment_intent'))||body.get('process_config[enable_customer_cancellation]')!=='true'||
      body.get('process_config[skip_tipping]')!=='true')throw denied();
  }else if(segments.length===7&&pathname.startsWith('/v1/test_helpers/terminal/readers/')&&segments[6]==='present_payment_method'&&READER_ID.test(segments[5])){
    prefix='shipsimple-test-card-';
    exactFields(body,WRITE_FIELDS.present);
    if(body.get('type')!=='card_present')throw denied();
  }else throw denied();
  if(!new RegExp('^'+prefix+UUID+'$').test(key))throw denied();
}

export function createStripeSandboxFetch(outbound=globalThis.fetch){
  return async function stripeSandboxFetch(input,options={}){
    if(typeof input!=='string'||!input.startsWith(STRIPE_ORIGIN+'/v1/')||options.redirect!=='error')throw denied();
    let url,headers;
    try{url=new URL(input);headers=new Headers(options.headers);}catch{throw denied();}
    const auth=headers.get('authorization'),version=headers.get('stripe-version'),key=headers.get('idempotency-key');
    if(url.href!==input||url.origin!==STRIPE_ORIGIN||url.username||url.password||url.hash||!TEST_AUTH.test(auth)||
      !/^\d{4}-\d{2}-\d{2}\.[a-z]+$/.test(version)||headers.get('accept')!=='application/json')throw denied();
    const outgoingHeaders={Authorization:auth,'Stripe-Version':version,Accept:'application/json'};
    const {method,body,signal}=options;
    if(method==='GET'){
      if(body!==undefined||key!==null||!validateRead(url.pathname.split('/'),url.searchParams))throw denied();
      return outbound(url.href,{method,headers:outgoingHeaders,redirect:'error',signal});
    }
    if(method!=='POST'||headers.get('content-type')!=='application/x-www-form-urlencoded')throw denied();
    validateWrite(url,body,key);
    return outbound(url.href,{method,headers:{...outgoingHeaders,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':key},
      body:new URLSearchParams(body),redirect:'error',signal});
  };
}

export function createStripeDemoFetch(outbound=globalThis.fetch){
  const stripe=createStripeSandboxFetch(outbound);
  return async (input,options={})=>{
    if(input!==USPS_NOTICE)return stripe(input,options);
    if(options.method!=='GET'||options.redirect!=='error'||options.body!==undefined)throw denied();
    return outbound(USPS_NOTICE,{
      method:'GET',
      headers:{accept:'text/html'},
      redirect:'error',
      signal:options.signal
    });
  };
}
