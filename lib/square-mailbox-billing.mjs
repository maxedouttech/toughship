import {createHash} from 'node:crypto';
import {SquareTerminalError} from './square-terminal.mjs';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const months={MONTHLY:1,QUARTERLY:3,EVERY_SIX_MONTHS:6,ANNUAL:12};
const stopped=new Set(['CANCELED','COMPLETED']);
const live=new Set(['ACTIVE','PENDING']);
const known=new Set([...stopped,...live,'PAUSED','DEACTIVATED']);
const invoices=new Set(['DRAFT','UNPAID','SCHEDULED','PARTIALLY_PAID','PAID','PARTIALLY_REFUNDED','REFUNDED','CANCELED','FAILED','PAYMENT_PENDING']);
const sha=/^[a-f0-9]{64}$/;
const record=(value,keys)=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===[...keys].sort().join(',');
const id=value=>typeof value==='string'&&/^[A-Za-z0-9:_-]{1,255}$/.test(value);
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const cents=value=>Number.isSafeInteger(value)&&value>0&&value<=100_000_000;
const stamp=value=>Number.isSafeInteger(value)&&value>0;
const proofText=value=>typeof value==='string'&&value.length>0&&value.length<=200&&value===value.trim()&&!/[\u0000-\u001f\u007f<>]/u.test(value);
const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=(code,message,status=409)=>{throw new SquareTerminalError(code,message,status);};
const invalid=()=>fail('SQUARE_MAILBOX_MISMATCH','Square did not confirm this rental’s subscription and billing terms. Review the original customer, dates and invoices in Square.');

export const activeMailboxBilling=lease=>lease?.squareBilling?.find(link=>!link.unlinked)||null;
export function validateMailboxBillingLinks(leases){
  const current=new Set(),requests=new Set();
  for(const lease of leases){
    const links=lease.squareBilling;
    if(links===undefined)continue;
    if(!Array.isArray(links)||!links.length||links.length>20)return false;
    let active=0;
    for(const link of links){
      if(!record(link,['requestId','reviewHash','linkedAt','staff','consent','terms','unlinked'])||!uuid.test(link.requestId)||requests.has(link.requestId)||!sha.test(link.reviewHash)||!stamp(link.linkedAt)||!proofText(link.staff))return false;
      requests.add(link.requestId);
      const {terms,consent,unlinked}=link;
      if(!record(terms,['subscriptionId','locationId','customerId','planVariationId','rentalPlanId','startDate','cadence','baseCents','totalCents','taxRateMillionths'])||![terms.subscriptionId,terms.locationId,terms.customerId,terms.planVariationId].every(id)||!uuid.test(terms.rentalPlanId)||!date(terms.startDate)||!Object.hasOwn(months,terms.cadence)||!cents(terms.baseCents)||!cents(terms.totalCents)||!validTaxRate(terms.taxRateMillionths)||terms.totalCents!==totalWithTax(terms.baseCents,terms.taxRateMillionths))return false;
      if(!record(consent,['version','affirmed','reference'])||consent.version!==1||consent.affirmed!==true||!proofText(consent.reference))return false;
      if(unlinked===null){
        const key=`${terms.locationId}/${terms.subscriptionId}`;
        if(++active>1||lease.status!=='active'||current.has(key))return false;
        current.add(key);
      }else{
        if(!record(unlinked,['requestId','at','staff','status'])||!uuid.test(unlinked.requestId)||requests.has(unlinked.requestId)||!stamp(unlinked.at)||unlinked.at<link.linkedAt||!proofText(unlinked.staff)||!stopped.has(unlinked.status))return false;
        requests.add(unlinked.requestId);
      }
    }
  }
  return true;
}

const validTaxRate=rate=>Number.isSafeInteger(rate)&&rate>=0&&rate<=1_000_000;
const totalWithTax=(baseCents,rate)=>baseCents+Number((BigInt(baseCents)*BigInt(rate)+500000n)/1000000n);

function providerPrice(subscription,variation){
  const phases=variation?.subscription_plan_variation_data?.phases;
  const phase=Array.isArray(phases)&&phases.length===1?phases[0]:null;
  const pricing=phase?.pricing;
  const amount=subscription.price_override_money??pricing?.price_money;
  if(variation?.id!==subscription.plan_variation_id||variation.type!=='SUBSCRIPTION_PLAN_VARIATION'||variation.is_deleted===true||
    !Object.hasOwn(months,phase?.cadence)||phase.periods!=null||subscription.monthly_billing_anchor_date!=null||pricing?.type!=='STATIC'||amount?.currency!=='USD'||!cents(amount.amount))invalid();
  const tax=subscription.tax_percentage??'0';
  if(typeof tax!=='string'||!/^\d{1,3}(\.\d{1,4})?$/.test(tax))invalid();
  const [whole,fraction='']=tax.split('.'),taxRateMillionths=Number(whole)*10000+Number(fraction.padEnd(4,'0'));
  if(!validTaxRate(taxRateMillionths))invalid();
  const totalCents=totalWithTax(amount.amount,taxRateMillionths);
  if(!cents(totalCents))invalid();
  return {cadence:phase.cadence,baseCents:amount.amount,taxRateMillionths,totalCents};
}

function billingTerms(subscription,customer,variation,lease,plan,serviceTaxRate){
  const price=providerPrice(subscription,variation),email=lease.customer.email?.trim().toLowerCase();
  if(!email||customer?.id!==subscription.customer_id||customer.email_address?.trim().toLowerCase()!==email||
    !live.has(subscription.status)||!id(subscription.card_id)||subscription.canceled_date||subscription.start_date!==lease.endDate||plan.periodUnit!=='months'||months[price.cadence]!==plan.periodCount||price.baseCents!==plan.amountCents)invalid();
  if(!validTaxRate(serviceTaxRate)||price.taxRateMillionths!==serviceTaxRate)fail('SQUARE_MAILBOX_TAX_MISMATCH','Square’s subscription tax must match the store’s configured Services tax. Check both before linking billing.');
  return {subscriptionId:subscription.id,locationId:subscription.location_id,customerId:customer.id,planVariationId:variation.id,
    rentalPlanId:plan.id,startDate:subscription.start_date,...price};
}

export function createSquareMailboxBillingReader({fetchImpl=fetch,configurationNow,authorizeNow=()=>{},now=Date.now}={}){
  const config=configurationNow?.();
  if(!id(config?.locationId)||typeof config?.accessToken!=='string'||!config.accessToken)fail('SQUARE_MAILBOX_SETUP_REQUIRED','Connect the store’s Square account before checking mailbox billing.');
  const guard=()=>{
    authorizeNow();
    const current=configurationNow?.();
    if(current?.id!==config.id||current?.locationId!==config.locationId||current?.accessToken!==config.accessToken)fail('SQUARE_MAILBOX_SETUP_CHANGED','The Square connection changed. Check the subscription again.');
  };
  async function read(resource,key){
    if(!id(key))fail('SQUARE_MAILBOX_REFERENCE_REQUIRED','Enter the subscription ID shown in Square Dashboard.',400);
    guard();
    try{
      const response=await fetchImpl(`https://connect.squareup.com/v2/${resource}/${encodeURIComponent(key)}`,{method:'GET',redirect:'error',headers:{Authorization:`Bearer ${config.accessToken}`,'Square-Version':'2026-09-16',Accept:'application/json'},signal:AbortSignal.timeout(8000)});
      if(!response.ok||!response.body)throw Error();
      const reader=response.body.getReader(),chunks=[];
      let size=0;
      try{
        for(;;){
          const {value,done}=await reader.read();
          if(done)break;
          size+=value.length;
          if(size>512*1024)throw Error();
          chunks.push(value);
        }
      }finally{await reader.cancel().catch(()=>{});}
      const value=JSON.parse(Buffer.concat(chunks));
      guard();
      if(value.errors?.length)throw Error();
      return value;
    }catch(error){
      if(error instanceof SquareTerminalError)throw error;
      guard();
      fail('SQUARE_MAILBOX_UNAVAILABLE','Square could not confirm the subscription right now. Check Square Dashboard before collecting a renewal.',502);
    }
  }
  async function getSubscription(subscriptionId){
    const {subscription}=await read('subscriptions',subscriptionId);
    if(subscription?.id!==subscriptionId||subscription.location_id!==config.locationId||!id(subscription.customer_id)||!id(subscription.plan_variation_id)||!known.has(subscription.status)||!date(subscription.start_date)||subscription.canceled_date!=null&&!date(subscription.canceled_date))invalid();
    return subscription;
  }
  return {
    async preview(subscriptionId,lease,plan,serviceTaxRate){
      const subscription=await getSubscription(subscriptionId);
      const [{customer},{object}]=await Promise.all([read('customers',subscription.customer_id),read('catalog/object',subscription.plan_variation_id)]);
      const terms=billingTerms(subscription,customer,object,lease,plan,serviceTaxRate);
      return {terms,status:subscription.status,reviewHash:fingerprint({leaseId:lease.id,terms})};
    },
    async status(terms,serviceTaxRate){
      const subscription=await getSubscription(terms.subscriptionId);
      if(subscription.customer_id!==terms.customerId||subscription.start_date!==terms.startDate)invalid();
      const ids=subscription.invoice_ids??[];
      if(!Array.isArray(ids)||ids.some(value=>!id(value)))invalid();
      const recent=Promise.all(ids.slice(0,3).map(async invoiceId=>{
        const {invoice}=await read('invoices',invoiceId);
        if(invoice?.id!==invoiceId||invoice.subscription_id!==terms.subscriptionId||invoice.location_id!==terms.locationId||invoice.primary_recipient?.customer_id!==terms.customerId||!invoices.has(invoice.status))invalid();
        const dueDate=invoice.payment_requests?.[0]?.due_date;
        return {status:invoice.status,dueDate:date(dueDate)?dueDate:null};
      }));
      async function changed(){
        if(subscription.plan_variation_id!==terms.planVariationId||serviceTaxRate!==terms.taxRateMillionths)return true;
        if(stopped.has(subscription.status))return false;
        if(!id(subscription.card_id))return true;
        const {object}=await read('catalog/object',subscription.plan_variation_id);
        try{const price=providerPrice(subscription,object);return Object.keys(price).some(key=>price[key]!==terms[key]);}
        catch(error){if(error.code==='SQUARE_MAILBOX_MISMATCH')return true;throw error;}
      }
      const [latest,termsChanged]=await Promise.all([recent,changed()]);
      guard();
      return {status:subscription.status,canceledDate:subscription.canceled_date??null,checkedAt:now(),invoices:latest,
        termsChanged,stopped:stopped.has(subscription.status)};
    },
  };
}
