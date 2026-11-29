import {resolveStorageTarget} from './storage-target.mjs';
import {selectTrackingMetadata,readTrackingInbox} from './tracking-inbox-reader.mjs';
import {selectScheduledTrackingCandidates} from './tracking-scheduler.mjs';
import {trackingHint,trackingBytes,trackingFail} from './tracking-observations.mjs';
import {createTrackingAdmissionRegistry,assertTrackingAuthorization} from './tracking-store-admission.mjs';
import {jsonByteLength} from './json-byte-length.mjs';
import {createShippingHistoryTracker,captureShippingHistory,memoryHistoryOriginal,readShippingHistoryFile} from './shipping-history-capture.mjs';
import {createAccountingSourceTracker,createAccountingPublicationGuard} from './accounting-source-guard.mjs';
import {accountingShipmentView} from './accounting-context.mjs';
import {validateShippingSourceRecord} from './shipping-source-binding.mjs';
import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {validateUntrackedPostageRecord,validateUntrackedPostageRecords} from './usps-mail-label.mjs';
import {validateUpsRasterRecord} from './ups-label-raster.mjs';
import {shipmentHistoryProjection,historyHash,MAX_HISTORY_RECORDS,MAX_HISTORY_PROJECTION_BYTES} from './shipment-history.mjs';
import {randomUUID} from 'node:crypto';
import {mkdir,open,readFile,readdir,unlink} from './storage-fs.mjs';
import {readFileSync,lstatSync,existsSync,realpathSync} from './storage-fs-sync.mjs';
import path from 'node:path';
import {createWindowsCipher, restrictWindowsDirectory, decryptProtectedValues} from './store.mjs';
import {shipmentPackageCount, shipmentPackageSummaries, shipmentTrackingNumbers, shipmentRecoveryTrackingNumbers} from './shipment-summary.mjs';

export const MAX_SHIPMENT_RECORD_BYTES = 8 * 1024 * 1024;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export class ShipmentStoreError extends Error {
  constructor(code, message, {status = 500, existingId = null, needsManualCheck = false} = {}) {
    super(message); this.name = 'ShipmentStoreError'; this.code = code; this.status = status;
    this.existingId = existingId; this.needsManualCheck = needsManualCheck;
  }
}

function failure() {return new ShipmentStoreError('SHIPMENT_STORAGE_UNAVAILABLE', 'Saved shipping records could not be read or updated. Check the Windows account and secure storage. Do not buy the shipment again; check its saved status and carrier account first.', {needsManualCheck: true});}
const copy = value => structuredClone(value);
function validId(id) {
  if (typeof id !== 'string' || !UUID.test(id)) throw new ShipmentStoreError('INVALID_SHIPMENT_ID', 'The saved shipment ID is invalid.', {status: 400});
  return id.toLowerCase();
}
function normalizeRecord(input, {maxRecordBytes, previous = null, now}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ShipmentStoreError('INVALID_SHIPMENT_RECORD', 'The shipping record is invalid.', {status: 400});
  let record;
  try {record = copy(input);} catch {throw new ShipmentStoreError('INVALID_SHIPMENT_RECORD', 'The shipping record is invalid.', {status: 400});}
  record.id = validId(record.id || previous?.id || randomUUID());
  if (typeof record.quoteId !== 'string' || !record.quoteId.trim() || record.quoteId.length > 200 || /[\u0000-\u001f\u007f]/.test(record.quoteId)) throw new ShipmentStoreError('INVALID_QUOTE_ID', 'The shipping record needs its original quote ID.', {status: 400});
  if (previous && (record.id !== previous.id || record.quoteId !== previous.quoteId)) throw new ShipmentStoreError('IMMUTABLE_SHIPMENT_ID', 'A saved shipment and its quote ID cannot be changed.', {status: 409});
  validateUntrackedPostageRecord(record,{previous});
  validateUpsRasterRecord(record,{previous});validateShippingSourceRecord(record,{previous});
  record.createdAt = previous ? previous.createdAt : record.createdAt ?? now();
  record.updatedAt = now();
  let json;
  try {json = JSON.stringify(record);} catch {throw new ShipmentStoreError('INVALID_SHIPMENT_RECORD', 'The shipping record is invalid.', {status: 400});}
  if (Buffer.byteLength(json, 'utf8') > maxRecordBytes) throw new ShipmentStoreError('SHIPMENT_RECORD_TOO_LARGE', 'The carrier documents exceed the secure shipment record limit. Keep the original carrier response and ask the setup person to review this shipment.', {status: 413, needsManualCheck: true});
  return JSON.parse(json);
}
/** Trusted, read-only reservation against this store's native record ceiling.
 * Reuse native normalization without generating an ID, reading the clock or
 * mutating/publishing anything. The complete caller candidate owns its stamp. */
function assertUpdateCapacity(candidate,{previous,maxRecordBytes,reservedBytes=0}){
  if(!Number.isSafeInteger(reservedBytes)||reservedBytes<0||reservedBytes>maxRecordBytes)throw new ShipmentStoreError('INVALID_SHIPMENT_CAPACITY_RESERVATION','Use a bounded original shipment capacity reservation.',{status:400});
  if(!candidate||candidate.id!==previous.id||candidate.quoteId!==previous.quoteId||!Object.hasOwn(candidate,'updatedAt'))throw new ShipmentStoreError('INVALID_SHIPMENT_RECORD','Capacity review requires the complete original shipment and proposed timestamp.',{status:400});
  const stamp=copy(candidate.updatedAt),normalized=normalizeRecord(candidate,{maxRecordBytes,previous,now:()=>stamp});
  if(Buffer.byteLength(JSON.stringify(normalized),'utf8')+reservedBytes>maxRecordBytes)throw new ShipmentStoreError('SHIPMENT_RECORD_TOO_LARGE','There is not enough secure record space for this complete update. Keep the original labels and documents.',{status:413,needsManualCheck:true});
  return true;
}
function metadata(record, pendingWrite = false) {
  const result = {id: record.id, quoteId: record.quoteId, createdAt: record.createdAt, updatedAt: record.updatedAt};
  for (const key of ['kind', 'carrier', 'status', 'trackingNumber', 'serviceName', 'printStatus', 'ticketNumber', 'source', 'saleId', 'receiptNumber', 'paymentSource']) if (typeof record[key] === 'string') result[key] = record[key].slice(0, 200);
  for (const key of ['customerTotalCents', 'shippingCustomerTotalCents', 'packingTotalCents', 'packingCostCents', 'carrierEstimateCents', 'carrierChargeCents', 'staffReportedCarrierCostCents', 'windowsJobId']) if (Number.isSafeInteger(record[key]) && record[key] >= 0) result[key] = record[key];
  if(record.packingCostCents===null)result.packingCostCents=null;
  if(Array.isArray(record.packingLines))result.packingLineCount=record.packingLines.length;
  if (record.payment && typeof record.payment === 'object') result.payment = {confirmed: record.payment.confirmed === true,...(record.payment.source==='shipsimple_register'?{source:'shipsimple_register',...(typeof record.saleId==='string'?{saleId:record.saleId}:{})}:{})};
  if (record.externalCompletionConfirmed !== undefined) result.externalCompletionConfirmed = record.externalCompletionConfirmed === true;
  if(record.kind==='untracked_postage')result.carrierReference=record.shipment.carrierOptions.remoteId;
  result.packageCount = shipmentPackageCount(record);
  result.packages = shipmentPackageSummaries(record);
  result.trackingNumbers = shipmentTrackingNumbers(record);
  result.recoveryTrackingNumbers = shipmentRecoveryTrackingNumbers(record);
  result.labelCount = Array.isArray(record.labels) ? record.labels.length : 0;
  const tracking=trackingHint(record);if(tracking)result.trackingHint=tracking;
  result.reportSchemaVersion = 2;
  if (pendingWrite) result.storageStatus = 'incomplete';
  return result;
}
function checkedLimit(limit) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new ShipmentStoreError('INVALID_LIST_LIMIT', 'Use a shipment history limit from 1 to 100.', {status: 400});
  return limit;
}
function newestFirst(a, b) {return Number(new Date(b.createdAt)) - Number(new Date(a.createdAt));}

// Read-only evidence must never turn an already committed save into an error.
function accountingFactsChanged(previous,next){try{return JSON.stringify(accountingShipmentView(previous))!==JSON.stringify(accountingShipmentView(next));}catch{return true;}}

function commitCheck(authorizeNow){const value=authorizeNow?.();if(value?.then){Promise.resolve(value).catch(()=>{});throw new ShipmentStoreError('SHIPMENT_AUTHORIZATION_REQUIRED','The original payment check must finish before saving.',{status:401});}if(value===false)throw new ShipmentStoreError('SHIPMENT_AUTHORIZATION_REQUIRED','The original payment approval ended before saving.',{status:401});}
async function atomicWrite(directory, filename, content, authorizeNow) {
  const temporary = path.join(directory, `.shipment-${randomUUID()}.tmp`);
  let file;
  try {
    file = await open(temporary, 'wx', 0o600);
    await file.writeFile(content, 'utf8'); await file.sync(); await file.close(); file = null;
    commitCheck(authorizeNow);await rename(temporary, filename,{authorizeNow:()=>{commitCheck(authorizeNow);return true;}});
  } finally {await file?.close().catch(() => {}); await unlink(temporary).catch(() => {});}
}

export async function createShipmentStore(options = {}) {
  const {directory}=resolveStorageTarget(options,{name:'createShipmentStore',supportsMemory:false});
  let {cipher,restrictPermissions=true,maxRecordBytes=MAX_SHIPMENT_RECORD_BYTES,maxIndexBytes=MAX_SHIPMENT_RECORD_BYTES,now=()=>Date.now()}=options;
  if (!Number.isSafeInteger(maxRecordBytes) || maxRecordBytes < 256 || maxRecordBytes > MAX_SHIPMENT_RECORD_BYTES) throw new Error('Invalid shipment record size limit.');
  if (!Number.isSafeInteger(maxIndexBytes) || maxIndexBytes < 256 || maxIndexBytes > MAX_SHIPMENT_RECORD_BYTES) throw new Error('Invalid shipment index size limit.');
  cipher ??= createWindowsCipher({maxBytes: MAX_SHIPMENT_RECORD_BYTES});
  if (!cipher.id || typeof cipher.encrypt !== 'function' || typeof cipher.decrypt !== 'function') throw new Error('An explicit secure storage cipher is required.');
  await mkdir(directory, {recursive: true, mode: 0o700});
  if (restrictPermissions) await restrictWindowsDirectory(directory);
  const indexFile = path.join(directory, 'index.protected.json');
  const recordFile = id => path.join(directory, `${validId(id)}.protected.json`);
  let index = {version: 1, records: []},knownIndexDigest=null;
  const cache = new Map(),historyCache=new Map(),accountingPublications=new Map();
  let queue = Promise.resolve(),publication;const accounting=createAccountingSourceTracker({checkPublication:()=>publication?.assertCurrent()}),shippingHistory=createShippingHistoryTracker({checkPublication:()=>publication?.assertCurrent()});

  // This cache is evidence of our own checked native publications, never a
  // fallback to an older financial body. Eviction requires a fresh review.
  function rememberAccountingPublication(id){try{const proof=createAccountingPublicationGuard({files:[{filename:recordFile(id),maxBytes:maxRecordBytes*2}]});proof.assertCurrent();accountingPublications.delete(id);accountingPublications.set(id,proof);if(accountingPublications.size>128)accountingPublications.delete(accountingPublications.keys().next().value);}catch{accountingPublications.delete(id);}}
  function captureAccountingReadGuard(){const original=accounting.capture(),files=new Map(),guard={};
    const assertDeliveryCurrent=()=>{original.assertDeliveryCurrent();for(const[id,proof]of files){try{proof.assertCurrent();}catch(error){const native=accountingPublications.get(id);if(!native)throw error;native.assertCurrent();files.set(id,native);}}original.assertDeliveryCurrent();return true;};
    Object.defineProperties(guard,{digest:{value:original.digest},assertCurrent:{value:original.assertCurrent},assertDeliveryCurrent:{value:assertDeliveryCurrent},forget:{value:id=>files.delete(id)},read:{value:id=>{id=validId(id);return serialize(async()=>{original.assertCurrent();if(!files.has(id)&&files.size>=10002)throw new ShipmentStoreError('ACCOUNTING_SOURCE_LIMIT','Choose a shorter shipment export range. The original records were kept.',{status:413});const proof=createAccountingPublicationGuard({files:[{filename:recordFile(id),maxBytes:maxRecordBytes*2}]});proof.assertCurrent();const record=await readRecord(id,{fresh:true});original.assertCurrent();proof.assertCurrent();files.set(id,proof);return record;});}}});return Object.freeze(guard);
  }

  async function encrypt(value, kind) {
    const text = JSON.stringify(value);
    if (Buffer.byteLength(text, 'utf8') > (kind==='index'?maxIndexBytes:MAX_SHIPMENT_RECORD_BYTES)) throw new ShipmentStoreError('SHIPMENT_STORAGE_FULL', 'The protected shipment index is full. Ask the setup person to archive records before buying more shipments.', {status: 507});
    return JSON.stringify({format: 'shipsimple-shipment-store-v1', kind, cipher: cipher.id, ciphertext: await cipher.encrypt(text)});
  }
  async function decrypt(filename, kind, {authorizeNow,onHydrationBytes}={}) {
    commitCheck(authorizeNow);const raw = await readFile(filename, 'utf8');commitCheck(authorizeNow);if(kind==='index')knownIndexDigest=historyHash(raw);
    if (Buffer.byteLength(raw, 'utf8') > 16 * 1024 * 1024) throw failure();
    const envelope = JSON.parse(raw);
    if (envelope.format !== 'shipsimple-shipment-store-v1' || envelope.kind !== kind || envelope.cipher !== cipher.id || typeof envelope.ciphertext !== 'string') throw failure();
    const text = await cipher.decrypt(envelope.ciphertext);commitCheck(authorizeNow);
    if (Buffer.byteLength(text, 'utf8') > (kind==='index'?maxIndexBytes:MAX_SHIPMENT_RECORD_BYTES)) throw failure();
    onHydrationBytes?.(Buffer.byteLength(text,'utf8'));return JSON.parse(text);
  }
  function cacheRecord(record) {
    historyCache.delete(record.id);
    cache.delete(record.id); cache.set(record.id, copy(record));
    if (cache.size > 8) cache.delete(cache.keys().next().value);
  }
  async function writeIndex(next,authorizeNow) {
    const finishHistory=shippingHistory.beginWrite();try{
    commitCheck(authorizeNow);const content=await encrypt(next, 'index');await atomicWrite(directory,indexFile,content,authorizeNow);
    index=copy(next);knownIndexDigest=historyHash(content);publication?.refresh();return knownIndexDigest;
    }finally{finishHistory();}
  }
  async function readRecord(id, {fresh = false,authorizeNow,onHydrationBytes} = {}) {
    let accessFailure;const check=()=>{try{commitCheck(authorizeNow);}catch(error){accessFailure=error;throw error;}};check();id = validId(id);
    const entry = index.records.find(item => item.id === id);
    if (!entry) return null;
    // A pending journal entry may have reached the full-record rename before
    // interruption. Its disk contents, rather than an earlier cached value,
    // determine whether the old or new state actually persisted.
    fresh ||= entry.storageStatus === 'incomplete';
    if (!fresh && cache.has(id)) return copy(cache.get(id));
    if (fresh) cache.delete(id);
    try {
      const record = await decrypt(recordFile(id), 'record',{authorizeNow:check,onHydrationBytes});check();
      if (record.id !== id || record.quoteId !== entry.quoteId || record.createdAt == null) throw failure();
      validateUntrackedPostageRecord(record);validateUpsRasterRecord(record);validateShippingSourceRecord(record);cacheRecord(record); return copy(record);
    } catch(error) {if(error===accessFailure)throw error;throw new ShipmentStoreError('SHIPMENT_REQUIRES_REVIEW', 'This saved shipment is incomplete or unreadable. Do not buy it again. Ask the setup person to check the protected record and carrier account.', {existingId: id, needsManualCheck: true});}
  }
  function serialize(operation) {
    const result = queue.then(operation); queue = result.catch(() => {}); return result;
  }
  async function reconcileIndex({migrateLegacy = false} = {}) {
    let changed = false;
    const reconciled = [];
    for (const entry of index.records) {
      const pending = entry.storageStatus === 'incomplete';
      if (!pending && !(migrateLegacy && (entry.reportSchemaVersion !== 2 || !Number.isInteger(entry.packageCount)))) {reconciled.push(entry); continue;}
      let next;
      try {next = metadata(await readRecord(entry.id, {fresh: pending}));}
      catch (error) {
        // A reserved create can legitimately have no full file. Preserve the
        // reservation and its visible review flag; never infer completion.
        if (!pending) throw error;
        next = entry;
      }
      reconciled.push(next);
      if (JSON.stringify(next) !== JSON.stringify(entry)) changed = true;
    }
    if (changed) {
      try {await writeIndex({...index, records: reconciled});}
      catch {throw failure();}
    }
  }

  try {
    try {
      const loaded = await decrypt(indexFile, 'index');
      if (loaded.version !== 1 || !Array.isArray(loaded.records)) throw failure();
      const ids = new Set(), quoteIds = new Set();
      for (const item of loaded.records) {
        validId(item.id);
        if (typeof item.quoteId !== 'string' || ids.has(item.id) || quoteIds.has(item.quoteId)) throw failure();
        ids.add(item.id); quoteIds.add(item.quoteId);
      }
      index = loaded;
    } catch (error) {if (error.code !== 'ENOENT') throw error;}
    const files = await readdir(directory);
    const diskIds = files.filter(name => /^[a-f0-9-]{36}\.protected\.json$/i.test(name)).map(name => name.slice(0, 36).toLowerCase());
    const known = new Set(index.records.map(item => item.id));
    if (diskIds.some(id => !known.has(id))) throw failure();
    const disk = new Set(diskIds);
    if (index.records.some(item => !disk.has(item.id) && item.storageStatus !== 'incomplete')) throw failure();
    await reconcileIndex();
  } catch {throw failure();}

  publication=createAccountingPublicationGuard({files:[{filename:indexFile,maxBytes:16*1024*1024}],directories:[directory]});
  function trackingIndexHead(){const info=lstatSync(directory);if(info.isSymbolicLink()||!info.isDirectory()||realpathSync(directory).toLowerCase()!==directory.toLowerCase())throw failure();if(!existsSync(indexFile)){if(knownIndexDigest===null&&!index.records.length)return historyHash(null);throw failure();}const file=lstatSync(indexFile);if(file.isSymbolicLink()||!file.isFile()||file.size>16*1024*1024)throw failure();const digest=historyHash(readFileSync(indexFile));if(digest!==knownIndexDigest)trackingFail('TRACKING_INDEX_CHANGED','The protected saved-shipment index changed outside this source. Reopen the original store.');return digest;}
  const trackingAdmissions=createTrackingAdmissionRegistry({
    maxRecordBytes,maxIndexBytes,indexHead:trackingIndexHead,
    normalize:(candidate,previous)=>normalizeRecord(candidate,{maxRecordBytes,previous,now:()=>candidate.updatedAt}),
    indexBudget:(previous,candidate)=>({
      pending:trackingBytes({...index,records:index.records.map(row=>row.id===previous.id?metadata(previous,true):row)}),
      final:trackingBytes({...index,records:index.records.map(row=>row.id===previous.id?metadata(candidate):row)})
    })
  });
  function trackingGuard(id,{authorizeNow}={},indexed=false){id=validId(id);assertTrackingAuthorization(authorizeNow);return serialize(async()=>{assertTrackingAuthorization(authorizeNow);trackingIndexHead();const proof=createAccountingPublicationGuard({files:[{filename:recordFile(id),maxBytes:maxRecordBytes*2}]});proof.assertCurrent();let hydrationBytes=0;const record=await readRecord(id,{fresh:true,authorizeNow:()=>assertTrackingAuthorization(authorizeNow),onHydrationBytes:bytes=>hydrationBytes=bytes});assertTrackingAuthorization(authorizeNow);proof.assertCurrent();trackingIndexHead();if(!record)throw new ShipmentStoreError('SHIPMENT_NOT_FOUND','Open the original saved shipment.',{status:404});const assertRecord=()=>{proof.assertCurrent();trackingIndexHead();return true;};if(indexed)return trackingAdmissions.capture({record,assertRecord,authorizeNow});return Object.freeze({record:copy(record),recordBytes:hydrationBytes,assertCurrent(){assertTrackingAuthorization(authorizeNow);return assertRecord();}});});}
  return {
    directory,
    captureAccountingReadGuard,
    scheduledTrackingCandidates({at,skip,authorizeNow}){return serialize(async()=>{const check=()=>assertTrackingAuthorization(authorizeNow);check();const head=trackingIndexHead(),ids=selectScheduledTrackingCandidates(index.records,{at,skip,authorizeNow:check});if(trackingIndexHead()!==head)trackingFail('TRACKING_INDEX_CHANGED','Saved history changed before its automatic tracking check.');return ids;});},
    trackingInboxPage(input,{authorizeNow}={}){return readTrackingInbox({input,authorizeNow,maxRecordBytes,headNow:trackingIndexHead,select:query=>serialize(async()=>{assertTrackingAuthorization(authorizeNow);const head=trackingIndexHead(),selected=selectTrackingMetadata(index.records,query,head,()=>assertTrackingAuthorization(authorizeNow));if(trackingIndexHead()!==head)trackingFail('TRACKING_PAGE_CHANGED','Saved history changed during this local page.');return selected;}),read:id=>trackingGuard(id,{authorizeNow},false)});},
    getTrackingReadGuard(id,options){return trackingGuard(id,options,false);},
    getTrackingUpdateGuard(id,options){return trackingGuard(id,options,true);},
    commitTrackingUpdate(admission,candidate,{authorizeNow}={}){return this.update(trackingAdmissions.id(admission),()=>candidate,{authorizeNow,trackingAdmission:admission});},
    captureShippingHistoryReadGuard({authorizeNow,maxOriginalBytes}={}){return captureShippingHistory({tracker:shippingHistory,entries:index.records,recordFile,maxFileBytes:16*1024*1024,authorizeNow,maxOriginalBytes,readOriginal:(entry,check,byteBudget)=>serialize(async()=>{
      check();let raw;try{raw=await readShippingHistoryFile(recordFile(entry.id),{maxBytes:Math.min(16*1024*1024,byteBudget.maxBytes),observeBytes:byteBudget.observeBytes,check});}catch(error){check();if(error.code==='ENOENT'&&entry.storageStatus)return {record:entry,hash:historyHash(entry)};if(error.name==='ShippingOverviewError')throw error;throw failure();}check();if(raw.length>16*1024*1024)throw failure();let envelope;try{envelope=JSON.parse(raw.toString('utf8'));if(envelope.format!=='shipsimple-shipment-store-v1'||envelope.kind!=='record'||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')throw failure();}catch{throw failure();}
      check();const text=await cipher.decrypt(envelope.ciphertext);check();if(typeof text!=='string'||Buffer.byteLength(text)>maxRecordBytes)throw failure();const record=JSON.parse(text);if(record.id!==entry.id||record.quoteId!==entry.quoteId||record.createdAt==null)throw failure();validateUntrackedPostageRecord(record);validateUpsRasterRecord(record);validateShippingSourceRecord(record);return {record,hash:historyHash(raw)};
    })});},
    async create(input,{authorizeNow}={}) {
      const finish=accounting.beginWrite(),finishHistory=shippingHistory.beginWrite();return serialize(async () => {try{
        commitCheck(authorizeNow);
        const record = normalizeRecord(input, {maxRecordBytes, now});
        const readRecordsBounded=async(ids,options)=>{const out=[];for(let i=0;i<ids.length;i+=16)out.push(...await Promise.all(ids.slice(i,i+16).map(entryId=>readRecord(entryId,options))));return out;};
        if(record.kind==='untracked_postage')validateUntrackedPostageRecords([record,...(await readRecordsBounded(index.records.filter(item=>item.kind==='untracked_postage').map(item=>item.id))).filter(Boolean)]);
        const existing = index.records.find(item => item.quoteId === record.quoteId || item.id === record.id);
        if (existing) throw new ShipmentStoreError('DUPLICATE_QUOTE', 'This quote already has a saved shipment. Open that shipment instead of buying another label.', {status: 409, existingId: existing.id, needsManualCheck: true});
        // Reserve the quote durably before creating the full record. A crash or
        // failed disk write cannot silently make the same quote purchasable again.
        await writeIndex({...index, records: [...index.records, metadata(record, true)]},authorizeNow);
        try {
          await atomicWrite(directory, recordFile(record.id), await encrypt(record, 'record'),authorizeNow);
          cacheRecord(record);rememberAccountingPublication(record.id);
          await writeIndex({...index, records: index.records.map(item => item.id === record.id ? metadata(record) : item)});
          return copy(record);
        } catch {throw failure();}
      }finally{finish();finishHistory();}});
    },
    async get(id) {await queue; return readRecord(id);},
    getDraftCompletionGuard(id) {id=validId(id);return serialize(async()=>{const record=await readRecord(id,{fresh:true});if(!record)throw new ShipmentStoreError('SHIPMENT_NOT_FOUND','Open the original saved shipment before closing this draft.',{status:404});const filename=recordFile(id),info=lstatSync(filename);if(info.isSymbolicLink()||!info.isFile()||info.size>maxRecordBytes*2)throw failure();const digest=historyHash(readFileSync(filename)),assertCurrent=()=>{const current=lstatSync(filename);if(current.isSymbolicLink()||!current.isFile()||current.size>maxRecordBytes*2||historyHash(readFileSync(filename))!==digest)throw new ShipmentStoreError('DRAFT_SOURCE_CHANGED','The saved shipment changed. Check its current saved status before closing this draft.',{status:409});return true;};return {record:copy(record),assertCurrent,assertUpdateCapacity(candidate,{reservedBytes=0}={}){assertCurrent();assertUpdateCapacity(candidate,{previous:record,maxRecordBytes,reservedBytes});assertCurrent();return true;}};});},
    getRescueReviewGuard(ids){if(!Array.isArray(ids)||ids.length>128||new Set(ids).size!==ids.length)throw new ShipmentStoreError('RESCUE_REVIEW_INVALID','Reopen the rescue action list.',{status:400});ids=ids.map(validId);return serialize(async()=>{const values=[];for(let i=0;i<ids.length;i+=16)values.push(...await Promise.all(ids.slice(i,i+16).map(id=>readRecord(id,{fresh:true}))));if(values.some(value=>!value))throw new ShipmentStoreError('RESCUE_REVIEW_SOURCE_CHANGED','An original rescue shipment is missing. Its purchase stop is kept.',{status:409});const digest=filename=>{if(!existsSync(filename))return null;const info=lstatSync(filename);if(info.isSymbolicLink()||!info.isFile()||info.size>(filename===indexFile?34*1024*1024:maxRecordBytes*2))throw failure();return historyHash(readFileSync(filename));},files=[indexFile,...ids.map(recordFile)],proof=files.map(filename=>[filename,digest(filename)]);return {records:copy(values),allMetadata:copy(index.records),assertCurrent(){for(const[filename,expected]of proof)if(digest(filename)!==expected)throw new ShipmentStoreError('RESCUE_REVIEW_SOURCE_CHANGED','The original shipment status changed during owner review. Show the latest saved status.',{status:409});return true;}};});},
    async findByQuoteId(quoteId) {
      await queue;
      const existing = index.records.find(item => item.quoteId === quoteId);
      return existing ? readRecord(existing.id) : null;
    },
    async update(id, mutator, {authorizeNow,trackingAdmission} = {}) {
      id = validId(id);
      const finish=accounting.beginWrite(),finishHistory=shippingHistory.beginWrite();return serialize(async () => {let relevant=true;try{
        let denied,acceptedTrackingRecord;const trackingStage=trackingAdmission===undefined?null:trackingAdmissions.begin(trackingAdmission,id);
        const check=()=>{try{commitCheck(authorizeNow);trackingStage?.check();}catch(error){denied=error;throw error;}};
        check();
        const previous = await readRecord(id);
        check();
        if (!previous) throw new ShipmentStoreError('SHIPMENT_NOT_FOUND', 'The saved shipment could not be found.', {status: 404});
        const next = copy(previous), result = await mutator(next);
        check();
        const record = normalizeRecord(result === undefined ? next : result, {maxRecordBytes, previous, now});trackingStage?.assertCandidate(record);
        if(record.kind==='untracked_postage'&&record.labels.length&&!previous.labels.length){const otherIds=index.records.filter(item=>item.id!==id&&item.kind==='untracked_postage').map(item=>item.id),others=[];for(let i=0;i<otherIds.length;i+=16)others.push(...await Promise.all(otherIds.slice(i,i+16).map(itemId=>readRecord(itemId))));validateUntrackedPostageRecords([record,...others.filter(Boolean)]);}
        try {
          // Reserve before touching the original. On restart the pending entry
          // is rebuilt from whichever complete original reached disk, so a
          // failed index update cannot leave financial history stale forever.
          const pendingHead=await writeIndex({...index, records: index.records.map(item => item.id === id ? metadata(previous, true) : item)},check);if(trackingStage)try{trackingStage.advanceOwnIndex(pendingHead);}catch(error){denied=error;throw error;}
          await atomicWrite(directory, recordFile(id), await encrypt(record, 'record'),check);if(trackingStage){trackingStage.accepted();acceptedTrackingRecord=record;}
          // The original record is now known accepted. Keep its result/index
          // repair even if the employee leaves before private reply delivery.
          cacheRecord(record);rememberAccountingPublication(record.id);
          await writeIndex({...index, records: index.records.map(item => item.id === id ? metadata(record) : item)});
          relevant=accountingFactsChanged(previous,record);
          return trackingStage?{record:copy(record),indexRepairRequired:false}:copy(record);
        } catch(error) {if(acceptedTrackingRecord)return {record:copy(acceptedTrackingRecord),indexRepairRequired:true};if(error===denied)throw error;throw failure();}
      }finally{finish(relevant);finishHistory();}});
    },
    async list({limit = 50} = {}) {checkedLimit(limit); return serialize(async () => {await reconcileIndex(); return copy(index.records).sort(newestFirst).slice(0, limit);});},
    // One consistent index snapshot, with every record and no address/label payload.
    // Upgrade older metadata once from the encrypted originals so old payment
    // attestations are retained. A private payment reference never becomes a ticket.
    async listAll() {
      return serialize(async () => {
        await reconcileIndex({migrateLegacy: true});
        return copy(index.records).sort(newestFirst);
      });
    },
    async historySnapshot({filter}={}) {return serialize(async()=>{
      const entries=index.records.filter(entry=>!filter||filter(entry)).sort(newestFirst);if(entries.length>MAX_HISTORY_RECORDS)throw new ShipmentStoreError('HISTORY_TOO_LARGE','Use a shorter date range to search this shipment history.',{status:413});
      const records=[];let projectionBytes=0,pending=[],pendingBytes=0;
      const append=(projection,entry)=>{const current={...projection,...(entry?.storageStatus?{storageStatus:entry.storageStatus}:{})};projectionBytes+=Buffer.byteLength(JSON.stringify(current));if(projectionBytes>MAX_HISTORY_PROJECTION_BYTES)throw new ShipmentStoreError('HISTORY_TOO_LARGE','Use a shorter date range to search this shipment history.',{status:413});records.push(copy(current));};
      const flush=async()=>{if(!pending.length)return;let clear;try{clear=await decryptProtectedValues(cipher,pending.map(item=>item.ciphertext),{maxBytes:MAX_SHIPMENT_RECORD_BYTES});}catch{throw failure();}for(let i=0;i<pending.length;i++){const item=pending[i];try{const record=JSON.parse(clear[i]);if(record.id!==item.entry.id||record.quoteId!==item.entry.quoteId||record.createdAt==null)throw failure();validateUntrackedPostageRecord(record);validateUpsRasterRecord(record);validateShippingSourceRecord(record);const projection=shipmentHistoryProjection(record,item.hash);historyCache.set(record.id,{hash:item.hash,projection});append(projection,item.entry);}catch(error){if(error?.code==='HISTORY_TOO_LARGE')throw error;throw failure();}}pending=[];pendingBytes=0;};
      for(const entry of entries){let bytes;try{bytes=await readFile(recordFile(entry.id));}catch{if(entry.storageStatus){append(shipmentHistoryProjection(entry,historyHash(entry)));continue;}throw failure();}if(bytes.length>16*1024*1024)throw failure();const hash=historyHash(bytes),known=historyCache.get(entry.id);if(known?.hash===hash){append(known.projection,entry);continue;}let envelope;try{envelope=JSON.parse(bytes.toString('utf8'));if(envelope.format!=='shipsimple-shipment-store-v1'||envelope.kind!=='record'||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')throw failure();}catch{throw failure();}if(pending.length>=128||pendingBytes+envelope.ciphertext.length>Math.ceil(MAX_SHIPMENT_RECORD_BYTES*4/3))await flush();pending.push({entry,hash,ciphertext:envelope.ciphertext});pendingBytes+=envelope.ciphertext.length;}
      await flush();records.sort(newestFirst);if(historyCache.size>MAX_HISTORY_RECORDS||[...historyCache.values()].reduce((sum,item)=>sum+Buffer.byteLength(JSON.stringify(item.projection)),0)>MAX_HISTORY_PROJECTION_BYTES)historyCache.clear();return {records,fingerprint:historyHash(records.map(record=>[record.id,record._sourceHash,record.storageStatus??null]))};
    });},
    async *iterate({batchSize = 100} = {}) {
      checkedLimit(batchSize); await queue;
      const ids = copy(index.records).sort(newestFirst).map(item => item.id);
      for (let offset = 0; offset < ids.length; offset += batchSize) {
        for (const id of ids.slice(offset, offset + batchSize)) yield await readRecord(id);
      }
    },
  };
}

export function createMemoryShipmentStore(initialRecords = [], {maxRecordBytes = MAX_SHIPMENT_RECORD_BYTES, maxIndexBytes = MAX_SHIPMENT_RECORD_BYTES, now = () => Date.now()} = {}) {
  if(!Number.isSafeInteger(maxIndexBytes)||maxIndexBytes<256||maxIndexBytes>MAX_SHIPMENT_RECORD_BYTES)throw new Error('Invalid shipment index size limit.');
  const records = new Map(initialRecords.map(record => {const normalized = normalizeRecord(record, {maxRecordBytes, now}); return [normalized.id, normalized];}));
  let queue = Promise.resolve();const accounting=createAccountingSourceTracker(),shippingHistory=createShippingHistoryTracker();
  function serialize(operation) {const result = queue.then(operation); queue = result.catch(() => {}); return result;}
  const memoryMetadata=new Map();let metadataBytes=0,indexRevision=0;
  function rememberMetadata(record,prepared=metadata(record)){const previous=memoryMetadata.get(record.id);if(previous)metadataBytes-=trackingBytes(previous);memoryMetadata.set(record.id,copy(prepared));metadataBytes+=trackingBytes(prepared);indexRevision++;}
  for(const record of records.values())rememberMetadata(record);
  const indexBytes=()=>trackingBytes({version:1,records:[]})+metadataBytes+Math.max(0,memoryMetadata.size-1),trackingIndexHead=()=>historyHash([indexRevision,indexBytes()]);
  const trackingAdmissions=createTrackingAdmissionRegistry({maxRecordBytes,maxIndexBytes,indexHead:trackingIndexHead,normalize:(candidate,previous)=>normalizeRecord(candidate,{maxRecordBytes,previous,now:()=>candidate.updatedAt}),indexBudget:(previous,candidate)=>{const base=indexBytes()-trackingBytes(memoryMetadata.get(previous.id));return {pending:base+trackingBytes(metadata(previous,true)),final:base+trackingBytes(metadata(candidate))};}});
  function trackingGuard(id,{authorizeNow}={},indexed=false){id=validId(id);assertTrackingAuthorization(authorizeNow);return serialize(async()=>{assertTrackingAuthorization(authorizeNow);const value=records.get(id);if(!value)throw new ShipmentStoreError('SHIPMENT_NOT_FOUND','Open the original saved shipment.',{status:404});const record=copy(value),digest=historyHash(record),assertRecord=()=>{if(!records.has(id)||historyHash(records.get(id))!==digest)trackingFail('TRACKING_SOURCE_CHANGED','The original saved shipment changed. Show its latest saved carrier report.');return true;};if(indexed)return trackingAdmissions.capture({record,assertRecord,authorizeNow});return Object.freeze({record:copy(record),recordBytes:trackingBytes(record),assertCurrent(){assertTrackingAuthorization(authorizeNow);return assertRecord();}});});}
  return {
    scheduledTrackingCandidates({at,skip,authorizeNow}){return serialize(async()=>selectScheduledTrackingCandidates(memoryMetadata.values(),{at,skip,authorizeNow:()=>assertTrackingAuthorization(authorizeNow)}));},
    trackingInboxPage(input,{authorizeNow}={}){return readTrackingInbox({input,authorizeNow,maxRecordBytes,headNow:trackingIndexHead,select:query=>serialize(async()=>{assertTrackingAuthorization(authorizeNow);if(indexBytes()>maxIndexBytes)trackingFail('TRACKING_INDEX_CAPACITY','The current saved-shipment index exceeds its supported budget. Coverage is unknown.');const head=trackingIndexHead();return selectTrackingMetadata(memoryMetadata.values(),query,head,()=>assertTrackingAuthorization(authorizeNow));}),read:id=>trackingGuard(id,{authorizeNow},false)});},
    getTrackingReadGuard(id,options){return trackingGuard(id,options,false);},
    getTrackingUpdateGuard(id,options){return trackingGuard(id,options,true);},
    commitTrackingUpdate(admission,candidate,{authorizeNow}={}){return this.update(trackingAdmissions.id(admission),()=>candidate,{authorizeNow,trackingAdmission:admission});},
    captureShippingHistoryReadGuard({authorizeNow,maxOriginalBytes}={}){return captureShippingHistory({tracker:shippingHistory,entries:[...records.values()].map(record=>metadata(record)),authorizeNow,maxOriginalBytes,recordBytes:id=>jsonByteLength(records.get(id)),readOriginal:async(entry,check)=>{check();await queue;check();return memoryHistoryOriginal(records.get(entry.id));}});},
    captureAccountingReadGuard(){const original=accounting.capture(),guard={};Object.defineProperties(guard,{digest:{value:original.digest},assertCurrent:{value:original.assertCurrent},assertDeliveryCurrent:{value:original.assertDeliveryCurrent},forget:{value:()=>{}},read:{value:async id=>{original.assertCurrent();await queue;original.assertCurrent();return copy(records.get(validId(id))||null);}}});return Object.freeze(guard);},
    create(input,{authorizeNow}={}) {const finish=accounting.beginWrite(),finishHistory=shippingHistory.beginWrite();return serialize(async () => {try{
      commitCheck(authorizeNow);
      const record = normalizeRecord(input, {maxRecordBytes, now});
      if(record.kind==='untracked_postage')validateUntrackedPostageRecords([record,...records.values()]);
      const previous = [...records.values()].find(value => value.quoteId === record.quoteId || value.id === record.id);
      if (previous) throw new ShipmentStoreError('DUPLICATE_QUOTE', 'This quote already has a saved shipment. Open that shipment instead of buying another label.', {status: 409, existingId: previous.id, needsManualCheck: true});
      const meta=metadata(record);commitCheck(authorizeNow);records.set(record.id,copy(record));rememberMetadata(record,meta);return copy(record);
    }finally{finish();finishHistory();}});},
    async get(id) {await queue; return copy(records.get(validId(id)) || null);},
    getDraftCompletionGuard(id) {id=validId(id);return serialize(async()=>{const record=records.get(id);if(!record)throw new ShipmentStoreError('SHIPMENT_NOT_FOUND','Open the original saved shipment before closing this draft.',{status:404});const digest=historyHash(record),assertCurrent=()=>{if(!records.has(id)||historyHash(records.get(id))!==digest)throw new ShipmentStoreError('DRAFT_SOURCE_CHANGED','The saved shipment changed. Check its current saved status before closing this draft.',{status:409});return true;};return {record:copy(record),assertCurrent,assertUpdateCapacity(candidate,{reservedBytes=0}={}){assertCurrent();assertUpdateCapacity(candidate,{previous:record,maxRecordBytes,reservedBytes});assertCurrent();return true;}};});},
    getRescueReviewGuard(ids){if(!Array.isArray(ids)||ids.length>128||new Set(ids).size!==ids.length)throw new ShipmentStoreError('RESCUE_REVIEW_INVALID','Reopen the rescue action list.',{status:400});ids=ids.map(validId);return serialize(async()=>{const values=ids.map(id=>records.get(id));if(values.some(value=>!value))throw new ShipmentStoreError('RESCUE_REVIEW_SOURCE_CHANGED','An original rescue shipment is missing. Its purchase stop is kept.',{status:409});const digest=()=>historyHash([...records].map(([id,value])=>[id,historyHash(value)])),proof=digest();return {records:copy(values),allMetadata:[...records.values()].map(value=>metadata(value)),assertCurrent(){if(digest()!==proof)throw new ShipmentStoreError('RESCUE_REVIEW_SOURCE_CHANGED','The original shipment status changed during owner review. Show the latest saved status.',{status:409});return true;}};});},
    async findByQuoteId(quoteId) {await queue; return copy([...records.values()].find(record => record.quoteId === quoteId) || null);},
    update(id, mutator, {authorizeNow,trackingAdmission} = {}) {id = validId(id);const finish=accounting.beginWrite(),finishHistory=shippingHistory.beginWrite();return serialize(async () => {let relevant=true;try{
      const trackingStage=trackingAdmission===undefined?null:trackingAdmissions.begin(trackingAdmission,id),check=()=>{commitCheck(authorizeNow);trackingStage?.check();};check();
      const previous = records.get(id); if (!previous) throw new ShipmentStoreError('SHIPMENT_NOT_FOUND', 'The saved shipment could not be found.', {status: 404});
      const next = copy(previous), result = await mutator(next);
      check();
      const record = normalizeRecord(result === undefined ? next : result, {maxRecordBytes, previous, now});trackingStage?.assertCandidate(record);
      if(record.kind==='untracked_postage'&&record.labels.length&&!previous.labels.length)validateUntrackedPostageRecords([record,...[...records.values()].filter(item=>item.id!==id)]);
      relevant=accountingFactsChanged(previous,record);
      const meta=metadata(record);check();records.set(id,copy(record));rememberMetadata(record,meta);trackingStage?.accepted();return trackingStage?{record:copy(record),indexRepairRequired:false}:copy(record);
    }finally{finish(relevant);finishHistory();}});},
    async list({limit = 50} = {}) {checkedLimit(limit); await queue; return [...records.values()].map(record => metadata(record)).sort(newestFirst).slice(0, limit);},
    async listAll() {await queue; return [...records.values()].map(record => metadata(record)).sort(newestFirst);},
    async historySnapshot({filter}={}){return serialize(async()=>{const values=[...records.values()].filter(record=>!filter||filter(record)).sort(newestFirst);if(values.length>MAX_HISTORY_RECORDS)throw new ShipmentStoreError('HISTORY_TOO_LARGE','Use a shorter date range to search this shipment history.',{status:413});const projected=values.map(record=>shipmentHistoryProjection(record));if(Buffer.byteLength(JSON.stringify(projected))>MAX_HISTORY_PROJECTION_BYTES)throw new ShipmentStoreError('HISTORY_TOO_LARGE','Use a shorter date range to search this shipment history.',{status:413});return {records:projected,fingerprint:historyHash(projected.map(record=>[record.id,record._sourceHash,record.storageStatus??null]))};});},
    async *iterate({batchSize = 100} = {}) {
      checkedLimit(batchSize); await queue;
      const snapshot = [...records.values()].sort(newestFirst).map(record => copy(record));
      for (let offset = 0; offset < snapshot.length; offset += batchSize) for (const record of snapshot.slice(offset, offset + batchSize)) yield copy(record);
    },
  };
}
