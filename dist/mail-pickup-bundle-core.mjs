// Package selection is explicit. Names never select or merge customer records.
export const PICKUP_BUNDLE_LIMITS=Object.freeze({packages:20,receipts:2500,receiptBytes:128*1024,draftBytes:64*1024,settlements:1000});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const SHA=/^[a-f0-9]{64}$/;
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const bad=message=>{throw Object.assign(Error(message),{name:'MailServicesError',code:'PICKUP_BUNDLE_INVALID',status:400});};
export function pickupKeys(value,allowed,required=allowed){if(!object(value)||Object.keys(value).some(k=>!allowed.includes(k))||required.some(k=>!Object.hasOwn(value,k)))bad('Open the original selected packages again.');}
export function pickupId(v){if(typeof v!=='string'||!UUID.test(v))bad('Choose an original saved package reference.');return v;}
export function pickupText(v,max=100){if(typeof v!=='string'||v.length>max||/[\u0000-\u001f\u007f-\u009f<>]/u.test(v))bad('Keep package pickup details as short, plain text.');return v;}
export const pickupNameKey=value=>String(value).trim().normalize('NFC').toLocaleLowerCase('en-US');
export const pickupTrackingKey=value=>String(value).trim().toUpperCase().replace(/[ -]/g,'');
export function pickupPackageIds(ids,{minimum=2}={}){if(!Array.isArray(ids)||ids.length<minimum||ids.length>PICKUP_BUNDLE_LIMITS.packages||new Set(ids).size!==ids.length)bad(`Choose ${minimum} to ${PICKUP_BUNDLE_LIMITS.packages} different packages.`);return ids.map(pickupId);}
export function commonPickupNames(lists){if(!Array.isArray(lists)||!lists.length)return [];const other=lists.slice(1).map(list=>new Set(list.map(pickupNameKey)));return [...new Map(lists[0].map(name=>[pickupNameKey(name),name])).entries()].filter(([key])=>key&&other.every(set=>set.has(key))).map(([,name])=>name);}
export function validatePickupScans(value,ids){if(!Array.isArray(value)||value.length!==ids.length)bad('Scan or enter the exact tracking number for every selected package.');const seen=new Set();return value.map(row=>{pickupKeys(row,['packageId','trackingNumber']);pickupId(row.packageId);pickupText(row.trackingNumber,100);if(!ids.includes(row.packageId)||seen.has(row.packageId)||!pickupTrackingKey(row.trackingNumber))bad('Check every selected physical package once.');seen.add(row.packageId);return {...row};});}
export function validatePickupBundleDraft(value){
 pickupKeys(value,['version','packageIds','query','pickedUpBy','scanReferences','earlierScanReferences','pendingPickupRequestId'],['version','packageIds','query','pickedUpBy','scanReferences']);
 if(value.version!==1)bad('Open a supported package pickup draft.');const packageIds=pickupPackageIds(value.packageIds,{minimum:0});pickupText(value.query,120);pickupText(value.pickedUpBy,100);
 if(!Array.isArray(value.scanReferences)||value.scanReferences.length>packageIds.length)bad('Keep a scan reference only for a selected package.');const seen=new Set();
 for(const row of value.scanReferences){pickupKeys(row,['packageId','trackingNumber']);pickupId(row.packageId);pickupText(row.trackingNumber,100);if(!packageIds.includes(row.packageId)||seen.has(row.packageId))bad('Keep each selected package scan once.');seen.add(row.packageId);}
 if(value.earlierScanReferences!==undefined){if(!Array.isArray(value.earlierScanReferences)||value.earlierScanReferences.length>packageIds.length)bad('Keep only earlier scan references for selected packages.');const oldIds=new Set();for(const row of value.earlierScanReferences){pickupKeys(row,['packageId','trackingNumber']);pickupId(row.packageId);pickupText(row.trackingNumber,100);if(!packageIds.includes(row.packageId)||oldIds.has(row.packageId))bad('Keep an earlier scan reference only once.');oldIds.add(row.packageId);}}
 if(value.pendingPickupRequestId!==undefined)pickupId(value.pendingPickupRequestId);
 if(new TextEncoder().encode(JSON.stringify(value)).length>PICKUP_BUNDLE_LIMITS.draftBytes)bad('This pickup draft is too large. Keep up to 20 packages in one group.');return structuredClone(value);
}
export function pickupBundleDraftMatchesReceipt(data,receipt){try{validatePickupBundleDraft(data);const scans=validatePickupScans(data.scanReferences,data.packageIds);return data.pendingPickupRequestId===receipt.requestId&&pickupNameKey(data.pickedUpBy)===pickupNameKey(receipt.pickedUpBy)&&JSON.stringify(data.packageIds)===JSON.stringify(receipt.packageIds)&&scans.every(scan=>receipt.packages?.some(row=>row.id===scan.packageId&&pickupTrackingKey(row.trackingNumber)===pickupTrackingKey(scan.trackingNumber)));}catch{return false;}}
export function pickupSha(value){if(typeof value!=='string'||!SHA.test(value))bad('The original package review changed. Review these packages again.');return value;}
