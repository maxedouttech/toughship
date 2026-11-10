// Owner-only summaries of saved state. This never contacts a carrier or printer.
import {buildStorageHealth} from './storage-health.mjs';
export const READINESS_BACKUP_FRESH_MS=24*60*60*1000;
const categories=['products','packing','postage','services'];
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const values=value=>object(value)?Object.values(value):[];
const positiveStamp=value=>Number.isSafeInteger(value)&&value>0;
function approvedTaxes(register){
  return register?.settings?.configured===true&&categories.every(category=>{
    const rule=register.settings.taxRules?.[category];
    if(!object(rule)||typeof rule.exempt!=='boolean'||!Number.isSafeInteger(rule.rateMillionths)||rule.rateMillionths<0||rule.rateMillionths>1000000)return false;
    if(rule.exempt)return rule.rateMillionths===0;
    if(typeof rule.percent!=='string'||!/^\d{1,3}(?:\.\d{1,4})?$/.test(rule.percent))return false;
    const [whole,fraction='']=rule.percent.split('.');
    return Number(whole)*10000+Number(fraction.padEnd(4,'0'))===rule.rateMillionths;
  });
}
function unfinishedPayments(register){
  const refunded=new Map();
  for(const refund of values(register?.refunds))for(const line of refund.lines||[]){const key=refund.saleId+':'+line.lineId;refunded.set(key,(refunded.get(key)||0)+(Number.isSafeInteger(line.totalCents)?line.totalCents:0));}
  let count=0;
  for(const fulfillment of values(register?.fulfillments)){
    if(['purchased','completed'].includes(fulfillment.status))continue;
    const sale=register.sales?.[fulfillment.saleId];if(sale?.status!=='paid')continue;
    const lines=(sale.lines||[]).filter(line=>line.shipping?.shipmentId===fulfillment.id||fulfillment.manualId&&line.shipping?.manualId===fulfillment.manualId);
    if(lines.reduce((sum,line)=>sum+(line.totalCents||0)-(refunded.get(sale.id+':'+line.id)||0),0)>0)count++;
  }
  return count;
}
export function buildStoreReadiness({local={},settings={},register={},staff={},easypost={},shipping={},backups={},shipments=[],squareTerminal={},stripeTerminal={},now=Date.now()}={}){
  const at=Number.isSafeInteger(now)&&now>=0?now:Date.now(),items=[];
  const item=(id,title,status,detail,actionId,actionLabel)=>items.push({id,title,status,detail,...(actionId?{action:{id:actionId,label:actionLabel}}:{})});
  const restored=local.restoreReviewRequired===true||local.restorePending===true||!!backups.restoreInProgress||!!backups.restorePending||!!backups.pendingRestore;
  const storageReady=local.available===true&&local.protected===true&&!restored;
  item('storage','Local records',restored?'review':storageReady?'ready':'attention',restored?'Restored records need owner review before new label purchases. Check saved shipments and the carrier accounts.':storageReady?'Protected local records opened successfully for this Windows user. This does not check free disk space or another PC.':'Protected local records are not confirmed. Open the installed Windows counter before taking customer payments.','setup','Open Store setup');
  if(local.historyStatus?.status==='unavailable')item('history-cache','Saved payment history','attention','The payment journal is saved, but its startup cache could not refresh. Keep backups current and ask the setup person to check storage.','backups','Open backups');
  if(local.storageHealth?.version===1)for(const capacity of buildStorageHealth(local.storageHealth).items){const history=['storage-capacity','staff-capacity','archive-capacity'].includes(capacity.id),catalog=capacity.id==='catalog-capacity';item(capacity.id,capacity.title,capacity.status,capacity.detail,history?'savedHistory':catalog?'items':'backups',history?'Review saved history':catalog?'Manage items & stock':'Open backups');}
  const network=local.storeNetwork;
  if(network?.configured){
    const soon=30*24*60*60*1000,certificate=network.certificateExpiresAt;
    if(positiveStamp(certificate)&&certificate-at<=soon)item('network-certificate','Store connection renewal','attention',certificate<=at?'The protected store connection has expired. Ask the setup person to renew it before relying on shared registers.':'The protected store connection expires within 30 days. Ask the setup person to renew all connected PCs together.','network','Open register connections');
    const connections=Array.isArray(network.devices)?network.devices.filter(row=>!row.revoked):positiveStamp(network.expiresAt)?[{expiresAt:network.expiresAt}]:[],expiring=connections.filter(row=>positiveStamp(row.expiresAt)&&row.expiresAt-at<=soon);
    if(expiring.length)item('network-devices','Register connection renewal','attention',`${expiring.length} saved register connection${expiring.length===1?' needs':'s need'} renewal within 30 days or already expired. Ask the setup person to reconnect the affected PCs before store hours.`,'network','Open register connections');
  }
  item('store','Store shipping address',settings.configured===true?'ready':'attention',settings.configured===true?'Store shipping details and markup are saved. Review them whenever the business location or pricing changes.':'Save the store’s physical shipping address, contact details and markup before shipping.','setup','Review store details');
  const taxReady=approvedTaxes(register);
  item('tax','Approved sales tax',taxReady?'ready':'attention',taxReady?'The owner saved a tax rate or tax-exempt choice for products, packing, shipping and services. This screen does not verify tax rules with a tax authority.':'An owner must explicitly approve tax treatment for all four sales categories. ShipSimple does not guess tax rates.','register','Open register setup');
  const closures=new Set(values(register.tillClosures).map(row=>row.shiftId)),openTill=values(register.tillShifts).some(row=>!closures.has(row.id)),tillRequired=register.settings?.requireOpenTill===true;
  item('till','Cash till',openTill?'ready':tillRequired?'attention':'optional',openTill?'An open till count is saved. Staff still need to count the physical cash when closing.':tillRequired?'A counted till must be opened before accepting payments.':'Counted till shifts are optional and currently closed. Cash payments can still be recorded.','register',openTill?'Review till':'Open register till');
  const activePeople=Array.isArray(staff.people)?staff.people.length:0;
  item('staff','Employee PINs',staff.enabled===true?(activePeople?'configured':'attention'):staff.identityRequired?'attention':'optional',staff.enabled===true?(activePeople?'Employee PINs are enabled. Each person signs in before handling sales or returns. Signing in does not clock them in.':'The owner must add an active employee before counter work can begin.'):staff.identityRequired?'Add employee names and PINs, then enable required staff sign-in before counter work.':'Staff PINs are not enabled in this workspace. Owner controls still require the owner’s PIN.','staff','Review employee PINs');
  const ownCarriers=['fedex','ups'].filter(id=>typeof easypost.carrierAccounts?.[id]==='string'&&/^ca_[A-Za-z0-9]+$/.test(easypost.carrierAccounts[id]));
  const connected=easypost.configured===true&&easypost.resaleConfirmed===true&&ownCarriers.length>0;
  const live=connected&&easypost.environment==='production',test=connected&&easypost.environment==='sandbox';
  item('carriers','Automatic carrier connection',live||test?'configured':'optional',live?`Live setup saved for ${ownCarriers.map(id=>id==='fedex'?'FedEx':'UPS').join(' and ')}. Credentials being saved does not prove a live account quote or successful label purchase.`:test?'Test connection saved. Test prices and labels cannot be used to charge a customer or ship a real package.':'Automatic rates and labels are not connected. Staff can still use carrier websites and record paid website shipments.','setup','Review carrier connection');
  const printerSaved=shipping.verified===true&&shipping.widthInches===4&&shipping.heightInches===6&&[203,300].includes(shipping.dpi),ups300=shipping.dpi===300&&Array.isArray(shipping.enabledCarriers)&&shipping.enabledCarriers.length>0&&shipping.enabledCarriers.every(id=>id==='ups')&&typeof easypost.carrierAccounts?.ups==='string'&&/^ca_[A-Za-z0-9]+$/.test(easypost.carrierAccounts.ups),providerPrinterMismatch=connected&&printerSaved&&shipping.dpi!==203&&!ups300;
  item('printer','Zebra label printer',providerPrinterMismatch?'attention':printerSaved?'ready':'attention',providerPrinterMismatch?'Automatic labels at 300 DPI need the approved UPS connection with only UPS enabled for this printer. Use an approved 203 DPI queue for other carriers.':printerSaved?'A physical 4 × 6 Zebra label test was accepted previously. This screen does not check whether the printer is connected, loaded or working today.':'A physical 4 × 6 label test has not been accepted. Print and inspect the test label in Store setup before buying labels.','printer','Open label printer setup');
  const backupStamp=positiveStamp(backups.lastSuccessAt)&&backups.lastSuccessAt<=at?backups.lastSuccessAt:null;
  const backupFresh=backupStamp!==null&&at-backupStamp<=READINESS_BACKUP_FRESH_MS;
  let backupStatus='attention',backupDetail='Choose an encrypted backup folder and passphrase, then save and verify the first backup.';
  if(backups.restoreInProgress||backups.restorePending||backups.pendingRestore){backupStatus='review';backupDetail='A restore is pending or in progress. Finish the saved recovery process before continuing business.';}
  else if(backups.available===false)backupDetail='Backups are available in the installed Windows counter. The browser preview cannot protect local records.';
  else if(backups.configured===true){
    if(backups.lastError)backupDetail='The latest backup attempt needs attention. Open backups to review it; a saved folder alone does not protect new records.';
    else if(!backupStamp)backupDetail='Backup settings are saved, but no successful backup is recorded. Save the first backup now.';
    else if(!backupFresh)backupDetail='The last successful backup is more than one day old. Save a fresh backup before relying on recovery.';
    else if(backups.lastCopyError||backups.secondCopyFolder&&backups.secondCopyCurrent!==true)backupDetail='The main backup is saved, but its extra copy needs attention. Reconnect the backup drive and open backups to check the copy.';
    else if(backups.lastRecoveryCheckError)backupDetail='The main backup is saved, but its latest recovery test needs attention. Open backups to review and test it again.';
    else {backupStatus=backups.automatic===true?'ready':'configured';backupDetail=backups.automatic===true?'A backup was saved and verified within the last day. Automatic backups are enabled. Keep a separate copy on another drive.':'A backup was saved and verified within the last day. Automatic backups are off; remember to save new backups.';}
  }
  item('backups','Backups',backupStatus,backupDetail,'backups','Open backups');
  if(backupStamp)items.at(-1).lastSuccessAt=backupStamp;
  const jobs=Array.isArray(shipments)?shipments:[];
  const uncertain=jobs.filter(job=>['purchasing','purchase_unknown','void_requested'].includes(job.status)||job.storageStatus==='incomplete').length;
  const unconfirmedPrints=jobs.filter(job=>job.status==='purchased'&&(!job.physicalLabelConfirmed||(job.documents?.length>0&&!job.documentsConfirmed))).length;
  const paidPending=unfinishedPayments(register),held=!!shipping.hold;
  item('purchases','Carrier purchases',uncertain||held?'review':'ready',uncertain||held?`${uncertain?`${uncertain} saved purchase${uncertain===1?' needs':'s need'} review. `:''}${held?'A carrier purchase hold is active. ':''}Check the existing carrier account record before buying again.`:'No unresolved purchase or saved carrier hold was found. This does not verify final carrier billing.','history','Open shipment history');
  item('prints','Printed labels',unconfirmedPrints?'attention':'ready',unconfirmedPrints?`${unconfirmedPrints} purchased shipment${unconfirmedPrints===1?' needs':'s need'} a physical label or customs-document check. Inspect the printer and Windows queue before reprinting saved labels.`:'No purchased shipment is waiting for its saved physical label and document confirmation. This is not a live printer check.','history','Check saved labels');
  item('paid-work','Paid shipments to finish',paidPending?'review':'ready',paidPending?`${paidPending} paid shipment${paidPending===1?' has':'s have'} not been completed. Open the saved work and receipt; do not collect payment again.`:'No unfinished shipment with an unrefunded register payment was found. Paid receipts remain saved.','history','Review paid shipments');
  const attentionCount=items.filter(row=>['attention','review'].includes(row.status)).length;
  const paymentMethods=['cash'];
  if(register.settings?.acceptChecks===true)paymentMethods.push('check');
  if(squareTerminal.available===true||stripeTerminal.available===true)paymentMethods.push('card');
  return {version:1,checkedAt:at,summary:{cashRegister:storageReady&&taxReady&&(!tillRequired||openTill)?'ready':'attention',paymentMethods,automaticShipping:restored||held||uncertain?'review':live&&printerSaved&&!providerPrinterMismatch?'configured':test?'test':'not_ready',attentionCount},items};
}
