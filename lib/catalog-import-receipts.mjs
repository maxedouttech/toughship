const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i,SHA=/^[a-f0-9]{64}$/;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&Object.keys(value).every(key=>keys.includes(key));
const plain=(value,max)=>typeof value==='string'&&!!value.trim()&&value.length<=max&&!/[\u0000-\u001f\u007f-\u009f<>]/u.test(value);
const fail=()=>{throw Object.assign(new Error('The protected inventory import receipt needs review. Original inventory records were kept.'),{name:'RegisterError',code:'REGISTER_STORAGE_UNAVAILABLE',status:500});};
export function validateCatalogImportSummary(value){
 const keys=['added','updated','unchanged','total','preserved','removed'];
 if(!exact(value,keys)||keys.some(key=>!Number.isSafeInteger(value[key])||value[key]<0||value[key]>500)||value.total!==value.added+value.updated+value.unchanged||value.total+value.removed>500)fail();
 return value;
}
export function validateCatalogImportReceipt(record){
 if(!exact(record,['id','requestId','requestFingerprint','contentFingerprint','submissionFingerprint','summary','catalogRevision','catalogFingerprint','createdAt','actor','stationId','stationName'])||!UUID.test(record.id||'')||record.requestId!==record.id||!SHA.test(record.requestFingerprint||'')||!SHA.test(record.contentFingerprint||'')||!SHA.test(record.submissionFingerprint||'')||!SHA.test(record.catalogFingerprint||'')||!Number.isSafeInteger(record.catalogRevision)||record.catalogRevision<0||!Number.isSafeInteger(record.createdAt)||record.createdAt<0||!UUID.test(record.stationId||'')||!plain(record.stationName,40)||!object(record.actor)||Object.keys(record.actor).some(key=>!['kind','staffId','name','role'].includes(key))||!['staff','owner'].includes(record.actor.kind)||!plain(record.actor.name,100)||record.actor.kind==='staff'&&!UUID.test(record.actor.staffId||'')||record.actor.staffId!==undefined&&!UUID.test(record.actor.staffId)||record.actor.role!==undefined&&!plain(record.actor.role,40))fail();
 validateCatalogImportSummary(record.summary);return record;
}
