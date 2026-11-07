import {createHash} from 'node:crypto';
import {PRIMARY_STATION_ID} from './station-context.mjs';

export const SETUP_GUIDE_STEPS=Object.freeze(['welcome','store','register','shipping','printer','extras','finish']);
// Previous versions can still have a backup step in saved progress or on a connected register.
const DEFERABLE=Object.freeze(['register','shipping','printer','extras','backups']);
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const rows=value=>Array.isArray(value)?value:Object.values(value||{});
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export class SetupGuideError extends Error{constructor(code,message,status=400){super(message);this.name='SetupGuideError';this.code=code;this.status=status;}}
const fail=(code,message,status)=>{throw new SetupGuideError(code,message,status);};
function revision(value){if(!Number.isSafeInteger(value)||value<0||value>100000000)fail('SETUP_GUIDE_INVALID','Open the setup guide again to check its saved progress.');return value;}
function step(value){if(value!=='backups'&&!SETUP_GUIDE_STEPS.includes(value))fail('SETUP_GUIDE_INVALID','Choose one of the setup steps shown on screen.');return value;}
function choice(value){if(value!==null&&!['websites','automatic'].includes(value))fail('SETUP_GUIDE_INVALID','Choose carrier websites or an automatic carrier connection.');return value;}
function skipped(value){if(!Array.isArray(value)||value.length>DEFERABLE.length||new Set(value).size!==value.length||value.some(id=>!DEFERABLE.includes(id)))fail('SETUP_GUIDE_INVALID','Use Finish later for a setup step you want to return to.');return DEFERABLE.filter(id=>value.includes(id));}
function bool(value){if(typeof value!=='boolean')fail('SETUP_GUIDE_INVALID','Choose the setup action shown on screen.');return value;}
function id(value){if(typeof value!=='string'||!UUID.test(value))fail('SETUP_GUIDE_INVALID','Open the setup guide again before saving progress.');return value.toLowerCase();}
export function validateSetupGuideSnapshot(value){
 if(value===undefined)return undefined;
 const allowed=['version','revision','currentStep','shippingChoice','skipped','completed','deferred','startedFresh','updatedAt','receipts'];
 if(!object(value)||Object.keys(value).sort().join(',')!==allowed.sort().join(',')||value.version!==1)fail('SETUP_GUIDE_INVALID','Saved setup progress needs owner review.');
 revision(value.revision);if(value.revision<1)fail('SETUP_GUIDE_INVALID','Saved setup progress needs owner review.');step(value.currentStep);choice(value.shippingChoice);skipped(value.skipped);bool(value.completed);bool(value.deferred);bool(value.startedFresh);
 if(!Number.isSafeInteger(value.updatedAt)||value.updatedAt<0||value.updatedAt>8640000000000000||!Array.isArray(value.receipts)||value.receipts.length>24)fail('SETUP_GUIDE_INVALID','Saved setup progress needs owner review.');
 const seen=new Set();for(const receipt of value.receipts){if(!object(receipt)||Object.keys(receipt).sort().join(',')!=='fingerprint,requestId')fail('SETUP_GUIDE_INVALID','Saved setup progress needs owner review.');const requestId=id(receipt.requestId);if(seen.has(requestId)||typeof receipt.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(receipt.fingerprint))fail('SETUP_GUIDE_INVALID','Saved setup progress needs owner review.');seen.add(requestId);}return value;
}
export function setupGuideProgress(record){
 validateSetupGuideSnapshot(record);
 if(!record)return {currentStep:'welcome',shippingChoice:null,skipped:[],completed:false,deferred:false,updatedAt:null};
 return {currentStep:record.currentStep==='backups'?'finish':record.currentStep,shippingChoice:record.shippingChoice,skipped:record.skipped.filter(id=>id!=='backups'),completed:record.completed,deferred:record.deferred,updatedAt:record.updatedAt};
}
export function normalizeSetupGuideInput(payload,current){
 if(!object(payload)||Object.keys(payload).some(key=>!['requestId','expectedRevision','currentStep','shippingChoice','skipped','completed','deferred'].includes(key)))fail('SETUP_GUIDE_INVALID','Save only the setup choices shown on screen.');
 const progress=setupGuideProgress(current),value={requestId:id(payload.requestId),expectedRevision:revision(payload.expectedRevision),currentStep:step(payload.currentStep),shippingChoice:payload.shippingChoice===undefined?progress.shippingChoice:choice(payload.shippingChoice),skipped:payload.skipped===undefined?(current?.skipped||[]):skipped(payload.skipped),completed:payload.completed===undefined?false:bool(payload.completed),deferred:payload.deferred===undefined?progress.deferred:bool(payload.deferred)};
 if(value.completed&&value.deferred)fail('SETUP_GUIDE_INVALID','Choose Finish setup or Finish later, not both.');
 const request={requestId:value.requestId,expectedRevision:value.expectedRevision,currentStep:value.currentStep};for(const key of ['shippingChoice','skipped','completed','deferred'])if(Object.prototype.hasOwnProperty.call(payload,key))request[key]=value[key];return {...value,fingerprint:digest(request)};
}
export function setupGuideHasWork({register={},mail={},accounts={},operations={},shipments=[]}={}){
 if(rows(register.carts).some(cart=>(cart.lines||[]).length)||['sales','refunds','tillShifts','cashMovements','settlements','fulfillments'].some(key=>rows(register[key]).length))return true;
 if(['packages','leases','charges'].some(key=>rows(mail[key]).length)||['invoices','charges'].some(key=>rows(accounts[key]).length))return true;
 if(rows(shipments).length)return true;
 return Object.entries(operations||{}).some(([key,value])=>key!=='settings'&&key!=='version'&&key!=='audit'&&Array.isArray(value)&&value.length>0);
}
function approvedTaxes(register){return register?.settings?.configured===true&&['products','packing','postage','services'].every(category=>{const rule=register.settings.taxRules?.[category];if(!object(rule)||typeof rule.exempt!=='boolean'||!Number.isSafeInteger(rule.rateMillionths)||rule.rateMillionths<0||rule.rateMillionths>1000000)return false;if(rule.exempt)return rule.rateMillionths===0;if(typeof rule.percent!=='string'||!/^\d{1,3}(?:\.\d{1,4})?$/.test(rule.percent))return false;const [whole,fraction='']=rule.percent.split('.');return Number(whole)*10000+Number(fraction.padEnd(4,'0'))===rule.rateMillionths;});}
export function buildSetupGuideStatus(facts={}, {owner=false,station={stationId:PRIMARY_STATION_ID}}={}){
 const main=facts.main||{},record=validateSetupGuideSnapshot(main.setupGuide),progress=setupGuideProgress(record),register=facts.register||{},mail=facts.mail||{},backups=facts.backups||{},shipping=facts.shipping||{},easypost=facts.easypost||{},hasWork=setupGuideHasWork(facts),initial=!main.managerPinHash||main.settings?.configured!==true;
 const blocked=!!(main.maintenanceRestorePending||main.restoreReviewRequired||main.shippingHold||shipping.hold||backups.restorePending||backups.pendingRestore||backups.restoreInProgress),fresh=initial&&!hasWork,canDescribe=owner||!main.managerPinHash&&fresh;
 const canAutoOpen=!blocked&&!hasWork&&station.stationId===PRIMARY_STATION_ID&&station.sharedStore!==true;
 const initialSetupRequired=canAutoOpen&&fresh;
 const autoOpen=initialSetupRequired||canAutoOpen&&!record?.completed&&!record?.deferred&&record?.startedFresh===true;
 const result={version:1,autoOpen,initial,initialSetupRequired,ownerRequired:!canDescribe,blocked,blockedReason:blocked?'Finish the owner’s recovery or shipping review before changing setup.':'',resumeStep:progress.currentStep,shippingChoice:progress.shippingChoice,revision:record?.revision||0,station:{id:station.stationId,shared:station.sharedStore===true}};
 if(!canDescribe)return result;
 const protectedAvailable=facts.protectedAvailable===true,storeReady=main.settings?.configured===true&&!!main.managerPinHash,taxReady=approvedTaxes(register),manual=progress.shippingChoice==='websites',automatic=progress.shippingChoice==='automatic',automaticConfigured=easypost.configured===true&&easypost.resaleConfirmed===true&&easypost.environment==='production',shippingReady=manual||automatic&&automaticConfigured,printerReady=shipping.verified===true&&shipping.widthInches===4&&shipping.heightInches===6&&[203,300].includes(shipping.dpi)&&(!automatic||shipping.dpi===203||shipping.dpi===300&&Array.isArray(shipping.enabledCarriers)&&shipping.enabledCarriers.length>0&&shipping.enabledCarriers.every(id=>id==='ups')&&typeof easypost.carrierAccounts?.ups==='string'&&!!easypost.carrierAccounts.ups.trim());
 const requiredPending=[];if(!storeReady)requiredPending.push('store');if(!taxReady)requiredPending.push('register');if(!shippingReady)requiredPending.push('shipping');if(automatic&&!printerReady)requiredPending.push('printer');const ready=!blocked&&requiredPending.length===0;
 const row=(id,label,status,detail,action)=>({id,label,status,detail,...(action?{action}:{}),deferred:progress.skipped.includes(id)}),extrasReady=(register.catalog?.items||[]).length>0||(mail.mailboxes||[]).length>0;
 result.progress=progress;result.steps=[
  row('welcome','Welcome','ready','A few small steps will help you set up this store.'),
  row('store','Your store',storeReady?'ready':'pending',storeReady?'Your store details and owner PIN are saved.':'Save the store address, contact details and an owner PIN.','store'),
  row('register','Prices & payments',taxReady?'ready':'pending',taxReady?'The owner saved the register’s tax choices. Cash and enabled checks use the existing saved-receipt process.':'The owner must choose approved tax treatment for products, packing, shipping and services. ShipSimple does not guess tax rates.','register'),
  row('shipping','Shipping prices',manual?'selected':automaticConfigured&&automatic?'configured':'pending',manual?'Carrier website entry is selected. Sign in directly on the carrier website to check the store’s actual prices.':automaticConfigured&&automatic?'A live automatic connection is saved. Check a real account quote before customer use.':automatic&&easypost.configured?'The saved connection is still in test mode or needs account review. Test prices cannot be used for a real customer charge.':'Choose existing carrier websites or connect approved automatic shipping accounts.','shipping'),
  row('printer','Your label printer',printerReady?'ready':automatic?'pending':'optional',printerReady?'A physical 4 × 6 printer test was accepted previously. Check the printer and label stock on this PC before use.':automatic?'Choose this PC’s Zebra and inspect its physical 4 × 6 test before automatic label purchases.':'Set up this PC’s label printer when you are ready. Each register keeps its own printer.','printer'),
  row('extras','Products & mailboxes',extrasReady?'configured':'optional',extrasReady?'Products or mailbox numbers are saved. You can manage them from the counter’s usual tools.':'Add retail items or mailbox numbers if the store uses them. You may finish these later.','extras'),
  row('finish','Ready to begin',ready?'ready':'pending',ready?'The required saved setup is complete. Live accounts and physical devices still need the store’s actual checks.':'Some setup still needs attention. Save your progress and return whenever you are ready.','counter')
 ];result.summary={ready,requiredPending,protectedAvailable,websiteLoginVerified:false,automaticAccountVerified:false};return result;
}
