import {createStripeDemoFetch} from './stripe-sandbox-transport.mjs';

const ORIGIN='https://api.stripe.com';
const API_VERSION='2026-10-28.endive';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const TOKEN='sk_live_ShipSimpleDemoFixtureOnly';
const LOCATION='tml_ShipSimpleDemo';
const DEVICE='tmr_ShipSimpleDemo';
const DEVICE_NAME='Stripe demo reader · no real charge';
const STATION='00000000-0000-4000-8000-000000000001';
const FORMAT='shipsimple-demo-reader-v1';
const LOST_RESULT_CENTS=777;
const WAIT_FOR_CANCEL_CENTS=778;
const MAX_RECORDS=1000;
const states=new Set(['requires_payment_method','succeeded','canceled']);

export const demoStripeRegisterConfig=Object.freeze({
  id:'6376ec7b-fec0-41ce-8321-488c7eb79bea',mode:'production',accessToken:TOKEN,
  locationId:LOCATION,locationName:'Demo location',
  devices:Object.freeze({[STATION]:Object.freeze({deviceId:DEVICE,name:DEVICE_NAME,deviceType:'stripe_s700'})})
});

const fromUuid=(prefix,id)=>prefix+'_Demo'+id.replaceAll('-','');
const amount=value=>Number.isSafeInteger(value)&&value>=1&&value<=99_999_999;
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const present=value=>typeof value==='string'&&UUID.test(value);
const reject=()=>Response.json({error:{code:'demo_request_denied'}},{status:400});
const exactFields=(form,keys)=>form instanceof URLSearchParams&&form.size===keys.length&&keys.every(key=>form.getAll(key).length===1);
const intentFields=['amount','currency','capture_method','allowed_payment_method_types[]','metadata[shipsimple_reference]','metadata[shipsimple_reader]','metadata[shipsimple_location]'];

function checkedState(value) {
  if(value===undefined)return {format:FORMAT,intents:{},refunds:{},lastReaderIntent:null};
  if(value?.format!==FORMAT||!object(value.intents)||!object(value.refunds))throw Error('The demo reader history could not be read.');
  const intents=Object.entries(value.intents),refunds=Object.entries(value.refunds);
  if(intents.length>MAX_RECORDS||refunds.length>MAX_RECORDS||
    intents.some(([id,row])=>!present(row?.reference)||id!==fromUuid('pi',row.reference)||!amount(row.amount)||
      !states.has(row.status)||!['waiting',null].includes(row.reader))||
    refunds.some(([id,row])=>!present(row?.attempt)||id!==fromUuid('re',row.attempt)||
      !Object.hasOwn(value.intents,row.intentId)||value.intents[row.intentId].status!=='succeeded'||!amount(row.amount))||
    value.lastReaderIntent!==null&&!Object.hasOwn(value.intents,value.lastReaderIntent)){
    throw Error('The demo reader history did not pass its safety check.');
  }
  return value;
}

const chargeId=row=>fromUuid('ch',row.reference);

function intentView(row,state,{expanded=false}={}) {
  const id=fromUuid('pi',row.reference),paid=row.status==='succeeded';
  const amountRefunded=paid?Object.values(state.refunds).filter(value=>value.intentId===id).reduce((sum,value)=>sum+value.amount,0):0;
  const charge=paid?{
    id:chargeId(row),object:'charge',payment_intent:id,livemode:true,currency:'usd',
    amount:row.amount,amount_captured:row.amount,amount_refunded:amountRefunded,refunded:amountRefunded===row.amount,
    disputed:false,status:'succeeded',paid:true,captured:true,payment_method_details:{type:'card_present',card_present:{
      brand:'visa',last4:'4242',receipt:{application_preferred_name:'VISA CREDIT',dedicated_file_name:'A0000000031010',account_type:'credit'}
    }}
  }:null;
  return {
    id,object:'payment_intent',livemode:true,currency:'usd',amount:row.amount,amount_received:paid?row.amount:0,
    metadata:{shipsimple_reference:row.reference,shipsimple_reader:DEVICE,shipsimple_location:LOCATION},
    capture_method:'automatic',confirmation_method:'automatic',payment_method_types:['card_present'],
    status:row.status,latest_charge:expanded?charge:charge?.id||null
  };
}

function readerView(state) {
  const intentId=state.lastReaderIntent;
  const row=intentId?state.intents[intentId]:null;
  return {
    id:DEVICE,object:'terminal.reader',livemode:true,label:DEVICE_NAME,location:LOCATION,device_type:'stripe_s700',status:'online',
    action:row&&(row.status==='succeeded'||row.reader==='waiting')?{
      type:'process_payment_intent',status:row.status==='succeeded'?'succeeded':'in_progress',
      process_payment_intent:{payment_intent:intentId}
    }:null
  };
}

function refundView(row,state) {
  return {
    id:fromUuid('re',row.attempt),object:'refund',charge:chargeId(state.intents[row.intentId]),
    payment_intent:row.intentId,amount:row.amount,currency:'usd',status:'succeeded',metadata:{shipsimple_refund:row.attempt}
  };
}

function verifyCancelKey(key,prefix,row) {
  const head=prefix+row.reference+':';
  return typeof key==='string'&&key.startsWith(head)&&/^[1-9]\d{0,2}$/.test(key.slice(head.length));
}

/** A synthetic, isolated register reader. The fake Live token never leaves this process. */
export function createStripeRegisterFixture({savedState,save,fallback=createStripeDemoFetch()}={}) {
  if(typeof save!=='function')throw new TypeError('The demo reader needs isolated history storage.');
  let state=checkedState(savedState);
  let queue=Promise.resolve();
  async function persist(change) {
    const next=structuredClone(state);
    change(next);
    await save(checkedState(next));
    state=next;
  }

  async function handle(url,{method,body,key}) {
    const {pathname,searchParams:query}=url;
    const parts=pathname.split('/'),resource=parts[2],id=parts[3];
    if(method==='GET') {
      if(key!==null||body!==undefined)return reject();
      if(pathname==='/v1/terminal/readers/'+DEVICE&&!query.size)return Response.json(readerView(state));
      if(resource==='payment_intents'&&parts.length===4&&Object.hasOwn(state.intents,id)&&
        (!query.size||query.size===1&&query.get('expand[]')==='latest_charge')){
        return Response.json(intentView(state.intents[id],state,{expanded:query.size===1}));
      }
      if(pathname==='/v1/refunds'){
        const charge=query.get('charge'),after=query.get('starting_after');
        if(query.get('limit')!=='100'||query.size!==(after?3:2)||
          !Object.values(state.intents).some(row=>chargeId(row)===charge))return reject();
        const records=Object.values(state.refunds).reverse().map(row=>refundView(row,state)).filter(row=>row.charge===charge);
        const cursor=after?records.findIndex(row=>row.id===after):-1;
        if(after&&cursor===-1)return reject();
        const start=cursor+1;
        return Response.json({object:'list',data:records.slice(start,start+100),has_more:records.length>start+100});
      }
      if(resource==='refunds'&&parts.length===4&&!query.size&&Object.hasOwn(state.refunds,id)){
        return Response.json(refundView(state.refunds[id],state));
      }
      return reject();
    }
    if(method!=='POST'||query.size)return reject();

    if(pathname==='/v1/payment_intents'){
      if(!exactFields(body,intentFields))return reject();
      const reference=body.get('metadata[shipsimple_reference]'),total=Number(body.get('amount'));
      if(!present(reference)||key!=='shipsimple-create-intent-'+reference||!amount(total)||total<50||
        body.get('currency')!=='usd'||body.get('capture_method')!=='automatic'||body.get('allowed_payment_method_types[]')!=='card_present'||
        body.get('metadata[shipsimple_reader]')!==DEVICE||body.get('metadata[shipsimple_location]')!==LOCATION)return reject();
      const intentId=fromUuid('pi',reference);
      const prior=state.intents[intentId];
      if(prior&&prior.amount!==total)return reject();
      if(!prior)await persist(next=>{next.intents[intentId]={reference,amount:total,status:'requires_payment_method',reader:null};});
      return Response.json(intentView(state.intents[intentId],state));
    }
    if(pathname==='/v1/terminal/readers/'+DEVICE+'/process_payment_intent'){
      if(!exactFields(body,['payment_intent','process_config[enable_customer_cancellation]','process_config[skip_tipping]'])||
        body.get('process_config[enable_customer_cancellation]')!=='true'||body.get('process_config[skip_tipping]')!=='true')return reject();
      const intentId=body.get('payment_intent'),row=state.intents[intentId];
      if(!Object.hasOwn(state.intents,intentId)||row.status==='canceled'||key!=='shipsimple-process-intent-'+row.reference)return reject();
      if(state.lastReaderIntent!==intentId&&state.intents[state.lastReaderIntent]?.reader==='waiting')return reject();
      await persist(next=>{
        next.lastReaderIntent=intentId;
        const pending=next.intents[intentId];
        if(pending.amount===WAIT_FOR_CANCEL_CENTS){pending.reader='waiting';return;}
        pending.status='succeeded';
        pending.reader=null;
      });
      if(row.amount===LOST_RESULT_CENTS)return Response.json({error:{code:'demo_interrupted_reply'}},{status:503});
      return Response.json(readerView(state));
    }
    if(pathname==='/v1/terminal/readers/'+DEVICE+'/cancel_action'){
      const intentId=state.lastReaderIntent,row=state.intents[intentId];
      if(!row||!exactFields(body,[])||!verifyCancelKey(key,'shipsimple-cancel-reader-',row))return reject();
      await persist(next=>{next.intents[intentId].reader=null;next.lastReaderIntent=null;});
      return Response.json(readerView(state));
    }
    if(resource==='payment_intents'&&parts.length===5&&parts[4]==='cancel'&&Object.hasOwn(state.intents,id)){
      const row=state.intents[id];
      if(row.status==='succeeded'||!exactFields(body,['cancellation_reason'])||body.get('cancellation_reason')!=='requested_by_customer'||
        !verifyCancelKey(key,'shipsimple-cancel-intent-',row))return reject();
      await persist(next=>{
        next.intents[id].status='canceled';
        next.intents[id].reader=null;
        if(next.lastReaderIntent===id)next.lastReaderIntent=null;
      });
      return Response.json(intentView(state.intents[id],state));
    }
    if(pathname==='/v1/refunds'){
      if(!exactFields(body,['charge','amount','metadata[shipsimple_refund]']))return reject();
      const attempt=body.get('metadata[shipsimple_refund]'),total=Number(body.get('amount'));
      if(!present(attempt)||!amount(total)||key!=='shipsimple-refund-'+attempt)return reject();
      const charge=body.get('charge');
      const match=Object.entries(state.intents).find(([,row])=>row.status==='succeeded'&&chargeId(row)===charge);
      if(!match)return reject();
      const [intentId,original]=match,refundId=fromUuid('re',attempt),prior=state.refunds[refundId];
      if(prior)return prior.intentId===intentId&&prior.amount===total?Response.json(refundView(prior,state)):reject();
      const refunded=Object.values(state.refunds).filter(row=>row.intentId===intentId).reduce((sum,row)=>sum+row.amount,0);
      if(total>original.amount-refunded)return reject();
      await persist(next=>{next.refunds[refundId]={attempt,intentId,amount:total};});
      return Response.json(refundView(state.refunds[refundId],state));
    }
    return reject();
  }

  return async function fixtureFetch(input,options={}) {
    const headers=new Headers(options.headers);
    if(headers.get('authorization')!=='Bearer '+TOKEN)return fallback(input,options);
    if(typeof input!=='string'||!input.startsWith(ORIGIN+'/v1/')||options.redirect!=='error'||
      headers.get('stripe-version')!==API_VERSION||headers.get('accept')!=='application/json'||
      (options.method==='POST'&&headers.get('content-type')!=='application/x-www-form-urlencoded'))return reject();
    const url=new URL(input);
    if(url.href!==input||url.origin!==ORIGIN||url.username||url.password||url.hash)return reject();
    const result=queue.then(()=>handle(url,{method:options.method,body:options.body,key:headers.get('idempotency-key')}));
    queue=result.catch(()=>{});
    return result;
  };
}
