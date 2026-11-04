import {createHash, randomUUID} from 'node:crypto';
import {normalizePresetCarrierPackaging,validatePresetCarrierPackaging,presetEditSnapshot} from '../dist/box-preset-core.mjs';
import {matchesAddressContext} from './address-assist.mjs';
import {normalizePresetPackingItem,validatePresetPackingItem,resolvePresetPackingCharge} from '../dist/box-packing-core.mjs';
import {getPackingCatalog} from './packing.mjs';

export const CONTACT_LIMIT = 250;
export const BOX_PRESET_LIMIT = 100;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const COUNTRIES = new Set('AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BV BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HM VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW'.split(' '));
const DEFAULT_PREFERENCES = Object.freeze({rememberSafeInputs: false, onlineAddressSuggestions: false, lastCountry: 'US', lastAddressType: 'residential', lastPackaging: 'own'});

export class CounterDataError extends Error {
  constructor(code, message, status = 400) {super(message); this.name = 'CounterDataError'; this.code = code; this.status = status;}
}
const fail = (code, message, status) => {throw new CounterDataError(code, message, status);};
function plain(value, field, max, required = false) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') fail('INVALID_CONTACT', `Enter ${field} as plain text.`);
  value = value.trim().normalize('NFC');
  if (value.length > max || /[\u0000-\u001f\u007f-\u009f<>]/u.test(value) || required && !value) fail('INVALID_CONTACT', `Enter ${field} in ${max} characters or fewer using plain text.`);
  return value;
}
function countryCode(value) {
  const code = plain(value, 'a two-letter country code', 2, true).toUpperCase();
  if (!COUNTRIES.has(code)) fail('INVALID_COUNTRY', 'Choose a supported two-letter country code.');
  return code;
}
function checkedId(id) {
  if (typeof id !== 'string' || !UUID.test(id)) fail('INVALID_COUNTER_ID', 'The saved customer or box ID is invalid.');
  return id.toLowerCase();
}
const folded = value => value.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('en-US').replace(/\s+/g, ' ').trim();
function contactPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) fail('INVALID_CONTACT', 'Enter the customer contact and address to remember.');
  const source = payload.address;
  if (!source || typeof source !== 'object' || Array.isArray(source)) fail('INVALID_CONTACT', 'Enter the complete customer address.');
  const name = plain(payload.name, 'the customer name', 70, true);
  if (name.length < 2) fail('INVALID_CONTACT', 'Enter a customer name with at least two characters.');
  const contact = {name, company: plain(payload.company, 'the company', 70), phone: plain(payload.phone, 'the phone number', 25), email: plain(payload.email, 'the email address', 100)};
  if (contact.phone && (!/^\+?[0-9 ()-]{7,25}$/.test(contact.phone) || contact.phone.replace(/\D/g, '').length < 8)) fail('INVALID_CONTACT', 'Enter the phone number using digits, spaces, parentheses or a leading plus.');
  if (contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) fail('INVALID_CONTACT', 'Enter a valid email address or leave it blank.');
  if (!Array.isArray(source.streetLines) || source.streetLines.length < 1 || source.streetLines.length > 2) fail('INVALID_CONTACT', 'Use one or two street-address lines.');
  const streetLines = source.streetLines.map(line => plain(line, 'each street-address line', 100)).filter(Boolean);
  if (!streetLines.length) fail('INVALID_CONTACT', 'Enter the customer street address.');
  const address = {streetLines, city: plain(source.city, 'the city', 80, true), state: plain(source.state, 'the state or province', 30).toUpperCase(), postalCode: plain(source.postalCode, 'the postal code', 20).toUpperCase(), countryCode: countryCode(source.countryCode), residential: source.residential};
  if (typeof address.residential !== 'boolean') fail('INVALID_CONTACT', 'Choose a home/residential or business/commercial address.');
  if (['US', 'CA'].includes(address.countryCode) && !/^[A-Z]{2}$/.test(address.state)) fail('INVALID_CONTACT', 'Use the two-letter state or province code.');
  if (address.countryCode === 'US' && !/^\d{5}(?:-\d{4})?$/.test(address.postalCode)) fail('INVALID_CONTACT', 'Enter the five-digit or ZIP+4 customer ZIP code.');
  if (address.countryCode === 'CA' && !/^[A-Z]\d[A-Z] ?\d[A-Z]\d$/.test(address.postalCode)) fail('INVALID_CONTACT', 'Enter the Canadian postal code, such as K1A 0B1.');
  if (address.postalCode && !/^[A-Z0-9][A-Z0-9 -]*$/.test(address.postalCode)) fail('INVALID_CONTACT', 'Use letters, numbers, spaces or hyphens in the postal code.');
  return {...contact, address};
}
export function normalizeRecipientContact(input){return contactPayload(input);}
function contactKey(contact) {
  return createHash('sha256').update(JSON.stringify([contact.name, contact.company, ...contact.address.streetLines, contact.address.city, contact.address.state, contact.address.postalCode, contact.address.countryCode].map(folded))).digest('hex');
}
function dimension(value) {
  if (!['string', 'number'].includes(typeof value)) fail('INVALID_BOX_PRESET', 'Enter positive box dimensions in inches.');
  const text = String(value).trim();
  if (!/^(?:\d+|\d*\.\d{1,4})$/.test(text) || !Number.isFinite(Number(text)) || Number(text) <= 0 || Number(text) > 1000) fail('INVALID_BOX_PRESET', 'Use box dimensions greater than 0 and no more than 1,000 inches, with up to four decimal places.');
  return Number(text);
}
function presetPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) fail('INVALID_BOX_PRESET', 'Enter a name and the three box dimensions.');
  const name = plain(payload.name, 'the box name', 80, true);
  if (payload.unit !== undefined && payload.unit !== 'IN') fail('INVALID_BOX_PRESET', 'Box presets use inches.');
  return {name, length: dimension(payload.length), width: dimension(payload.width), height: dimension(payload.height), unit: 'IN'};
}
export function normalizeBoxBarcode(value) {
  if(typeof value!=='string'||/[\x00-\x1f\x7f]/.test(value))fail('INVALID_BOX_BARCODE','Scan or type a box barcode using up to 80 ordinary letters, numbers or symbols.');
  const barcode=value.trim();
  if(barcode.length>80||barcode&&!/^[\x20-\x7e]+$/.test(barcode)||/[<>]/.test(barcode))fail('INVALID_BOX_BARCODE','Use a box barcode of up to 80 ordinary characters, without line breaks or special control characters.');
  return barcode;
}
export function validateBoxPresetBarcodes(presets) {
  if(!Array.isArray(presets)||presets.length>BOX_PRESET_LIMIT)fail('COUNTER_DATA_UNAVAILABLE','Saved box settings need a setup-person review. They have not been replaced.',500);
  const seen=new Set();
  for(const preset of presets){
    if(!preset||typeof preset!=='object'||Array.isArray(preset))fail('COUNTER_DATA_UNAVAILABLE','A saved box setting is invalid.',500);
    try{validatePresetCarrierPackaging(preset);}catch{fail('COUNTER_DATA_UNAVAILABLE','Saved carrier packaging must match its reviewed barcode and outside dimensions. Ask the owner to review this stock.',500);}
    try{validatePresetPackingItem(preset);}catch{fail('COUNTER_DATA_UNAVAILABLE','A saved store box charge must match its reviewed box, barcode and packing item. Ask the owner to review this stock.',500);}
    if(preset.barcode===undefined)continue;
    const code=normalizeBoxBarcode(preset.barcode);
    if(!code||code!==preset.barcode||seen.has(code))fail('COUNTER_DATA_UNAVAILABLE','Saved box barcodes must be unique. Ask the owner to check the saved box sizes.',500);
    seen.add(code);
  }
  return presets;
}
function state(data) {
  if (data.counterData === undefined) return {version: 1, contacts: [], presets: [], preferences: {...DEFAULT_PREFERENCES}};
  const value = data.counterData;
  if (!value || value.version !== 1 || !Array.isArray(value.contacts) || !Array.isArray(value.presets) || value.contacts.length > CONTACT_LIMIT || value.presets.length > BOX_PRESET_LIMIT || !value.preferences || typeof value.preferences !== 'object' || Array.isArray(value.preferences)) fail('COUNTER_DATA_UNAVAILABLE', 'Saved customers or box settings need a setup-person review. They have not been replaced.', 500);
  for(const contact of value.contacts){if(contact.active!==undefined&&(typeof contact.active!=='boolean'||contact.consent===undefined))fail('COUNTER_DATA_UNAVAILABLE','A saved recipient permission needs owner review.',500);if(contact.consent!==undefined&&(!contact.consent||typeof contact.consent.granted!=='boolean'||contact.consent.purpose!=='local-recipient-records'||!Number.isSafeInteger(contact.consent.at)||contact.consent.at<0||typeof contact.consent.staff!=='string'||!contact.consent.staff.trim()||contact.consent.staff.length>80||/[\u0000-\u001f<>]/.test(contact.consent.staff)||contact.active!==contact.consent.granted))fail('COUNTER_DATA_UNAVAILABLE','A saved recipient permission needs owner review.',500);}
  validateBoxPresetBarcodes(value.presets);
  return value;
}

export function createCounterData({store, now = () => Date.now(),identifierAliasReserved=()=>false} = {}) {
  if (!store || typeof store.read !== 'function' || typeof store.update !== 'function') throw new Error('Counter data requires the protected settings store.');
  const read = () => state(store.read());
  const ownerCurrent=async session=>{if(!session)return;if(typeof session.counterPermissionCheck==='function')await session.counterPermissionCheck('owner');if(typeof session.counterPermissionCheckNow==='function'){const proof=session.counterPermissionCheckNow('owner');if(proof&&typeof proof.then==='function'){Promise.resolve(proof).catch(()=>{});fail('OWNER_REVIEW_REQUIRED','Owner access must be current before saving carrier stock.',401);}}else if(session.managerUnlocked!==true||!Number.isFinite(session.managerUntil)||session.managerUntil<=now())fail('OWNER_REVIEW_REQUIRED','Unlock owner settings again before saving this stock.',401);};
  const reviewFor=(preset,barcode,alias)=>({version:1,carrier:alias.carrier,predefinedPackage:alias.predefinedPackage,barcode,length:preset.length,width:preset.width,height:preset.height,unit:'IN',approvedAt:now()});
  const packingReviewFor=(preset,barcode,mapping)=>({version:1,itemId:mapping.itemId,quantity:1,presetName:preset.name,barcode,length:preset.length,width:preset.width,height:preset.height,unit:'IN',approvedAt:now()});
  async function preferences() {return {...DEFAULT_PREFERENCES, ...read().preferences};}
  async function setPreferences(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) fail('INVALID_PREFERENCES', 'Choose the counter preferences to save.');
    if (Object.keys(payload).some(key => !Object.hasOwn(DEFAULT_PREFERENCES, key))) fail('INVALID_PREFERENCES', 'Only safe counter preferences can be remembered. Weights, values, signatures and duty assumptions are not saved.');
    const changes = {};
    for (const key of ['rememberSafeInputs', 'onlineAddressSuggestions']) if (payload[key] !== undefined) {if (typeof payload[key] !== 'boolean') fail('INVALID_PREFERENCES', 'Choose whether to enable this preference.'); changes[key] = payload[key];}
    if (payload.lastCountry !== undefined) changes.lastCountry = countryCode(payload.lastCountry);
    if (payload.lastAddressType !== undefined) {if (!['residential', 'commercial'].includes(payload.lastAddressType)) fail('INVALID_PREFERENCES', 'Choose home/residential or business/commercial.'); changes.lastAddressType = payload.lastAddressType;}
    if (payload.lastPackaging !== undefined) {if (!['own', 'carrier'].includes(payload.lastPackaging)) fail('INVALID_PREFERENCES', 'Choose own or carrier packaging.'); changes.lastPackaging = payload.lastPackaging;}
    let saved;
    await store.update(data => {const current = state(data); current.preferences = {...DEFAULT_PREFERENCES, ...current.preferences, ...changes}; data.counterData = current; saved = current.preferences;});
    return structuredClone(saved);
  }
  return {
    preferences, setPreferences, getPreferences: preferences, savePreferences: setPreferences,
    async suggestContacts(query, country, options={}) {
      if (typeof query !== 'string' || query.length > 120 || /[\u0000-\u001f\u007f]/.test(query)) fail('INVALID_CONTACT_SEARCH', 'Search saved customers using a name, phone, email, street, city or postal code.');
      const q = folded(query), filterCountry = country ? countryCode(country) : null;
      if (q.length < 2) return [];
      if(options.addressOnly!==undefined&&typeof options.addressOnly!=='boolean')fail('INVALID_CONTACT_SEARCH','Choose address matching or saved-recipient search.');
      if(options.addressOnly===true){
        const context={query,country:filterCountry,postalCode:plain(options.postalCode,'the ZIP / postal code',20),city:plain(options.city,'the city',80),state:plain(options.state,'the state or province',80)};
        if(!filterCountry)return [];
        if(filterCountry==='US'){
          if(context.postalCode&&!/^\d{5}(?:-\d{4})?$/.test(context.postalCode))return [];
          if(!context.postalCode&&(!context.city||!context.state))return [];
        }else if(!context.postalCode&&!context.city)return [];
        const matches=read().contacts.filter(contact=>contact.active!==false&&matchesAddressContext(contact.address,context));
        matches.sort((a,b)=>a.address.streetLines.join(', ').localeCompare(b.address.streetLines.join(', '))||a.address.city.localeCompare(b.address.city)||a.address.postalCode.localeCompare(b.address.postalCode)||a.id.localeCompare(b.id));
        return structuredClone(matches.slice(0,8).map(contact=>({id:contact.id,address:contact.address})));
      }
      const phoneQuery = /^[+0-9 ()-]+$/.test(q) ? q.replace(/\D/g, '') : '';
      const matches = read().contacts.filter(contact => {
        if(contact.active===false)return false;
        if (filterCountry && contact.address.countryCode !== filterCountry) return false;
        if (contact.email && folded(contact.email).startsWith(q)) return true;
        if (phoneQuery.length >= 2 && contact.phone) {
          const digits = contact.phone.replace(/\D/g, '');
          if (digits.startsWith(phoneQuery) || ['US', 'CA'].includes(contact.address.countryCode) && digits.length === 11 && digits.startsWith('1') && digits.slice(1).startsWith(phoneQuery)) return true;
        }
        return [contact.name, contact.company, ...contact.address.streetLines, contact.address.city, contact.address.postalCode].some(value => {const normalized = folded(value); return normalized.startsWith(q) || normalized.includes(' ' + q);});
      });
      matches.sort((a, b) => Number(folded(b.name).startsWith(q)) - Number(folded(a.name).startsWith(q)) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
      return structuredClone(matches.slice(0, 8));
    },
    async getContact(id) {id = checkedId(id); const contact = read().contacts.find(value => value.id === id); return contact ? structuredClone(contact) : null;},
    async saveContact(payload) {
      const normalized = contactPayload(payload), id = payload.id === undefined ? null : checkedId(payload.id), key = contactKey(normalized);
      let saved;
      await store.update(data => {
        const current = state(data), existing = id ? current.contacts.find(value => value.id === id) : current.contacts.find(value => contactKey(value) === key);
        if (id && !existing) fail('CONTACT_NOT_FOUND', 'This saved customer no longer exists. Save it as a new customer.', 404);
        if (id && current.contacts.some(value => value.id !== id && contactKey(value) === key)) fail('CONTACT_ALREADY_EXISTS', 'This customer address is already saved. Choose the existing entry.', 409);
        if (!existing && current.contacts.length >= CONTACT_LIMIT) fail('CONTACT_LIMIT_REACHED', 'The local address book holds 250 customers. Ask a manager to remove an old entry before saving another.', 409);
        if(existing?.active===false&&payload.consentConfirmed!==true)fail('RECIPIENT_CONSENT_REQUIRED','This recipient stopped permission. Ask for explicit permission before saving them for future use again.',409);
        saved = {...existing,...normalized, id: existing?.id || randomUUID(), createdAt: existing?.createdAt ?? now(), updatedAt: now(),...(payload.consentConfirmed===true?{active:true,consent:{granted:true,purpose:'local-recipient-records',at:now(),staff:'Counter user',source:'counter-form'}}:{})};
        current.contacts = [...current.contacts.filter(value => value.id !== saved.id), saved]; data.counterData = current;
      });
      return structuredClone(saved);
    },
    async deleteContact(id) {
      id = checkedId(id);let stopped=false;
      await store.update(data => {const current = state(data); if (!current.contacts.some(value => value.id === id)) fail('CONTACT_NOT_FOUND', 'This saved customer was not found.', 404); const contact=current.contacts.find(value=>value.id===id);if(contact.consent||data.customerImportReceipts?.some(receipt=>receipt.rows?.some(row=>row.id===id))){stopped=true;contact.active=false;contact.consent={granted:false,purpose:'local-recipient-records',at:now(),staff:'Owner',source:'stopped-use'};contact.updatedAt=now();}else current.contacts=current.contacts.filter(value=>value.id!==id);data.counterData=current;});
      return {deleted: !stopped,...(stopped?{inactive:true}:{}), id};
    },
    async listPresets() {return structuredClone(read().presets).sort((a, b) => a.name.localeCompare(b.name));},
    async findPresetByBarcode(value) {
      const barcode=normalizeBoxBarcode(value);if(!barcode)return null;
      const data=store.read(),preset=state(data).presets.find(row=>row.barcode===barcode);if(preset?.carrierPackaging&&['usps','dhl'].includes(preset.carrierPackaging.carrier)&&data.easypost?.optionalCarriers?.[preset.carrierPackaging.carrier]!==true)fail('BOX_CARRIER_DISABLED','This saved stock belongs to an optional carrier that is turned off. Ask the owner to enable its reviewed connection, or choose different packaging.');if(!preset)return null;let packingCharge;try{packingCharge=resolvePresetPackingCharge(preset,getPackingCatalog(data));}catch(error){fail('BOX_PACKING_UNAVAILABLE',error.message,409);}return {...structuredClone(preset),...(packingCharge?{packingCharge}: {})};
    },
    async savePreset(payload,session) {
      const normalized = presetPayload(payload), id = payload.id === undefined ? null : checkedId(payload.id);
      const suppliedBarcode=payload.barcode===undefined?undefined:normalizeBoxBarcode(payload.barcode);
      const suppliedAlias=Object.hasOwn(payload,'carrierPackaging');let alias;try{if(suppliedAlias)alias=normalizePresetCarrierPackaging(payload.carrierPackaging);}catch(error){fail('INVALID_CARRIER_PACKAGING',error.message);}
      const suppliedPacking=Object.hasOwn(payload,'packingItem');let packing;try{if(suppliedPacking)packing=normalizePresetPackingItem(payload.packingItem);}catch(error){fail('INVALID_BOX_PACKING',error.message);}
      let saved;
      await store.update(async data => {
        await ownerCurrent(session);
        const current = state(data), existing = id ? current.presets.find(value => value.id === id) : null;
        if (id && !existing) fail('BOX_PRESET_NOT_FOUND', 'This saved box no longer exists. Save it as a new box.', 404);
        if (current.presets.some(value => value.id !== id && folded(value.name) === folded(normalized.name))) fail('BOX_PRESET_ALREADY_EXISTS', 'A box with this name already exists. Update that box or choose a different name.', 409);
        const barcode=suppliedBarcode===undefined?existing?.barcode||'':suppliedBarcode;if(barcode!==existing?.barcode&&identifierAliasReserved(barcode))fail('BOX_BARCODE_PRODUCT_RESERVED','This code is reserved for an extra product barcode. Choose another box code.',409);
        if(barcode&&current.presets.some(value=>value.id!==id&&value.barcode===barcode))fail('BOX_BARCODE_ALREADY_EXISTS','This barcode already belongs to another saved box. Choose that box or use a different barcode.',409);
        if (!existing && current.presets.length >= BOX_PRESET_LIMIT) fail('BOX_PRESET_LIMIT_REACHED', 'The store can save 100 box presets. Remove an old box before adding another.', 409);
        const selectedAlias=suppliedAlias?alias:existing?.carrierPackaging;if(selectedAlias&&!barcode)fail('CARRIER_PACKAGING_REVIEW_REQUIRED','Scan the actual barcode on this carrier stock before saving its packaging mapping.');
        const selectedPacking=suppliedPacking?packing:existing?.packingItem;if(selectedPacking&&(!barcode||selectedAlias))fail('INVALID_BOX_PACKING','Only a store-owned box with its own barcode can have a saved packing charge.');
        if(selectedPacking){const catalog=getPackingCatalog(data),item=catalog.items.find(item=>item.id===selectedPacking.itemId);if(suppliedPacking&&payload.expectedPackingCatalogRevision!==catalog.revision)fail('PACKING_CATALOG_CHANGED','Packing prices changed while reviewing this box. Reopen Set box charge and review the current price.',409);if(!item||item.enabled!==true||!Number.isSafeInteger(item.unitPriceCents))fail('BOX_PACKING_UNAVAILABLE','Choose an enabled packing item with an explicitly set customer price.',409);}
        const unchanged=existing&&JSON.stringify({...normalized,barcode,carrierPackaging:selectedAlias||null,packingItem:selectedPacking||null})===JSON.stringify({name:existing.name,length:existing.length,width:existing.width,height:existing.height,unit:existing.unit,barcode:existing.barcode||'',carrierPackaging:existing.carrierPackaging||null,packingItem:existing.packingItem||null});
        if(payload.expectedPreset!==undefined&&existing&&JSON.stringify(payload.expectedPreset)!==JSON.stringify(presetEditSnapshot(existing))){if(unchanged){saved=structuredClone(existing);return;}fail('BOX_PRESET_CHANGED','This saved stock changed in another window. Reopen its current barcode, dimensions and packaging before saving.',409);}
        if(existing?.carrierPackaging&&!suppliedAlias&&!unchanged)fail('CARRIER_PACKAGING_REVIEW_REQUIRED','Review the actual carrier packaging again before changing its barcode or outside dimensions.');
        if(existing?.packingItem&&!suppliedPacking&&!unchanged)fail('BOX_PACKING_REVIEW_REQUIRED','Review the exact store box and packing item again before changing its barcode or outside dimensions.');
        if(unchanged){saved=structuredClone(existing);return;}
        saved = {...normalized,...(barcode?{barcode}:{}),...(selectedAlias?{carrierPackaging:selectedAlias,carrierPackagingReview:suppliedAlias?reviewFor(normalized,barcode,selectedAlias):existing.carrierPackagingReview}:{}),...(selectedPacking?{packingItem:selectedPacking,packingItemReview:suppliedPacking?packingReviewFor(normalized,barcode,selectedPacking):existing.packingItemReview}:{}), id: existing?.id || randomUUID(), createdAt: existing?.createdAt ?? now(), updatedAt: now()};
        validateBoxPresetBarcodes([saved]);
        current.presets = [...current.presets.filter(value => value.id !== saved.id), saved]; data.counterData = current;
      });
      return structuredClone(saved);
    },
    async savePresetBarcode(id,payload,session) {
      id=checkedId(id);const barcode=normalizeBoxBarcode(payload?.barcode),expected=normalizeBoxBarcode(payload?.expectedBarcode);let saved;
      await store.update(async data=>{
        await ownerCurrent(session);
        const current=state(data),existing=current.presets.find(row=>row.id===id);
        if(!existing)fail('BOX_PRESET_NOT_FOUND','This saved box no longer exists. Reopen saved box sizes.',404);
        if((existing.barcode||'')!==expected&&(existing.barcode||'')!==barcode)fail('BOX_BARCODE_CHANGED','This box barcode changed. Reopen saved box sizes before editing it.',409);
        if(barcode&&current.presets.some(row=>row.id!==id&&row.barcode===barcode))fail('BOX_BARCODE_ALREADY_EXISTS','This barcode already belongs to another saved box. Use a different barcode.',409);
        if((existing.barcode||'')!==barcode&&identifierAliasReserved(barcode))fail('BOX_BARCODE_PRODUCT_RESERVED','This code is reserved for an extra product barcode. Choose another box code.',409);if((existing.barcode||'')===barcode){saved=structuredClone(existing);return;}
        if(existing.carrierPackaging)fail('CARRIER_PACKAGING_REVIEW_REQUIRED','Use Edit barcode & packaging to review this actual carrier stock before changing its barcode.');
        if(existing.packingItem)fail('BOX_PACKING_REVIEW_REQUIRED','Use Set box charge to review the exact store box before changing its barcode.');
        const {barcode:oldBarcode,...details}=existing;saved={...details,...(barcode?{barcode}:{}),updatedAt:now()};
        current.presets=current.presets.map(row=>row.id===id?saved:row);data.counterData=current;
      });return structuredClone(saved);
    },
    async deletePreset(id) {
      id = checkedId(id);
      await store.update(data => {const current = state(data); if (!current.presets.some(value => value.id === id)) fail('BOX_PRESET_NOT_FOUND', 'This saved box was not found.', 404); current.presets = current.presets.filter(value => value.id !== id); data.counterData = current;});
      return {deleted: true, id};
    },
  };
}
