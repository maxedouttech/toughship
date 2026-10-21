import {randomUUID} from 'node:crypto';
import {mkdir, open, readFile, readdir, rename, unlink} from 'node:fs/promises';
import path from 'node:path';
import {createWindowsCipher, restrictWindowsDirectory} from './store.mjs';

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
  record.createdAt = previous ? previous.createdAt : record.createdAt ?? now();
  record.updatedAt = now();
  let json;
  try {json = JSON.stringify(record);} catch {throw new ShipmentStoreError('INVALID_SHIPMENT_RECORD', 'The shipping record is invalid.', {status: 400});}
  if (Buffer.byteLength(json, 'utf8') > maxRecordBytes) throw new ShipmentStoreError('SHIPMENT_RECORD_TOO_LARGE', 'The carrier documents exceed the secure shipment record limit. Keep the original carrier response and ask the setup person to review this shipment.', {status: 413, needsManualCheck: true});
  return JSON.parse(json);
}
function metadata(record, pendingWrite = false) {
  const result = {id: record.id, quoteId: record.quoteId, createdAt: record.createdAt, updatedAt: record.updatedAt};
  for (const key of ['carrier', 'status', 'trackingNumber', 'serviceName', 'printStatus']) if (typeof record[key] === 'string') result[key] = record[key].slice(0, 200);
  for (const key of ['customerTotalCents', 'carrierEstimateCents', 'carrierChargeCents', 'windowsJobId']) if (Number.isSafeInteger(record[key]) && record[key] >= 0) result[key] = record[key];
  if (pendingWrite) result.storageStatus = 'incomplete';
  return result;
}
function checkedLimit(limit) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new ShipmentStoreError('INVALID_LIST_LIMIT', 'Use a shipment history limit from 1 to 100.', {status: 400});
  return limit;
}
function newestFirst(a, b) {return Number(new Date(b.createdAt)) - Number(new Date(a.createdAt));}

async function atomicWrite(directory, filename, content) {
  const temporary = path.join(directory, `.shipment-${randomUUID()}.tmp`);
  let file;
  try {
    file = await open(temporary, 'wx', 0o600);
    await file.writeFile(content, 'utf8'); await file.sync(); await file.close(); file = null;
    await rename(temporary, filename);
  } finally {await file?.close().catch(() => {}); await unlink(temporary).catch(() => {});}
}

export async function createShipmentStore({directory, cipher, restrictPermissions = true, maxRecordBytes = MAX_SHIPMENT_RECORD_BYTES, now = () => Date.now()} = {}) {
  if (!directory) {
    if (!process.env.LOCALAPPDATA) throw new Error('Windows local application data is unavailable.');
    directory = path.join(process.env.LOCALAPPDATA, 'ShipSimple', 'shipments');
  }
  if (!Number.isSafeInteger(maxRecordBytes) || maxRecordBytes < 256 || maxRecordBytes > MAX_SHIPMENT_RECORD_BYTES) throw new Error('Invalid shipment record size limit.');
  directory = path.resolve(directory);
  cipher ??= createWindowsCipher({maxBytes: MAX_SHIPMENT_RECORD_BYTES});
  if (!cipher.id || typeof cipher.encrypt !== 'function' || typeof cipher.decrypt !== 'function') throw new Error('An explicit secure storage cipher is required.');
  await mkdir(directory, {recursive: true, mode: 0o700});
  if (restrictPermissions) await restrictWindowsDirectory(directory);
  const indexFile = path.join(directory, 'index.protected.json');
  const recordFile = id => path.join(directory, `${validId(id)}.protected.json`);
  let index = {version: 1, records: []};
  const cache = new Map();
  let queue = Promise.resolve();

  async function encrypt(value, kind) {
    const text = JSON.stringify(value);
    if (Buffer.byteLength(text, 'utf8') > MAX_SHIPMENT_RECORD_BYTES) throw new ShipmentStoreError('SHIPMENT_STORAGE_FULL', 'The protected shipment index is full. Ask the setup person to archive records before buying more shipments.', {status: 507});
    return JSON.stringify({format: 'shipsimple-shipment-store-v1', kind, cipher: cipher.id, ciphertext: await cipher.encrypt(text)});
  }
  async function decrypt(filename, kind) {
    const raw = await readFile(filename, 'utf8');
    if (Buffer.byteLength(raw, 'utf8') > 16 * 1024 * 1024) throw failure();
    const envelope = JSON.parse(raw);
    if (envelope.format !== 'shipsimple-shipment-store-v1' || envelope.kind !== kind || envelope.cipher !== cipher.id || typeof envelope.ciphertext !== 'string') throw failure();
    const text = await cipher.decrypt(envelope.ciphertext);
    if (Buffer.byteLength(text, 'utf8') > MAX_SHIPMENT_RECORD_BYTES) throw failure();
    return JSON.parse(text);
  }
  function cacheRecord(record) {
    cache.delete(record.id); cache.set(record.id, copy(record));
    if (cache.size > 8) cache.delete(cache.keys().next().value);
  }
  async function writeIndex(next) {
    await atomicWrite(directory, indexFile, await encrypt(next, 'index'));
    index = copy(next);
  }
  async function readRecord(id) {
    id = validId(id);
    const entry = index.records.find(item => item.id === id);
    if (!entry) return null;
    if (cache.has(id)) return copy(cache.get(id));
    try {
      const record = await decrypt(recordFile(id), 'record');
      if (record.id !== id || record.quoteId !== entry.quoteId || record.createdAt == null) throw failure();
      cacheRecord(record); return copy(record);
    } catch {throw new ShipmentStoreError('SHIPMENT_REQUIRES_REVIEW', 'This saved shipment is incomplete or unreadable. Do not buy it again. Ask the setup person to check the protected record and carrier account.', {existingId: id, needsManualCheck: true});}
  }
  function serialize(operation) {
    const result = queue.then(operation); queue = result.catch(() => {}); return result;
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
  } catch {throw failure();}

  return {
    directory,
    async create(input) {
      return serialize(async () => {
        const record = normalizeRecord(input, {maxRecordBytes, now});
        const existing = index.records.find(item => item.quoteId === record.quoteId || item.id === record.id);
        if (existing) throw new ShipmentStoreError('DUPLICATE_QUOTE', 'This quote already has a saved shipment. Open that shipment instead of buying another label.', {status: 409, existingId: existing.id, needsManualCheck: true});
        // Reserve the quote durably before creating the full record. A crash or
        // failed disk write cannot silently make the same quote purchasable again.
        await writeIndex({...index, records: [...index.records, metadata(record, true)]});
        try {
          await atomicWrite(directory, recordFile(record.id), await encrypt(record, 'record'));
          cacheRecord(record);
          await writeIndex({...index, records: index.records.map(item => item.id === record.id ? metadata(record) : item)});
          return copy(record);
        } catch {throw failure();}
      });
    },
    async get(id) {await queue; return readRecord(id);},
    async findByQuoteId(quoteId) {
      await queue;
      const existing = index.records.find(item => item.quoteId === quoteId);
      return existing ? readRecord(existing.id) : null;
    },
    async update(id, mutator) {
      id = validId(id);
      return serialize(async () => {
        const previous = await readRecord(id);
        if (!previous) throw new ShipmentStoreError('SHIPMENT_NOT_FOUND', 'The saved shipment could not be found.', {status: 404});
        const next = copy(previous), result = await mutator(next);
        const record = normalizeRecord(result === undefined ? next : result, {maxRecordBytes, previous, now});
        try {
          await atomicWrite(directory, recordFile(id), await encrypt(record, 'record'));
          cacheRecord(record);
          await writeIndex({...index, records: index.records.map(item => item.id === id ? metadata(record) : item)});
          return copy(record);
        } catch {throw failure();}
      });
    },
    async list({limit = 50} = {}) {checkedLimit(limit); await queue; return copy(index.records).sort(newestFirst).slice(0, limit);},
  };
}

export function createMemoryShipmentStore(initialRecords = [], {maxRecordBytes = MAX_SHIPMENT_RECORD_BYTES, now = () => Date.now()} = {}) {
  const records = new Map(initialRecords.map(record => {const normalized = normalizeRecord(record, {maxRecordBytes, now}); return [normalized.id, normalized];}));
  let queue = Promise.resolve();
  function serialize(operation) {const result = queue.then(operation); queue = result.catch(() => {}); return result;}
  return {
    create(input) {return serialize(async () => {
      const record = normalizeRecord(input, {maxRecordBytes, now});
      const previous = [...records.values()].find(value => value.quoteId === record.quoteId || value.id === record.id);
      if (previous) throw new ShipmentStoreError('DUPLICATE_QUOTE', 'This quote already has a saved shipment. Open that shipment instead of buying another label.', {status: 409, existingId: previous.id, needsManualCheck: true});
      records.set(record.id, copy(record)); return copy(record);
    });},
    async get(id) {await queue; return copy(records.get(validId(id)) || null);},
    async findByQuoteId(quoteId) {await queue; return copy([...records.values()].find(record => record.quoteId === quoteId) || null);},
    update(id, mutator) {id = validId(id); return serialize(async () => {
      const previous = records.get(id); if (!previous) throw new ShipmentStoreError('SHIPMENT_NOT_FOUND', 'The saved shipment could not be found.', {status: 404});
      const next = copy(previous), result = await mutator(next);
      const record = normalizeRecord(result === undefined ? next : result, {maxRecordBytes, previous, now});
      records.set(id, copy(record)); return copy(record);
    });},
    async list({limit = 50} = {}) {checkedLimit(limit); await queue; return [...records.values()].map(record => metadata(record)).sort(newestFirst).slice(0, limit);},
  };
}
