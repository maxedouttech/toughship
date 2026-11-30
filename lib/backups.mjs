import {validateTrackingHistory,validateTrackingLinks,validateTrackingIndexLinks} from './tracking-observations.mjs';
import {validatePickupScanLinks} from './pickup-scan.mjs';
import {validateCounterWorkspaceLayouts,validateCounterWorkspaceLayoutLinks} from './counter-workspace-layouts.mjs';
import {validateCancellationCheckLinks} from './cancellation-checks.mjs';
import {CONTENTS_REVIEWS_PATH,CONTENTS_REVIEWS_FORMAT,validateContentsReviewsSnapshot,validateContentsReviewsLinks} from './contents-reviews.mjs';
import {CARRIER_CAPABILITIES_PATH,CARRIER_CAPABILITIES_FORMAT,CARRIER_CAPABILITIES_LIMITS,validateCarrierCapabilitiesSnapshot,validateCarrierCapabilitiesLinks} from './carrier-capabilities.mjs';
import {validatePickupBundleLinks} from './mail-pickup-bundles.mjs';
import {RETAIL_TAG_BATCH_FORMAT,RETAIL_TAG_BATCH_PATH,MAX_RETAIL_TAG_BATCH_BYTES,validateRetailTagBatchSnapshot,validateRetailTagBatchLinks} from './retail-tag-batches-store.mjs';
import {validateActionApprovalLinks} from './action-approvals.mjs';
import {STOCKTAKE_FORMAT,validateStocktakeState,validateStocktakeLinks} from './stocktake-format.mjs';
import {STOCKTAKE_PATH} from './stocktake-store.mjs';
import {validateInventoryMigrationMappings} from './inventory-migration-mappings.mjs';
import {buildCapacityRegistry} from './capacity-registry.mjs';
import {CAPACITY_OBSERVATIONS_PATH,CAPACITY_OBSERVATIONS_FORMAT,validateCapacityObservations,createCapacityObservationsStore,buildCapacityForecasts} from './capacity-observations.mjs';
import {createRecordHistoryStore} from './record-history-store.mjs';
import {RECORD_HISTORY_FORMAT,RECORD_HISTORY_PATH_RE} from './record-history-format.mjs';
import {selectCommittedRecordHistory,validateBusinessRecordHistoryEntries} from './record-history-business.mjs';
import {WORK_DRAFTS_FORMAT,WORK_DRAFTS_PATH,MAX_WORK_DRAFTS_BYTES,validateWorkDraftsSnapshot,validateWorkDraftsLinks} from './work-drafts-format.mjs';
import {APP_VERSION} from './app-version.mjs';
import {resolveStorageTarget} from './storage-target.mjs';
import {assertTestStoragePath,requireTestStorageScope} from './test-storage-scope.mjs';
import {buildRecoveryKit,sourceSoftware,validateSourceSoftware,recoveryBackupIdentity,recoverySha,recoveryFail} from './recovery-kit.mjs';
import {offsiteDestination,OffsiteBackupError,verifyOffsiteCopy} from './offsite-backup.mjs';
import {DEFAULT_SECOND_COPY_RETENTION,discoverBackupTargets,isDedicatedBackupEntry,normalizeRetentionCount,pruneSecondaryBackups} from './backup-targets.mjs';
import {RECOVERY_EVIDENCE_PATH,RECOVERY_EVIDENCE_FORMAT,validateRecoveryEvidenceState,createRecoveryEvidenceStore,newRecoveryDrill,MAX_RECOVERY_DRILLS} from './recovery-evidence.mjs';
import {validateShippingSourceRecord} from './shipping-source-binding.mjs';
import {validateStoreAppearance} from './store-appearance.mjs';
import {validateReceiptBrandingSnapshot} from './receipt-branding.mjs';
import {createHash, randomBytes, randomUUID, scrypt as scryptCallback, createCipheriv, createDecipheriv} from 'node:crypto';
import {promisify} from 'node:util';
import {mkdir, open, readFile, readdir, rename, lstat, realpath, unlink, rm} from './storage-fs.mjs';
import path from 'node:path';
import {validateOwnerSecurity,restoredOwnerCredentials,ownerSecurityRestoreHistory,validateOwnerSecurityRestoreRow} from './owner-security-format.mjs';
import {prepareRescueStageEntries,validateRescueSettings} from './rescue-review.mjs';
import {COMMISSIONING_PATH,COMMISSIONING_FORMAT,COMMISSIONING_LIMITS,validateCommissioningSnapshot} from './commissioning.mjs';
import {createWindowsCipher, restrictWindowsDirectory,decryptProtectedValues,encryptProtectedValues} from './store.mjs';
import {validateOperationsSnapshot, OPERATIONS_FORMAT} from './operations.mjs';
import {assertReturnLabelDocument} from './return-labels.mjs';
import {validateReportSnapshot} from './reports.mjs';
import {REGISTER_FORMAT} from './register-store.mjs';
import {REGISTER_CHECKPOINT_FORMAT,REGISTER_CHECKPOINT_V2_FORMAT,REGISTER_CHECKPOINT_V3_FORMAT,MAX_REGISTER_CHECKPOINT_BYTES,MAX_REGISTER_PORTABLE_SEAL_BYTES,readRegisterCheckpoint,writeRegisterCheckpoint,createRegisterPortableSeal,validateRegisterHistoryRecords,materializeRegisterCheckpoint,rebindRegisterCheckpoint} from './register-history.mjs';
import {STAFF_HISTORY_FORMAT,STAFF_HISTORY_PATH_RE,validateStaffHistoryRecords} from './staff-history.mjs';
import {REGISTER_ARCHIVE_FORMAT,REGISTER_ARCHIVE_PATH_RE} from './register-archive.mjs';
import {selectCommittedHistoryFiles} from './business-history-files.mjs';
import {MAX_REGISTER_EVENT_BYTES} from './register.mjs';
import {validateMailServicesSnapshot,MAX_MAIL_SERVICES_BYTES} from './mail-services-store.mjs';
import {STAFF_FORMAT,MAX_STAFF_BYTES,validateStaffSnapshot} from './staff-store.mjs';
import {CUSTOMER_ACCOUNTS_FORMAT,MAX_CUSTOMER_ACCOUNTS_BYTES,validateCustomerAccountsSnapshot,validateCustomerAccountsRegisterLinks} from './customer-accounts-store.mjs';
import {IMPORTED_LABELS_FORMAT,MAX_IMPORTED_LABEL_RECORD_BYTES,IMPORTED_LABEL_PATH_RE,validateImportedLabelRecord} from './imported-labels-store.mjs';
import {MAIL_SERVICES_EXTRAS_FORMAT,MAX_MAIL_SERVICES_EXTRAS_BYTES,validateMailServicesExtrasSnapshot,validateMailServicesExtrasLinks} from './mail-services-extras-store.mjs';
import {validateShippingPriceRules} from '../dist/shipping-pricing-core.mjs';
import {validateBoxPresetBarcodes} from './counter-data.mjs';
import {validateCustomerImportData} from './customer-import.mjs';
import {INVENTORY_PURCHASING_FORMAT,MAX_INVENTORY_PURCHASING_BYTES,validateInventoryPurchasingSnapshot,validateInventoryPurchasingLinks} from './inventory-purchasing-store.mjs';
import {LABEL_DESIGNER_FORMAT,LABEL_DESIGNER_PATH,MAX_LABEL_DESIGNER_BYTES,validateLabelDesignerSnapshot,validateLabelDesignerLinks} from './label-designer-store.mjs';
import {CARRIER_CLOSEOUT_FORMAT,MAX_CARRIER_CLOSEOUT_BYTES,validateCarrierCloseoutSnapshot,validateCarrierCloseoutLinks} from './carrier-closeout-store.mjs';
import {NOTIFICATIONS_FORMAT,MAX_NOTIFICATIONS_BYTES,validateNotificationsSnapshot,validateNotificationsLinks,prepareRestoredNotificationsSnapshot} from './notifications-store.mjs';
import {MAILBOX_FORMS_FORMAT,MAILBOX_FORMS_SOURCE_FORMAT,MAILBOX_FORMS_SOURCE_PATH,MAILBOX_FORM_PATH_RE,MAX_MAILBOX_FORM_BYTES,MAX_MAILBOX_FORMS_TOTAL_BYTES,validateMailboxFormRecord,validateMailboxFormSource,validateMailboxFormsLinks} from './mailbox-forms-store.mjs';
import {validateUntrackedPostageRecords} from './usps-mail-label.mjs';
import {validateUpsRasterRecord} from './ups-label-raster.mjs';
import {validateSetupGuideSnapshot} from './setup-guide.mjs';
import {RETURN_CHARGES_FORMAT} from './return-charges-store.mjs';
import {MAX_RETURN_CHARGES_BYTES,validateReturnChargesSnapshot,validateReturnChargesLinks} from './return-charges.mjs';
import {PACKAGE_SHELF_LABELS_FORMAT,PACKAGE_SHELF_LABELS_PATH,MAX_PACKAGE_SHELF_LABELS_BYTES,validatePackageShelfLabelsSnapshot,validatePackageShelfLabelsLinks} from './package-shelf-labels-store.mjs';
import {validateCarrierBillingSnapshot,validateCarrierBillingLinks} from './carrier-billing.mjs';
import {CARRIER_BILLING_FORMAT,MAX_CARRIER_BILLING_BYTES} from './carrier-billing-store.mjs';

const scrypt = promisify(scryptCallback);
const FORMAT = 'shipsimple-portable-backup-v1', CONFIG_FORMAT = 'shipsimple-backup-settings-v1';
const MAX_FILE = 16 * 1024 * 1024, MAX_TOTAL = 64 * 1024 * 1024;
export const MAX_BACKUP_BYTES = 96 * 1024 * 1024;
const UUID = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const UUID_RE = new RegExp(`^${UUID}$`), RECORD_RE = new RegExp(`^(shipments|reports)/(${UUID})\\.protected\\.json$`);
const REGISTER_RE = new RegExp(`^register/events/(${UUID})\\.protected\\.json$`);
const CHECKPOINT_PATH='register/checkpoint.protected.json',PART_RE=new RegExp(`^register/checkpoint-parts/(${UUID})\\.protected\\.json$`),MAX_RECORDS=100000;
const KDF = Object.freeze({name:'scrypt', N:32768, r:8, p:1, keyLength:32});
const DAY = 24 * 60 * 60 * 1000;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);

export class BackupError extends Error {
  constructor(code, message, status=400) {super(message); this.name='BackupError'; this.code=code; this.status=status;}
}
const fail=(code,message,status)=>{throw new BackupError(code,message,status);};
function passphrase(value) {
  if(typeof value!=='string'||value.trim().length<12||value.length>256||/[\u0000-\u001f\u007f]/.test(value)) fail('BACKUP_PASSPHRASE_REQUIRED','Choose a backup passphrase with at least 12 characters. Keep it somewhere safe; it is required on a replacement PC.');
  return value;
}
function allowedFile(filename) {return filename===CONTENTS_REVIEWS_PATH||filename===CARRIER_CAPABILITIES_PATH||filename===RETAIL_TAG_BATCH_PATH||filename===CAPACITY_OBSERVATIONS_PATH||RECORD_HISTORY_PATH_RE.test(filename)||filename===STOCKTAKE_PATH||filename===COMMISSIONING_PATH||filename===WORK_DRAFTS_PATH||filename===RECOVERY_EVIDENCE_PATH||STAFF_HISTORY_PATH_RE.test(filename)||REGISTER_ARCHIVE_PATH_RE.test(filename)||filename==='settings.protected.json'||filename==='shipments/index.protected.json'||filename==='operations/state.protected.json'||filename==='return-charges/state.protected.json'||filename==='mail-services/state.protected.json'||filename==='mail-services-extras/state.protected.json'||filename==='inventory-purchasing/state.protected.json'||filename==='carrier-billing/state.protected.json'||filename===LABEL_DESIGNER_PATH||filename===PACKAGE_SHELF_LABELS_PATH||filename==='carrier-closeout/state.protected.json'||filename==='notifications/state.protected.json'||filename===MAILBOX_FORMS_SOURCE_PATH||MAILBOX_FORM_PATH_RE.test(filename)||filename==='staff/state.protected.json'||filename==='customer-accounts/state.protected.json'||filename===CHECKPOINT_PATH||REGISTER_RE.test(filename)||RECORD_RE.test(filename)||IMPORTED_LABEL_PATH_RE.test(filename);}
function expectedEnvelope(filename) {
  if(filename===CONTENTS_REVIEWS_PATH)return {format:CONTENTS_REVIEWS_FORMAT};
  if(filename===CARRIER_CAPABILITIES_PATH)return {format:CARRIER_CAPABILITIES_FORMAT};
  if(filename===CAPACITY_OBSERVATIONS_PATH)return {format:CAPACITY_OBSERVATIONS_FORMAT};
  if(RECORD_HISTORY_PATH_RE.test(filename))return {format:RECORD_HISTORY_FORMAT};
  if(filename===STOCKTAKE_PATH)return {format:STOCKTAKE_FORMAT};
  if(filename===RECOVERY_EVIDENCE_PATH)return {format:RECOVERY_EVIDENCE_FORMAT};
  if(filename===WORK_DRAFTS_PATH)return {format:WORK_DRAFTS_FORMAT};
  if(filename===COMMISSIONING_PATH)return {format:COMMISSIONING_FORMAT};
  if(filename==='settings.protected.json') return {format:'shipsimple-secure-store-v1'};
  if(filename.startsWith('shipments/')) return {format:'shipsimple-shipment-store-v1',kind:filename==='shipments/index.protected.json'?'index':'record'};
  if(filename.startsWith('reports/')) return {format:'shipsimple-report-store-v1'};
  if(STAFF_HISTORY_PATH_RE.test(filename))return {format:STAFF_HISTORY_FORMAT};
  if(REGISTER_ARCHIVE_PATH_RE.test(filename))return {format:REGISTER_ARCHIVE_FORMAT};
  if(filename===CHECKPOINT_PATH)return {formats:[REGISTER_CHECKPOINT_FORMAT,REGISTER_CHECKPOINT_V2_FORMAT,REGISTER_CHECKPOINT_V3_FORMAT]};
  if(filename.startsWith('register/'))return {format:REGISTER_FORMAT};
  if(filename==='return-charges/state.protected.json')return {format:RETURN_CHARGES_FORMAT};
  if(filename==='staff/state.protected.json')return {format:STAFF_FORMAT};
  if(filename==='customer-accounts/state.protected.json')return {format:CUSTOMER_ACCOUNTS_FORMAT};
  if(filename===RETAIL_TAG_BATCH_PATH)return {format:RETAIL_TAG_BATCH_FORMAT};
  if(filename==='inventory-purchasing/state.protected.json')return {format:INVENTORY_PURCHASING_FORMAT};
  if(filename===LABEL_DESIGNER_PATH)return {format:LABEL_DESIGNER_FORMAT};
  if(filename===PACKAGE_SHELF_LABELS_PATH)return {format:PACKAGE_SHELF_LABELS_FORMAT};
  if(filename==='carrier-closeout/state.protected.json')return {format:CARRIER_CLOSEOUT_FORMAT};
  if(filename==='carrier-billing/state.protected.json')return {format:CARRIER_BILLING_FORMAT};
  if(filename==='notifications/state.protected.json')return {format:NOTIFICATIONS_FORMAT};
  if(filename===MAILBOX_FORMS_SOURCE_PATH)return {format:MAILBOX_FORMS_SOURCE_FORMAT};
  if(MAILBOX_FORM_PATH_RE.test(filename))return {format:MAILBOX_FORMS_FORMAT};
  if(IMPORTED_LABEL_PATH_RE.test(filename))return {format:IMPORTED_LABELS_FORMAT};
  if(filename==='mail-services-extras/state.protected.json')return {format:MAIL_SERVICES_EXTRAS_FORMAT};
  if(filename==='mail-services/state.protected.json')return {format:'shipsimple-mail-services-v1'};
  return {format:OPERATIONS_FORMAT};
}
function checkEnvelope(filename,envelope) {
  const expected=expectedEnvelope(filename);
  if(!object(envelope)||(expected.formats?!expected.formats.includes(envelope.format):envelope.format!==expected.format)||expected.kind&&envelope.kind!==expected.kind||typeof envelope.cipher!=='string'||typeof envelope.ciphertext!=='string') fail('BACKUP_INVALID_DATA','A protected record has an unsupported format. Existing data has not been changed.');
}
function validateEntries(entries) {
  if(!Array.isArray(entries)||entries.length<1||entries.length>MAX_RECORDS) fail('BACKUP_INVALID_DATA','The backup record list is invalid.');
  const seen=new Set(),records=new Map();let total=0;
  for(const entry of entries) {
    if(!object(entry)||!allowedFile(entry.path)||seen.has(entry.path)||!object(entry.envelope)||!object(entry.data)) fail('BACKUP_INVALID_DATA','The backup contains an invalid or repeated record path.');
    if(entry.path===CAPACITY_OBSERVATIONS_PATH)validateCapacityObservations(entry.data);
    seen.add(entry.path);checkEnvelope(entry.path,{...entry.envelope,cipher:'portable',ciphertext:''});
    total+=Buffer.byteLength(JSON.stringify(entry.data),'utf8');
    if(total>MAX_TOTAL||Buffer.byteLength(JSON.stringify(entry.data),'utf8')>(entry.path==='settings.protected.json'?1024*1024:entry.path===CHECKPOINT_PATH?MAX_REGISTER_PORTABLE_SEAL_BYTES:MAX_FILE)) fail('BACKUP_TOO_LARGE','The backup exceeds the supported local recovery size.',413);
    const data=entry.data;
    if(entry.path===STOCKTAKE_PATH){try{validateStocktakeState(data);}catch{fail('BACKUP_INVALID_DATA','The saved physical stock counts are invalid. Keep the original records.');}}
    if(entry.path===CONTENTS_REVIEWS_PATH){try{validateContentsReviewsSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','Saved contents-review notes are invalid. Keep the original history.');}}
    if(entry.path===CARRIER_CAPABILITIES_PATH){try{validateCarrierCapabilitiesSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','Saved carrier-program approvals are invalid. Keep the original history.');}}
    if(entry.path===COMMISSIONING_PATH){try{if(Buffer.byteLength(JSON.stringify(data))>COMMISSIONING_LIMITS.bytes)throw Error();validateCommissioningSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','The saved store-trial evidence is invalid. Keep the original history.');}}
    if(entry.path===CHECKPOINT_PATH&&[2,3].includes(data.version)&&data.portable!==true)fail('BACKUP_INVALID_DATA','A portable register checkpoint must contain its compact seal, without derived state.');
    if(entry.path===WORK_DRAFTS_PATH){try{if(Buffer.byteLength(JSON.stringify(data))>MAX_WORK_DRAFTS_BYTES)throw Error();validateWorkDraftsSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','Saved private drafts are invalid. Keep the original records and choose another backup.',409);}}
    if(entry.path===RECOVERY_EVIDENCE_PATH){try{validateRecoveryEvidenceState(data);}catch{fail('BACKUP_INVALID_DATA','The backup recovery-test evidence is invalid. Keep the original file and choose another copy.');}}
    if(entry.path==='settings.protected.json'&&(!object(data.settings)||!object(data.carriers))) fail('BACKUP_INVALID_DATA','The backup store settings are invalid.');
    if(entry.path==='settings.protected.json'){
      try{validateOwnerSecurity(data);validateInventoryMigrationMappings(data.inventoryMigrationMappings);}catch{fail('BACKUP_INVALID_DATA','The backup owner-access records are invalid. Keep the original backup.');}
      try{validateCounterWorkspaceLayouts(data.counterWorkspaceLayouts);}catch{fail('BACKUP_INVALID_DATA','The saved workspace choices are invalid. Keep the original backup.');}
      try{validateRescueSettings(data);}catch{fail('BACKUP_INVALID_DATA','The backup rescue review references are invalid. Keep the original recovery files.');}
      if(data.setupGuide!==undefined){try{validateSetupGuideSnapshot(data.setupGuide);}catch{fail('BACKUP_INVALID_DATA','The backup setup-guide progress is invalid.');}}
      if(data.storeAppearance!==undefined){try{validateStoreAppearance(data.storeAppearance);}catch{fail('BACKUP_INVALID_DATA','The backup store look is invalid.');}}
      if(data.receiptBranding!==undefined){try{validateReceiptBrandingSnapshot(data.receiptBranding);}catch{fail('BACKUP_INVALID_DATA','The backup receipt logo is invalid.');}}
      try{validateCustomerImportData(data);}catch{fail('BACKUP_INVALID_DATA','The backup shipping recipients or their import receipts are invalid.');}
      if(data.counterData?.presets!==undefined){try{validateBoxPresetBarcodes(data.counterData.presets);}catch{fail('BACKUP_INVALID_DATA','The backup saved box barcodes are invalid.');}}
      if(data.shippingPricing!==undefined){try{const pricing=data.shippingPricing;if(!object(pricing)||!Number.isSafeInteger(pricing.revision)||pricing.revision<0||pricing.updatedAt!==undefined&&(!Number.isSafeInteger(pricing.updatedAt)||pricing.updatedAt<0)||JSON.stringify(validateShippingPriceRules(pricing.rules))!==JSON.stringify(pricing.rules))throw Error();}catch{fail('BACKUP_INVALID_DATA','The backup shipping price rules are invalid.');}}
      if(data.shippingAssistance!==undefined){const options=data.shippingAssistance;if(!object(options)||Object.keys(options).some(key=>!['revision','verifyDeliveryAddress','tracking','automaticTracking'].includes(key))||!Number.isSafeInteger(options.revision)||options.revision<0||typeof options.verifyDeliveryAddress!=='boolean'||typeof options.tracking!=='boolean'||options.automaticTracking!==undefined&&typeof options.automaticTracking!=='boolean'||options.automaticTracking===true&&!options.tracking)fail('BACKUP_INVALID_DATA','The backup address and tracking preferences are invalid.');}
    }
    if(entry.path==='shipments/index.protected.json'&&(data.version!==1||!Array.isArray(data.records))) fail('BACKUP_INVALID_DATA','The backup shipment index is invalid.');
    if(entry.path.startsWith('shipments/')&&entry.path!=='shipments/index.protected.json') {
      const id=entry.path.slice(10,-'.protected.json'.length);
      if(data.id!==id||typeof data.quoteId!=='string'||!data.quoteId||data.createdAt==null) fail('BACKUP_INVALID_DATA','A backup shipment record is invalid.');
      try{validateTrackingHistory(data);}catch{fail('BACKUP_INVALID_DATA','A saved tracking report has invalid or changed original fields. Keep the original shipment.');}
      records.set(data.id,data);
    }
    if(entry.path.startsWith('reports/')) {if(data.id!==entry.path.slice(8,-'.protected.json'.length)||!Number.isFinite(new Date(data.savedAt).getTime()))fail('BACKUP_INVALID_DATA','A backup report record is invalid.');try{validateReportSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','A backup report record is invalid.');}}
    if(entry.path==='operations/state.protected.json'){try{validateOperationsSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','The backup counter operations are invalid.');}}
    if(entry.path==='return-charges/state.protected.json'){try{if(Buffer.byteLength(JSON.stringify(data))>MAX_RETURN_CHARGES_BYTES)throw Error();validateReturnChargesSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','The saved return fees are invalid. Keep the original records and choose another backup.');}}
    if(REGISTER_RE.test(entry.path)&&(data.id!==entry.path.slice('register/events/'.length,-'.protected.json'.length)||Buffer.byteLength(JSON.stringify(data))>MAX_REGISTER_EVENT_BYTES))fail('BACKUP_INVALID_DATA','A register journal entry has an invalid identity or size.');
    if(entry.path==='mail-services/state.protected.json'){try{if(Buffer.byteLength(JSON.stringify(data))>MAX_MAIL_SERVICES_BYTES)throw Error();validateMailServicesSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','The backup incoming-package and mailbox records are invalid.');}}
    if(entry.path==='staff/state.protected.json'){try{if(Buffer.byteLength(JSON.stringify(data))>MAX_STAFF_BYTES)throw Error();validateStaffSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','The backup staff and time records are invalid.');}}
    if(entry.path==='customer-accounts/state.protected.json'){try{if(Buffer.byteLength(JSON.stringify(data))>MAX_CUSTOMER_ACCOUNTS_BYTES)throw Error();validateCustomerAccountsSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','The backup customer accounts and invoices are invalid.');}}
    if(entry.path===RETAIL_TAG_BATCH_PATH){try{if(Buffer.byteLength(JSON.stringify(data))>MAX_RETAIL_TAG_BATCH_BYTES)throw Error();validateRetailTagBatchSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','The saved retail tag batches are invalid.');}}
    if(entry.path==='inventory-purchasing/state.protected.json'){try{if(Buffer.byteLength(JSON.stringify(data))>MAX_INVENTORY_PURCHASING_BYTES)throw Error();validateInventoryPurchasingSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','The backup stock orders and deliveries are invalid.');}}
    if(entry.path===LABEL_DESIGNER_PATH){try{if(Buffer.byteLength(JSON.stringify(data))>MAX_LABEL_DESIGNER_BYTES)throw Error();validateLabelDesignerSnapshot(data);validateLabelDesignerLinks({labelDesigner:data});}catch{fail('BACKUP_INVALID_DATA','The backup store-label templates or print records are invalid.');}}
    if(entry.path===PACKAGE_SHELF_LABELS_PATH){try{if(Buffer.byteLength(JSON.stringify(data))>MAX_PACKAGE_SHELF_LABELS_BYTES)throw Error();validatePackageShelfLabelsSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','The backup shelf-label lookup codes or print records are invalid.');}}
    if(entry.path==='carrier-closeout/state.protected.json'){try{if(Buffer.byteLength(JSON.stringify(data))>MAX_CARRIER_CLOSEOUT_BYTES)throw Error();validateCarrierCloseoutSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','The backup carrier paperwork is invalid.');}}
    if(entry.path==='carrier-billing/state.protected.json'){try{if(Buffer.byteLength(JSON.stringify(data))>MAX_CARRIER_BILLING_BYTES)throw Error();validateCarrierBillingSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','The backup carrier-bill reconciliation records are invalid.');}}
    if(entry.path==='notifications/state.protected.json'){try{if(Buffer.byteLength(JSON.stringify(data))>MAX_NOTIFICATIONS_BYTES)throw Error();validateNotificationsSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','The backup customer email records are invalid.');}}
    if(entry.path===MAILBOX_FORMS_SOURCE_PATH||MAILBOX_FORM_PATH_RE.test(entry.path)){try{if(Buffer.byteLength(JSON.stringify(data))>MAX_MAILBOX_FORM_BYTES)throw Error();if(entry.path===MAILBOX_FORMS_SOURCE_PATH)validateMailboxFormSource(data);else{if(entry.path!=='mailbox-forms/'+data.id+'.protected.json')throw Error();validateMailboxFormRecord(data);}}catch{fail('BACKUP_INVALID_DATA','The backup mailbox form source or draft is invalid.');}}
    if(IMPORTED_LABEL_PATH_RE.test(entry.path)){try{if(data.id!==entry.path.split('/')[1].slice(0,-'.protected.json'.length)||Buffer.byteLength(JSON.stringify(data))>MAX_IMPORTED_LABEL_RECORD_BYTES)throw Error();validateImportedLabelRecord(data);}catch{fail('BACKUP_INVALID_DATA','An imported shipping label or its print history is invalid.');}}
    if(entry.path==='mail-services-extras/state.protected.json'){try{if(Buffer.byteLength(JSON.stringify(data))>MAX_MAIL_SERVICES_EXTRAS_BYTES)throw Error();validateMailServicesExtrasSnapshot(data);}catch{fail('BACKUP_INVALID_DATA','The backup forwarding and renewal notes are invalid.');}}
  }
  try{validateTrackingLinks({shipments:records.values(),staff:entries.find(entry=>entry.path==='staff/state.protected.json')?.data});}catch{fail('BACKUP_INVALID_DATA','Saved tracking reports or reviews are missing their original employees. Keep the complete original records.');}
  const importedLabelRecords=new Map(entries.filter(entry=>IMPORTED_LABEL_PATH_RE.test(entry.path)).map(entry=>[entry.data.id,entry.data]));
  for(const record of entries.find(entry=>entry.path==='operations/state.protected.json')?.data?.intakes||[]){
    const document=record.returnDetails?.labelDocument;
    if(document)try{assertReturnLabelDocument(document,record.trackingNumbers,importedLabelRecords.get(document.id)||null);}
    catch{fail('BACKUP_INVALID_DATA','A saved return is missing its original matched label file. Keep the complete backup.');}
  }
  if(!seen.has('settings.protected.json')) fail('BACKUP_INVALID_DATA','The backup is missing its protected store settings.');
  const index=entries.find(entry=>entry.path==='shipments/index.protected.json')?.data;
  if(records.size&&!index) fail('BACKUP_INVALID_DATA','The backup is missing its shipment index.');
  try{validateTrackingIndexLinks({records,index,allowPending:true});}catch{fail('BACKUP_INVALID_DATA','The saved tracking index does not match its original reports. Keep the complete original shipment records.');}
  const ids=new Set(),quotes=new Set();
  for(const item of index?.records||[]) {
    const record=records.get(item.id);
    if(!UUID_RE.test(item.id||'')||typeof item.quoteId!=='string'||ids.has(item.id)||quotes.has(item.quoteId)||item.storageStatus||!record||record.quoteId!==item.quoteId) fail('BACKUP_INCOMPLETE','A shipment is still being saved or needs storage review. Finish that review before making a backup.',409);
    ids.add(item.id);quotes.add(item.quoteId);
  }
  try{validateTrackingIndexLinks({records,index});}catch{fail('BACKUP_INVALID_DATA','The saved tracking index does not match its original reports.');}
  if(ids.size!==records.size) fail('BACKUP_INCOMPLETE','The backup contains a shipment missing from its index.',409);
  for(const reference of entries.find(entry=>entry.path==='settings.protected.json')?.data.rescueReviewRequired?.required||[])if(!records.has(reference.id)||records.get(reference.id).carrier!==reference.carrier)fail('BACKUP_INCOMPLETE','An unresolved rescue reference is missing its original saved shipment. Keep the original recovery files.',409);
  try{validateUntrackedPostageRecords([...records.values()]);}catch{fail('BACKUP_INVALID_DATA','Saved USPS postage is missing its original label proof, has changed pixels, or reuses an existing postage reference. Keep the originals and choose another backup.',409);}
  try{for(const record of records.values()){validateUpsRasterRecord(record);validateShippingSourceRecord(record);}}catch{fail('BACKUP_INVALID_DATA','A saved label, original carrier source or cancellation observation is invalid. Keep the original shipment and choose another backup.',409);}
  try{validateBusinessRecordHistoryEntries(entries);}catch{fail('BACKUP_INCOMPLETE','Earlier owner, recovery or store-trial history is missing or changed. Keep the complete original records.',409);}
  const registerEvents=entries.filter(entry=>REGISTER_RE.test(entry.path));let registerState;
  try{registerState=validateRegisterHistoryRecords({events:registerEvents,checkpoint:entries.find(entry=>entry.path===CHECKPOINT_PATH)?.data,archives:entries.filter(entry=>REGISTER_ARCHIVE_PATH_RE.test(entry.path))}).state;}catch{fail('BACKUP_INCOMPLETE','The backup register journal is incomplete or invalid. Keep the original receipts and choose another backup.',409);}
  const staffState=entries.find(entry=>entry.path==='staff/state.protected.json')?.data,staffArchives=entries.filter(entry=>STAFF_HISTORY_PATH_RE.test(entry.path));
  try{validateCounterWorkspaceLayoutLinks({layouts:entries.find(entry=>entry.path==='settings.protected.json')?.data.counterWorkspaceLayouts,staff:staffState});}catch{fail('BACKUP_INCOMPLETE','Workspace choices are missing their original employee records. Keep the complete original backup.',409);}
  try{validateCancellationCheckLinks({shipments:records.values(),staff:staffState});}catch{fail('BACKUP_INCOMPLETE','Cancellation observations are missing their original employee records. Keep the originals and choose another backup.',409);}
  try{if(staffState)validateStaffHistoryRecords({state:staffState,archives:staffArchives});else if(staffArchives.length)throw Error();}catch{fail('BACKUP_INCOMPLETE','The backup is missing or has changed earlier employee history. Keep the originals and choose another backup.',409);}
  const returnCharges=entries.find(entry=>entry.path==='return-charges/state.protected.json')?.data;
  const carrierBilling=entries.find(entry=>entry.path==='carrier-billing/state.protected.json')?.data;if(carrierBilling){try{validateCarrierBillingLinks({billing:carrierBilling,shipments:[...records.values()],registerState});}catch{fail('BACKUP_INCOMPLETE','Carrier bill adjustments are missing their original shipment or paid-sale records. Keep the originals and choose another backup.',409);}}
  if(returnCharges){try{validateReturnChargesLinks({returnCharges,operations:entries.find(entry=>entry.path==='operations/state.protected.json')?.data,register:registerState});}catch{fail('BACKUP_INCOMPLETE','Return fees are missing their original return or register sale. Keep the original records and choose another backup.',409);}}
  const customerAccounts=entries.find(entry=>entry.path==='customer-accounts/state.protected.json')?.data;
  try{validateActionApprovalLinks(registerState,staffState);}catch{fail('BACKUP_INCOMPLETE','Saved approvals are missing their original employee records. Keep the complete backup.',409);}
  const stocktakes=entries.find(entry=>entry.path===STOCKTAKE_PATH)?.data;if(stocktakes){try{validateStocktakeLinks({stocktakes,registerState,staff:staffState});}catch{fail('BACKUP_INCOMPLETE','Saved stock counts are missing their original employees, items or posting results. Keep the complete original records.',409);}}
  const workDrafts=entries.find(entry=>entry.path===WORK_DRAFTS_PATH)?.data;
  if(workDrafts){try{validateWorkDraftsLinks({workDrafts,staff:staffState,registerState,shipments:records,customerAccounts,settings:entries.find(entry=>entry.path==='settings.protected.json')?.data,mailServices:entries.find(entry=>entry.path==='mail-services/state.protected.json')?.data,operations:entries.find(entry=>entry.path==='operations/state.protected.json')?.data});}catch{fail('BACKUP_INCOMPLETE','Saved typing is missing its original employee or completed business result. Keep the original records and choose a complete backup.',409);}}
  try{validatePickupScanLinks({operations:entries.find(entry=>entry.path==='operations/state.protected.json')?.data,shipments:records,staff:staffState,workDrafts});}catch{fail('BACKUP_INCOMPLETE','A scanned carrier pickup is missing its original intake, box, employee or saved-draft result. Keep the complete original records.',409);}
  const carrierPrograms=entries.find(entry=>entry.path===CARRIER_CAPABILITIES_PATH)?.data;if(carrierPrograms){try{validateCarrierCapabilitiesLinks({capabilities:carrierPrograms,staff:staffState});}catch{fail('BACKUP_INCOMPLETE','Carrier-program approvals are missing their original employee IDs. Keep the original staff history.',409);}}
  const contentsReviews=entries.find(entry=>entry.path===CONTENTS_REVIEWS_PATH)?.data;if(contentsReviews){try{validateContentsReviewsLinks({reviews:contentsReviews,staff:staffState,capabilities:carrierPrograms});}catch{fail('BACKUP_INCOMPLETE','Contents reviews are missing their original employee or carrier-program source. Keep the complete original history.',409);}}
  const retailTagBatches=entries.find(entry=>entry.path===RETAIL_TAG_BATCH_PATH)?.data;if(retailTagBatches){try{validateRetailTagBatchLinks({retailTagBatches,registerState,staff:staffState});}catch{fail('BACKUP_INCOMPLETE','Saved retail tags are missing their original product or employee IDs. Keep the original tag and catalog records.',409);}}
  const inventoryPurchasing=entries.find(entry=>entry.path==='inventory-purchasing/state.protected.json')?.data;
  const carrierCloseout=entries.find(entry=>entry.path==='carrier-closeout/state.protected.json')?.data;
  const notificationRecords=entries.find(entry=>entry.path==='notifications/state.protected.json')?.data;
  const mailboxFormEntries=entries.filter(entry=>MAILBOX_FORM_PATH_RE.test(entry.path)),mailboxFormSource=entries.find(entry=>entry.path===MAILBOX_FORMS_SOURCE_PATH)?.data;
  const packageShelfLabels=entries.find(entry=>entry.path===PACKAGE_SHELF_LABELS_PATH)?.data;
  if(packageShelfLabels){try{validatePackageShelfLabelsLinks({packageShelfLabels,mailServices:entries.find(entry=>entry.path==='mail-services/state.protected.json')?.data});}catch{fail('BACKUP_INCOMPLETE','The shelf labels are missing their original incoming-package records. Keep the originals and choose another backup.',409);}}
  if(mailboxFormSource||mailboxFormEntries.length){try{if(mailboxFormEntries.reduce((n,entry)=>n+Buffer.byteLength(JSON.stringify(entry.data)),mailboxFormSource?Buffer.byteLength(JSON.stringify(mailboxFormSource)):0)>MAX_MAILBOX_FORMS_TOTAL_BYTES)throw Error();validateMailboxFormsLinks({source:mailboxFormSource,records:mailboxFormEntries.map(entry=>entry.data),mailServices:entries.find(entry=>entry.path==='mail-services/state.protected.json')?.data});}catch{fail('BACKUP_INCOMPLETE','The mailbox form drafts are missing their original official form or rental records. Keep the originals and choose another backup.',409);}}
  if(notificationRecords){try{validateNotificationsLinks(notificationRecords,{registerState,customerAccounts,mailServices:entries.find(entry=>entry.path==='mail-services/state.protected.json')?.data,shipments:[...records.values()]});}catch{fail('BACKUP_INCOMPLETE','The email history is missing its original business records. Keep the originals and choose another backup.',409);}}
  if(carrierCloseout){try{validateCarrierCloseoutLinks(carrierCloseout,[...records.values()]);}catch{fail('BACKUP_INCOMPLETE','The carrier paperwork is missing its original shipment and package records. Keep the originals and choose another backup.',409);}}
  if(inventoryPurchasing||Object.keys(registerState.inventoryReceipts||{}).length){try{validateInventoryPurchasingLinks({inventoryPurchasing,registerState});}catch{fail('BACKUP_INCOMPLETE','The backup stock deliveries do not match their original register inventory records. Keep the originals and choose another backup.',409);}}
  const hasAccountRegisterLinks=Object.keys(registerState.invoiceStockReservations||{}).length>0||Object.keys(registerState.invoiceStockReleases||{}).length>0||[...Object.values(registerState.sales||{}),...Object.values(registerState.carts||{})].some(record=>(record.lines||[]).some(line=>line.sourceType==='customer-accounts'));
  if(customerAccounts||hasAccountRegisterLinks){try{validateCustomerAccountsRegisterLinks(customerAccounts,registerState);}catch{fail('BACKUP_INCOMPLETE','The backup invoice payments or stock records are missing their original customer accounts and register evidence. Keep the originals and choose another backup.',409);}}
  const mailServices=entries.find(entry=>entry.path==='mail-services/state.protected.json')?.data;if(mailServices?.pickupBundles){try{validatePickupBundleLinks({mailServices,staff:staffState,registerState});}catch{fail('BACKUP_INCOMPLETE','Grouped package pickups are missing their original packages, employee or storage-payment receipts. Keep the originals and choose a complete backup.',409);}}
  const mailExtras=entries.find(entry=>entry.path==='mail-services-extras/state.protected.json')?.data;
  if(mailExtras||entries.find(entry=>entry.path==='mail-services/state.protected.json')?.data?.packages?.some(parcel=>parcel.status==='forwarded')){try{validateMailServicesExtrasLinks({extras:mailExtras,mailServices:entries.find(entry=>entry.path==='mail-services/state.protected.json')?.data,shipments:records,registerState});}catch{fail('BACKUP_INCOMPLETE','The backup forwarding records do not match their original custody, shipment and register evidence. Keep the originals and choose another backup.',409);}}
  return {files:entries.length,shipments:records.size,reports:entries.filter(entry=>entry.path.startsWith('reports/')).length,hasOperations:seen.has('operations/state.protected.json'),hasMailServices:seen.has('mail-services/state.protected.json'),hasStaff:seen.has('staff/state.protected.json'),hasCustomerAccounts:!!customerAccounts,importedLabels:entries.filter(entry=>IMPORTED_LABEL_PATH_RE.test(entry.path)).length,registerSales:Object.keys(registerState.sales).length,registerEvents:registerEvents.length,bytes:total};
}

async function noLinks(target,{missing=false}={}) {
 try {
  const absolute=path.resolve(target),parsed=path.parse(absolute),parts=absolute.slice(parsed.root.length).split(path.sep).filter(Boolean);let current=parsed.root;
  for(let i=0;i<parts.length;i++) {
    current=path.join(current,parts[i]);let info;
    try{info=await lstat(current);}catch(error){if(missing&&error.code==='ENOENT')return;throw error;}
    if(info.isSymbolicLink()) fail('BACKUP_UNSAFE_PATH','Use a normal local folder, without symbolic links or junctions.');
    if(i<parts.length-1&&!info.isDirectory()) fail('BACKUP_UNSAFE_PATH','The backup folder path is invalid.');
  }
  const actual=await realpath(absolute);
  if(path.resolve(actual).toLowerCase()!==absolute.toLowerCase()) fail('BACKUP_UNSAFE_PATH','Use a normal local folder, without symbolic links or junctions.');
 }catch(error){
  // An earlier boundary may refuse the same unsafe backup path. Preserve the
  // domain refusal only while the original run itself is still intact.
  if(error.code==='TEST_STORAGE_LINK_REJECTED'){requireTestStorageScope();fail('BACKUP_UNSAFE_PATH','Use a normal local folder, without symbolic links or junctions.');}
  throw error;
 }
}
function within(base,target) {const relative=path.relative(base,target);return relative===''||!relative.startsWith(`..${path.sep}`)&&relative!=='..'&&!path.isAbsolute(relative);}
async function checkedFolder(base,input,{checkLinks=true}={}) {
  if(typeof input!=='string'||!path.isAbsolute(input)||input.length>1000||/[\u0000-\u001f]/.test(input)||process.platform==='win32'&&input.startsWith('\\\\')) fail('BACKUP_UNSAFE_PATH','Choose an absolute folder on this PC or a connected backup drive.');
  const target=path.resolve(input);
  if(target===path.parse(target).root)fail('BACKUP_FOLDER_ROOT_REFUSED','Choose a dedicated folder on the backup drive, such as ShipSimple Backups. Do not choose the whole drive.');
  if(within(base,target)||within(target,base)||path.basename(target).startsWith(`.${path.basename(base)}-restore-`)) fail('BACKUP_UNSAFE_PATH','Choose a backup folder separate from ShipSimple’s live data and recovery folders.');
  if(checkLinks)await noLinks(target,{missing:true});return target;
}
async function atomicWrite(filename,bytes,{exclusive=false,authorizeNow=()=>{}}={}) {
  const temp=path.join(path.dirname(filename),`.backup-${randomUUID()}.tmp`);let file;
  try {
    authorizeNow();file=await open(temp,'wx',0o600);authorizeNow();await file.writeFile(bytes);authorizeNow();await file.sync();await file.close();file=null;
    if(exclusive){const exists=await lstat(filename).then(()=>true,error=>{if(error.code==='ENOENT')return false;throw error;});if(exists)fail('BACKUP_ALREADY_EXISTS','That backup file already exists. Try again.');}
    authorizeNow();await rename(temp,filename);
  } finally {await file?.close().catch(()=>{});await unlink(temp).catch(()=>{});}
}
async function scan(directory,cipher,reuse) {
  await noLinks(directory);const files=[];let diskBytes=0,derivedBytes=0,derivedFiles=0;
  async function visit(relative='') {
    const parent=path.join(directory,...relative.split('/').filter(Boolean));
    for(const item of await readdir(parent,{withFileTypes:true})) {
      const name=relative?`${relative}/${item.name}`:item.name,filename=path.join(parent,item.name);
      if(item.isSymbolicLink()) fail('BACKUP_UNSAFE_PATH','A data folder contains a link. Ask the setup person to check it before backing up.');
      if(item.isDirectory()) {if(name.split('/').length>4)fail('BACKUP_UNSAFE_PATH','The local data folder has an unexpected directory structure.');await visit(name);continue;}
      if(!item.isFile())continue;
      if(name==='backup-settings.protected.json')continue;
      if(name.endsWith('.tmp')) fail('BACKUP_BUSY','ShipSimple is still saving. Wait a moment and try again.',409);
      if(!name.endsWith('.protected.json'))continue;
      if(name.startsWith('register/checkpoint-parts/')){if(!PART_RE.test(name))fail('BACKUP_INVALID_DATA','A derived register cache has an unexpected file. Ask the setup person to review it.');await noLinks(filename);const info=await lstat(filename);derivedBytes+=info.size;derivedFiles++;if(info.size>MAX_REGISTER_CHECKPOINT_BYTES*2||derivedBytes>256*1024*1024||derivedFiles>256)fail('BACKUP_TOO_LARGE','The derived register cache needs a storage review.',413);continue;}
      if(!allowedFile(name)) fail('BACKUP_INVALID_DATA','An unfamiliar protected data file needs a setup-person review before backup.');
      await noLinks(filename);files.push({path:name,filename,info:await lstat(filename)});
    }
  }
  await visit();
  async function readBytes(file){
    if(!file.bytes){if(file.info.size>34*1024*1024)fail('BACKUP_TOO_LARGE','A protected record exceeds the supported recovery size.',413);file.bytes=await readFile(file.filename);if(file.bytes.length>34*1024*1024)fail('BACKUP_TOO_LARGE','A protected record exceeds the supported recovery size.',413);file.hash=hash(file.bytes);}
    const earlier=reuse?.get(file.path);if(earlier?.hash===file.hash&&earlier.entry)file.entry=earlier.entry;
  }
  async function load(file){
    await readBytes(file);
    if(!file.entry){try{const envelope=JSON.parse(file.bytes.toString('utf8'));checkEnvelope(file.path,envelope);if(envelope.cipher!==cipher.id)throw Error();let data;if(file.path===CHECKPOINT_PATH)data=createRegisterPortableSeal(await readRegisterCheckpoint({directory:path.join(directory,'register'),cipher,portable:true}));else{const [clear]=await decryptProtectedValues(cipher,[envelope.ciphertext],{maxBytes:MAX_FILE});data=JSON.parse(clear);}file.entry={path:file.path,envelope:{format:envelope.format,...(envelope.kind?{kind:envelope.kind}:{})},data};}catch(error){if(error instanceof BackupError)throw error;fail('BACKUP_INVALID_DATA','A protected history record could not be read. Existing files have not been changed.');}}
    return file.entry;
  }
  // Batch ordinary originals before following history roots. Prepared history
  // groups and journal copies retained behind a checkpoint are never decoded here.
  const hasCheckpoint=files.some(file=>file.path===CHECKPOINT_PATH),ordinary=files.filter(file=>file.path!==CHECKPOINT_PATH&&!RECORD_HISTORY_PATH_RE.test(file.path)&&!STAFF_HISTORY_PATH_RE.test(file.path)&&!REGISTER_ARCHIVE_PATH_RE.test(file.path)&&!(hasCheckpoint&&REGISTER_RE.test(file.path)));let ordinaryBytes=0;
  if(ordinary.length>MAX_RECORDS)fail('BACKUP_TOO_LARGE','The record count exceeds the supported recovery limit.',413);
  for(const file of ordinary){ordinaryBytes+=file.info.size;if(ordinaryBytes>MAX_BACKUP_BYTES)fail('BACKUP_TOO_LARGE','Protected records exceed the supported recovery size.',413);await readBytes(file);}
  await decodeFiles(directory,ordinary,cipher);
  let committed;try{committed=await selectCommittedHistoryFiles({files,loadEntry:load,verifyRetainedEvent:async(file,row)=>{if(file.info.size>34*1024*1024||hash(await readFile(file.filename))!==row.protectedSha256)fail('BACKUP_INCOMPLETE','An original register record changed after archiving. Keep the originals and ask the owner to review recovery.',409);}});}catch(error){if(error instanceof BackupError)throw error;fail('BACKUP_INCOMPLETE','Earlier history is incomplete or changed. Keep the originals and ask the owner to review recovery.',409);}
  for(const file of committed.files){if(file.path!==CHECKPOINT_PATH)diskBytes+=file.info.size;if(file.info.size>34*1024*1024||diskBytes>MAX_BACKUP_BYTES)fail('BACKUP_TOO_LARGE','Protected records exceed the supported recovery size.',413);if(!file.bytes){file.bytes=await readFile(file.filename);file.hash=hash(file.bytes);}if(file.bytes.length>34*1024*1024)fail('BACKUP_TOO_LARGE','A protected record exceeds the supported recovery size.',413);}
  if(committed.files.length>MAX_RECORDS)fail('BACKUP_TOO_LARGE','The record count exceeds the supported recovery limit.',413);
  return committed.files.sort((a,b)=>a.path.localeCompare(b.path));
}
async function decodeFiles(directory,files,cipher){
  const pending=files.filter(file=>!file.entry);
  let envelopes,clearValues;
  try{envelopes=pending.map(file=>{const envelope=JSON.parse(file.bytes.toString('utf8'));checkEnvelope(file.path,envelope);if(envelope.cipher!==cipher.id)throw Error();return envelope;});clearValues=await decryptProtectedValues(cipher,envelopes.map(envelope=>envelope.ciphertext),{maxBytes:MAX_FILE});}catch(error){if(error instanceof BackupError)throw error;fail('BACKUP_INVALID_DATA','A protected record could not be read. Existing files have not been changed.');}
  for(const [i,file] of pending.entries()){
    let data,envelope=envelopes[i];try{if(file.path===CHECKPOINT_PATH){const checkpoint=await readRegisterCheckpoint({directory:path.join(directory,'register'),cipher,portable:true});if(!checkpoint)throw Error();data=createRegisterPortableSeal(checkpoint);envelope={format:checkpoint.version===3?REGISTER_CHECKPOINT_V3_FORMAT:REGISTER_CHECKPOINT_V2_FORMAT};}else data=JSON.parse(clearValues[i]);}catch{fail('BACKUP_INVALID_DATA','A protected record could not be read. Existing files have not been changed.');}
    file.entry={path:file.path,envelope:{format:envelope.format,...(envelope.kind?{kind:envelope.kind}:{})},data};
  }
  const entries=files.map(file=>file.entry);
  const checkpoint=entries.find(entry=>entry.path===CHECKPOINT_PATH);if(checkpoint){try{const hashes=new Map(files.map(file=>[file.path,file.hash]));validateRegisterHistoryRecords({events:entries.filter(entry=>REGISTER_RE.test(entry.path)).map(entry=>({...entry,protectedSha256:hashes.get(entry.path)})),checkpoint:checkpoint.data,archives:entries.filter(entry=>REGISTER_ARCHIVE_PATH_RE.test(entry.path))});}catch{fail('BACKUP_INCOMPLETE','The backup register journal does not match its saved checkpoint. Keep the original receipts and ask the setup person to review it.',409);}}
  return entries;
}
async function snapshot(directory,cipher,isBusy) {
  for(let attempt=0;attempt<3;attempt++) {
    if(await isBusy()) fail('BACKUP_BUSY','Wait for the current counter save, purchase or print action to finish. Resolve any purchase hold before backing up.',409);
    const first=await scan(directory,cipher),entries=await decodeFiles(directory,first,cipher);
    const counts=validateEntries(entries),second=await scan(directory,cipher,new Map(first.map(file=>[file.path,file])));
    if(entries.find(entry=>entry.path==='settings.protected.json')?.data.shippingHold||await isBusy())fail('BACKUP_BUSY','Wait for the current counter save, purchase or print action to finish. Resolve any purchase hold before backing up.',409);
    if(JSON.stringify(first.map(file=>[file.path,file.hash]))===JSON.stringify(second.map(file=>[file.path,file.hash])))return {entries,counts};
  }
  fail('BACKUP_BUSY','Records changed while the backup was being made. Wait for counter work to finish and try again.',409);
}
async function encryptPortable(payload,secret) {
  const header={format:FORMAT,createdAt:payload.createdAt,cipher:'AES-256-GCM',kdf:KDF,salt:randomBytes(16).toString('base64'),iv:randomBytes(12).toString('base64')};
  const key=await scrypt(passphrase(secret),Buffer.from(header.salt,'base64'),32,{N:KDF.N,r:KDF.r,p:KDF.p,maxmem:64*1024*1024});
  try{const cipher=createCipheriv('aes-256-gcm',key,Buffer.from(header.iv,'base64'));cipher.setAAD(Buffer.from(JSON.stringify(header)));const ciphertext=Buffer.concat([cipher.update(JSON.stringify(payload),'utf8'),cipher.final()]);return Buffer.from(JSON.stringify({...header,tag:cipher.getAuthTag().toString('base64'),sha256:hash(ciphertext),ciphertext:ciphertext.toString('base64')}));}finally{key.fill(0);}
}
function base64(value,length) {
  if(typeof value!=='string'||!value||value.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(value))fail('BACKUP_INVALID','Choose a valid ShipSimple encrypted backup file.');
  const bytes=Buffer.from(value,'base64');if(length&&bytes.length!==length)fail('BACKUP_INVALID','The backup encryption header is invalid.');return bytes;
}
async function decryptPortable(input,secret) {
  if(!(typeof input==='string'||Buffer.isBuffer(input))||Buffer.byteLength(input)>MAX_BACKUP_BYTES)fail('BACKUP_TOO_LARGE','Choose a ShipSimple encrypted backup smaller than 96 MB.',413);
  let envelope;try{envelope=JSON.parse(String(input));}catch{fail('BACKUP_INVALID','Choose a valid ShipSimple encrypted backup file.');}
  if(!object(envelope)||envelope.format!==FORMAT||envelope.cipher!=='AES-256-GCM'||!Number.isSafeInteger(envelope.createdAt)||envelope.createdAt<0||JSON.stringify(envelope.kdf)!==JSON.stringify(KDF)||!/^[a-f0-9]{64}$/.test(envelope.sha256||''))fail('BACKUP_INVALID','The backup format or encryption settings are unsupported.');
  const salt=base64(envelope.salt,16),iv=base64(envelope.iv,12),tag=base64(envelope.tag,16),ciphertext=base64(envelope.ciphertext);
  if(ciphertext.length>MAX_TOTAL+4*1024*1024||hash(ciphertext)!==envelope.sha256)fail('BACKUP_INVALID','The backup is incomplete or has been changed. Choose another copy.');
  const key=await scrypt(passphrase(secret),salt,32,{N:KDF.N,r:KDF.r,p:KDF.p,maxmem:64*1024*1024});let clear;
  try{const decipher=createDecipheriv('aes-256-gcm',key,iv);const header={format:envelope.format,createdAt:envelope.createdAt,cipher:envelope.cipher,kdf:envelope.kdf,salt:envelope.salt,iv:envelope.iv};decipher.setAAD(Buffer.from(JSON.stringify(header)));decipher.setAuthTag(tag);clear=Buffer.concat([decipher.update(ciphertext),decipher.final()]);}catch{fail('BACKUP_PASSWORD_OR_DAMAGE','The backup passphrase is incorrect, or this backup is damaged. Existing data has not been changed.');}finally{key.fill(0);}
  let payload;try{payload=JSON.parse(clear.toString('utf8'));}catch{fail('BACKUP_INVALID','The decrypted backup data is invalid.');}finally{clear.fill(0);}
  if(!object(payload)||payload.version!==1||payload.createdAt!==envelope.createdAt)fail('BACKUP_INVALID','The backup contents do not match its encryption header.');
  if(payload.sourceSoftware!==undefined)validateSourceSoftware(payload.sourceSoftware);
  const counts=validateEntries(payload.entries);return {payload,counts,digest:hash(Buffer.from(String(input)))};
}

export async function createBackupService(options={}){
 if(!options||typeof options!=='object'||Array.isArray(options))throw TypeError('Use explicit backup service storage options.');
 if('memory' in options)resolveStorageTarget(options,{name:'Backup service storage'});
  let {store,directory=store?.directory,cipher,now=()=>Date.now(),isBusy=()=>false,restrictPermissions=true,offsiteTransport}=options;
 if(directory!==undefined)directory=resolveStorageTarget({directory},{name:'Backup service storage'}).directory;

  if(directory===undefined)return {status:async()=>({available:false,configured:false,automatic:false,message:'Backups are available in the installed Windows counter.'}),start(){},stop(){},tick:async()=>null};
  directory=path.resolve(directory);cipher??=createWindowsCipher({maxBytes:MAX_FILE});
  const configFile=path.join(directory,'backup-settings.protected.json'),defaultFolder=path.join(path.dirname(directory),'ShipSimple Backups');
  let config=null,configError=null,timer=null,busy=false,restoreInProgress=false,queue=Promise.resolve();
   let offsiteJob=null;
  const measurements=createCapacityObservationsStore({directory,cipher,writeAtomic:atomicWrite,restrictDirectory:restrictPermissions?restrictWindowsDirectory:async()=>{}});
  const evidence=createRecoveryEvidenceStore({directory,cipher,writeAtomic:atomicWrite,restrictPermissions}),sourceProofs=new Map();
  function checkedSource(checked,bytes,filename='Uploaded encrypted backup',{authorizationKey='direct'}={}){const token=randomUUID(),source=recoveryBackupIdentity({filename,bytes,createdAt:checked.payload.createdAt,software:checked.payload.sourceSoftware});for(const[id,proof]of sourceProofs)if(proof.expiresAt<=now())sourceProofs.delete(id);while(sourceProofs.size>=8)sourceProofs.delete(sourceProofs.keys().next().value);const proof={token,backup:source,authorizationKey,expiresAt:now()+15*60*1000};sourceProofs.set(token,proof);return {sourceToken:token,expiresAt:proof.expiresAt,backup:structuredClone(source)};}
  try{await noLinks(configFile);const envelope=JSON.parse(await readFile(configFile,'utf8'));if(envelope.format!==CONFIG_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')throw Error();config=JSON.parse(await cipher.decrypt(envelope.ciphertext));passphrase(config.passphrase);await checkedFolder(directory,config.folder);if(config.secondCopyFolder)await secondFolder(config.secondCopyFolder,config.folder,{checkLinks:false});if(config.version!==1||typeof config.automatic!=='boolean')throw Error();}catch(error){config=null;if(error.code!=='ENOENT')configError='Backup settings could not be opened. Set up backups again with this Windows account. Existing backups are preserved.';}
  function serialize(operation){const result=queue.then(operation);queue=result.catch(()=>{});return result;}
  async function save(next,authorizeNow=()=>{}){authorizeNow();await noLinks(directory);authorizeNow();const content=JSON.stringify({format:CONFIG_FORMAT,cipher:cipher.id,ciphertext:await cipher.encrypt(JSON.stringify(next))});authorizeNow();await atomicWrite(configFile,content,{authorizeNow});config=next;configError=null;}
  const ownerMaterials=data=>hash(Buffer.from(JSON.stringify({managerPinHash:data.managerPinHash??null,managerAuth:data.managerAuth??null,ownerSecurity:data.ownerSecurity??null,ownerSecurityRestores:data.ownerSecurityRestores??null})));
  function bindOwnerMaterials(authorizeNow){const credentials=store.read(),expected=ownerMaterials(credentials);return {credentials,check(){authorizeNow();if(ownerMaterials(store.read())!==expected)fail('RESTORE_OWNER_CHANGED','Owner-access records changed while recovery was being prepared. Keep current access and review this recovery again.',409);return true;}};}
  const restorePending=()=>lstat(pendingFilename(directory)).then(()=>true,error=>{if(error.code==='ENOENT')return false;throw error;});
  const status=async()=>{const pending=await restorePending();const secondCopyCurrent=!!config?.lastId&&config?.secondCopyId===config.lastId&&!config.lastCopyError;const secondCopyHealth=!config?.secondCopyFolder?'off':config.lastCopyError?'error':secondCopyCurrent?'synced':'pending';return {available:true,configured:!!config,automatic:config?.automatic===true,folder:config?.folder||defaultFolder,lastSuccessAt:config?.lastSuccessAt||null,lastFilename:config?.lastFilename||null,lastBackupBytes:config?.lastBackupBytes??null,lastBackupPlaintextBytes:config?.lastBackupPlaintextBytes??null,lastBackupRecordBytes:config?.lastBackupRecordBytes??null,lastError:configError||config?.lastError||null,secondCopyFolder:config?.secondCopyFolder||'',secondCopyCurrent,secondCopyHealth,secondCopyRetention:normalizeRetentionCount(config?.secondCopyRetention,DEFAULT_SECOND_COPY_RETENTION),lastCopyAt:config?.lastCopyAt||null,lastCopyFilename:config?.lastCopyFilename||null,lastCopySha256:config?.lastCopySha256||null,lastCopyPrunedCount:config?.lastCopyPrunedCount??0,lastCopyError:config?.lastCopyError||null,lastRecoveryCheckAt:config?.lastRecoveryCheckAt||null,lastRecoveryCheckFilename:config?.lastRecoveryCheckFilename||null,recoveryCheckCurrent:!!config?.lastId&&config?.lastRecoveryCheckId===config.lastId&&!config.lastRecoveryCheckError,lastRecoveryCheckError:config?.lastRecoveryCheckError||null,busy:busy||restoreInProgress,restoreInProgress,backupPassphraseSaved:!!config,pendingRestore:pending,restorePending:pending};};
  async function assertIdle(){if(await restorePending())fail('RESTORE_PENDING','Recovery is already staged. Close and reopen ShipSimple before making changes.',409);if(store?.read().rescueReviewRequired)fail('RESCUE_REVIEW_REQUIRED','Finish the separate owner rescue review before making a normal backup or replacing these records. Original rescue files are kept.',409);if(store?.read().shippingHold||await isBusy())fail('BACKUP_BUSY','Wait for the current counter save, purchase or print action to finish. Resolve any purchase hold before backing up or restoring.',409);}
  async function secondFolder(input,primary,options){const target=await checkedFolder(directory,input,options);if(within(primary,target)||within(target,primary))fail('BACKUP_COPY_FOLDER_INVALID','Choose an extra-copy folder separate from the main backup folder. A different drive is best.');return target;}
  async function readyFolder(folder,authorizeNow=()=>{}){authorizeNow();await mkdir(folder,{recursive:true,mode:0o700});await noLinks(folder);const files=await readdir(folder,{withFileTypes:true});if(files.some(file=>!file.isFile()||!isDedicatedBackupEntry(file.name)))fail('BACKUP_FOLDER_NOT_DEDICATED','Choose an empty folder, or a folder containing only ShipSimple backup files. Other folders and their permissions are kept unchanged.');authorizeNow();if(restrictPermissions)await restrictWindowsDirectory(folder);authorizeNow();return folder;}
  async function removeRehearsal(folder){const target=path.resolve(folder),parent=path.resolve(path.dirname(directory));if(path.dirname(target)!==parent||!/^\.shipsimple-recovery-check-[a-f0-9-]{36}$/.test(path.basename(target)))throw Error('Unexpected recovery-check cleanup path');await noLinks(target);await rm(target,{recursive:true,force:true});}
  async function readBackup(id){
    if(!config||!UUID_RE.test(id||''))fail('BACKUP_NOT_FOUND','That backup is not available.',404);
    const folder=await checkedFolder(directory,config.folder);await noLinks(folder);const filenames=(await readdir(folder)).filter(name=>new RegExp(`^ShipSimple-[0-9TZ-]+-${id}\\.shipbackup$`).test(name));
    if(filenames.length!==1)fail('BACKUP_NOT_FOUND','That backup is not available.',404);const filename=filenames[0],target=path.join(folder,filename);await noLinks(target);const info=await lstat(target);if(!info.isFile()||info.size>MAX_BACKUP_BYTES)fail('BACKUP_TOO_LARGE','The backup file exceeds 96 MB.',413);const bytes=await readFile(target);if(bytes.length>MAX_BACKUP_BYTES)fail('BACKUP_TOO_LARGE','The backup file exceeds 96 MB.',413);return {filename,bytes};
  }
  async function latestCheckedBackup(){if(!config?.lastId)fail('BACKUP_NOT_FOUND','Make a backup before checking its recovery identity.',409);const file=await readBackup(config.lastId),checked=await decryptPortable(file.bytes,config.passphrase);if(file.filename!==config.lastFilename||checked.payload.createdAt!==config.lastSuccessAt||config.lastBackupSha256&&hash(file.bytes)!==config.lastBackupSha256)fail('BACKUP_IDENTITY_CHANGED','The saved backup file no longer matches its original checked identity. Keep it and choose an unchanged copy before making a recovery kit.',409);return {...file,checked};}
   function offsiteStatus(){
     const destination=config?.offsite,proof=config?.offsiteProof;
     return {backupConfigured:!!config,latestBackupAvailable:!!config?.lastId,folder:destination?.folder||'',username:destination?.username||'',running:offsiteJob?.running===true,checked:proof||null,current:!!proof&&proof.id===config.lastId&&proof.sha256===config.lastBackupSha256&&proof.bytes===config.lastBackupBytes,error:offsiteJob?.error||null};
   }
   async function finishOffsite(job,destination,file,authorizeNow){
     const guard=()=>{authorizeNow();if(offsiteJob!==job||config?.offsite?.id!==destination.id)fail('OFFSITE_SETTINGS_CHANGED','The offsite settings changed. Check the latest backup again.');};
     try{
       const result=await verifyOffsiteCopy({destination,filename:file.filename,bytes:file.bytes,authorizeNow:guard,transport:offsiteTransport});
       await serialize(async()=>{
         guard();
         await save({...config,offsiteProof:{id:job.id,...result,checkedAt:now()}},guard);
       });
     }catch(error){
       if(offsiteJob===job)job.error=error instanceof OffsiteBackupError||error instanceof BackupError?error.message:'The offsite check could not finish. Your local backup is safe. Reopen backups and check the file again.';
     }finally{job.running=false;}
   }
  async function copyLatestInternal({authorizeNow=()=>{}}={}){
    authorizeNow();
    if(!config?.secondCopyFolder)fail('BACKUP_COPY_SETUP_REQUIRED','Choose an extra-copy folder first.',409);
    if(!config.lastId)fail('BACKUP_NOT_FOUND','Make a backup before saving an extra copy.',409);
    const id=config.lastId;
    try{
      const {filename,bytes}=await readBackup(id);await decryptPortable(bytes,config.passphrase);authorizeNow();const folder=await readyFolder(await secondFolder(config.secondCopyFolder,config.folder),authorizeNow),target=path.join(folder,filename);
      const exists=await lstat(target).then(()=>true,error=>{if(error.code==='ENOENT')return false;throw error;});
      if(exists){await noLinks(target);const info=await lstat(target);if(!info.isFile()||info.size!==bytes.length||hash(await readFile(target))!==hash(bytes))fail('BACKUP_COPY_CONFLICT','An extra copy with this name has changed. Keep it and ask the setup person to check the extra-copy folder.');}
      else await atomicWrite(target,bytes,{exclusive:true,authorizeNow});
      await noLinks(target);const stored=await readFile(target);const digest=hash(bytes);if(stored.length!==bytes.length||hash(stored)!==digest)fail('BACKUP_COPY_VERIFY_FAILED','The extra copy could not be checked. The main backup is still saved.');
      const sidecarTarget=path.join(folder,`${filename}.sha256`);
      await atomicWrite(sidecarTarget,`${digest}  ${filename}\n`,{authorizeNow});
      const retention=normalizeRetentionCount(config.secondCopyRetention,DEFAULT_SECOND_COPY_RETENTION);
      let prunedCount=0;
      if(retention>0){const pruneResult=await pruneSecondaryBackups({folder,keepCount:retention,protectedFilename:filename}).catch(()=>({pruned:[]}));prunedCount=pruneResult.pruned.length;}
      const copiedAt=now();await save({...config,secondCopyId:id,lastCopyAt:copiedAt,lastCopyFilename:filename,lastCopySha256:digest,lastCopyPrunedCount:prunedCount,lastCopyError:null},authorizeNow);authorizeNow();return {copied:true,filename,folder,copiedAt,sha256:digest,prunedCount};
    }catch(error){authorizeNow();const message=error instanceof BackupError?error.message:'The extra copy could not be saved. Reconnect the backup drive and try Save extra copy again. The main backup is still saved.';try{await save({...config,lastCopyError:message},authorizeNow);}catch{authorizeNow();configError='The main backup is saved, but the extra-copy result could not be recorded.';}return {copied:false,error:message};}
  }
  async function createInternal({authorizeNow=()=>{}}={}){
    authorizeNow();
    if(!config)fail('BACKUP_SETUP_REQUIRED','Set up the backup passphrase first.',409);busy=true;
    try{
      await assertIdle();authorizeNow();
      const folder=await readyFolder(await checkedFolder(directory,config.folder),authorizeNow);
      const {entries,counts}=await snapshot(directory,cipher,async()=>store?.read().shippingHold||await isBusy());
      const id=randomUUID(),createdAt=now(),filename=`ShipSimple-${new Date(createdAt).toISOString().replace(/[:.]/g,'-')}-${id}.shipbackup`,portable={version:1,createdAt,sourceSoftware:sourceSoftware(APP_VERSION),entries},bytes=await encryptPortable(portable,config.passphrase);
      if(bytes.length>MAX_BACKUP_BYTES)fail('BACKUP_TOO_LARGE','The encrypted backup exceeds 96 MB.',413);
      const target=path.join(folder,filename);await atomicWrite(target,bytes,{exclusive:true,authorizeNow});await noLinks(target);const stored=await readFile(target);const verified=await decryptPortable(stored,config.passphrase);if(verified.digest!==hash(bytes))throw Error('Backup verification failed');
      await save({...config,lastSuccessAt:createdAt,lastFilename:filename,lastId:id,lastBackupBytes:bytes.length,lastBackupSha256:hash(bytes),lastBackupPlaintextBytes:Buffer.byteLength(JSON.stringify(portable)),lastBackupRecordBytes:counts.bytes,lastError:null},authorizeNow);const secondCopy=config.secondCopyFolder?await copyLatestInternal({authorizeNow}):null;authorizeNow();return {id,filename,createdAt,bytes:bytes.length,counts,folder,secondCopy};
    }catch(error){authorizeNow();const message=error instanceof BackupError?error.message:'The backup could not be saved and verified. Check the backup folder and available disk space.';try{await save({...config,lastError:message},authorizeNow);}catch{authorizeNow();configError=message;}if(error instanceof BackupError)throw error;throw new BackupError('BACKUP_FAILED',message,500);}finally{busy=false;}
  }
  return {
    status,
    async suggestedTargets(_input,{authorizeNow=()=>{}}={}){authorizeNow();return {targets:discoverBackupTargets({primaryFolder:config?.folder||defaultFolder})};},
     offsiteStatus(_input,{authorizeNow=()=>{}}={}){authorizeNow();return offsiteStatus();},
     configureOffsite(input,{authorizeNow=()=>{}}={}){return serialize(async()=>{
       authorizeNow();
       if(!config)fail('BACKUP_SETUP_REQUIRED','Set up the backup password first.',409);
       if(offsiteJob?.running)fail('OFFSITE_BUSY','Wait for the current offsite check to finish.');
       const destination=input?.disconnect===true?null:offsiteDestination(input);
       await save({...config,offsite:destination&&{...destination,id:randomUUID()},offsiteProof:null},authorizeNow);
       offsiteJob=null;
       return offsiteStatus();
     });},
     copyOffsite(_input,{authorizeNow=()=>{}}={}){return serialize(async()=>{
       authorizeNow();
       if(offsiteJob?.running)return offsiteStatus();
       if(!config?.offsite)fail('OFFSITE_SETUP_REQUIRED','Connect the offsite folder first.');
       if(config.lastId&&!config.lastBackupSha256)fail('OFFSITE_NEW_BACKUP_REQUIRED','Choose Back up now to make a fresh checked backup, then copy it offsite.');
       // A failed or interrupted recheck must not leave the same file marked verified after restart.
       if(config.offsiteProof?.id===config.lastId&&config.lastId)await save({...config,offsiteProof:null},authorizeNow);
       const file=await latestCheckedBackup();
       authorizeNow();
       const destination={...offsiteDestination(config.offsite),id:config.offsite.id},job={id:config.lastId,running:true,error:null};
       offsiteJob=job;
       setImmediate(()=>void finishOffsite(job,destination,file,authorizeNow));
       return offsiteStatus();
     });},
    async capacityStatus(_input,{authorizeNow=()=>{}}={}){authorizeNow();const {entries}=await snapshot(directory,cipher,()=>{authorizeNow();return false;}),report=buildCapacityRegistry({entries,checkedAt:now()}),state=await measurements.read();authorizeNow();return {...report,growth:buildCapacityForecasts(report,state,{now:now()}),latestVerifiedBackup:config?.lastId?{id:config.lastId,createdAt:config.lastSuccessAt,recordBytes:config.lastBackupRecordBytes??null,encryptedBytes:config.lastBackupBytes??null}:null};},
    async capacityMeasurementReceipt(requestId,{authorizeNow=()=>{}}={}){authorizeNow();const state=await measurements.read(),observation=state.observations.find(row=>row.id===requestId);if(!observation)fail('CAPACITY_MEASUREMENT_NOT_FOUND','That measurement is outside the saved recent window. Show current space before starting a new measurement.',404);const result=await this.capacityStatus(undefined,{authorizeNow});authorizeNow();return {report:result,growth:result.growth,observation,repeated:true};},
    measureCapacity(input,{authorizeNow=()=>{}}={}){return serialize(async()=>{authorizeNow();const {entries}=await snapshot(directory,cipher,()=>{authorizeNow();return false;}),report=buildCapacityRegistry({entries,checkedAt:now()}),saved=await measurements.append(input,report,{authorizeNow});authorizeNow();return {report,growth:buildCapacityForecasts(report,saved.state,{now:now()}),observation:saved.observation,repeated:saved.repeated};});},
    async recoveryStatus(_input,{authorizeNow=()=>{}}={}){authorizeNow();const state=await evidence.read({authorizeNow}),capacity=await evidence.capacity();authorizeNow();return {available:true,hasVerifiedLocalBackup:!!config?.lastId,records:[...state.records].reverse(),recordCount:state.records.length,activeRecordCount:capacity.active,archivedRecordCount:capacity.archived,recordLimit:MAX_RECOVERY_DRILLS,allOriginalsRetained:true,offsiteVerified:false};},
    async recoverySource(_input,access={}){const {authorizeNow=()=>{}}=access;authorizeNow();if(!config?.lastId)fail('BACKUP_NOT_FOUND','Make a backup before checking its recovery identity.',409);const {filename,bytes,checked}=await latestCheckedBackup();authorizeNow();return checkedSource(checked,bytes,filename,access);},
    async recoveryKit(_input,{authorizeNow=()=>{}}={}){authorizeNow();if(!config?.lastId)fail('BACKUP_NOT_FOUND','Make a backup before downloading a recovery kit.',409);const {filename,bytes,checked}=await latestCheckedBackup();authorizeNow();const result=buildRecoveryKit({filename,bytes,backupCreatedAt:checked.payload.createdAt,software:checked.payload.sourceSoftware,createdAt:now(),generatorVersion:APP_VERSION});authorizeNow();return result;},
    async recoveryDrillReceipt(requestId,{authorizeNow=()=>{}}={}){authorizeNow();const record=await evidence.receipt(requestId);authorizeNow();if(!record)recoveryFail('RECOVERY_DRILL_NOT_FOUND','No saved recovery test matches this request.',404);return {record};},
    recordRecoveryDrill(input,{authorizeNow=()=>{},authorizationKey='direct'}={}){return serialize(async()=>{authorizeNow();const old=await evidence.receipt(input?.requestId);authorizeNow();if(old){if(old.requestFingerprint!==recoverySha(Buffer.from(JSON.stringify(input))))recoveryFail('RECOVERY_DRILL_REQUEST_CHANGED','This request already recorded different results. Open its original result instead.',409);return {record:old,recovered:true};}await assertIdle();authorizeNow();const proof=sourceProofs.get(input?.sourceToken);if(!proof||proof.expiresAt<=now()||proof.authorizationKey!==authorizationKey)recoveryFail('RECOVERY_SOURCE_CHECK_REQUIRED','Check the exact backup again before recording this test. Your earlier evidence is kept.',409);const record=newRecoveryDrill(input,proof.backup,{now});busy=true;try{const saved=await evidence.append(record,{authorizeNow});authorizeNow();return {record:saved,recovered:false};}finally{busy=false;}});},
    setup(input,{authorizeNow=()=>{}}={}){return serialize(async()=>{authorizeNow();if(!object(input))fail('BACKUP_SETUP_REQUIRED','Choose a backup passphrase and folder.');await assertIdle();authorizeNow();const folder=await checkedFolder(directory,input.folder||defaultFolder);const secret=passphrase(input.passphrase);if(typeof input.automatic!=='boolean')fail('BACKUP_SETUP_REQUIRED','Choose whether to make automatic backups.');const secondCopyFolder=config?.secondCopyFolder?await secondFolder(config.secondCopyFolder,folder):'';await readyFolder(folder,authorizeNow);await save({version:1,folder,passphrase:secret,automatic:input.automatic,secondCopyFolder,offsite:config?.offsite??null,offsiteProof:config?.offsiteProof??null,lastSuccessAt:null,lastFilename:null,lastError:null},authorizeNow);const value=await status();authorizeNow();return value;});},
    create(_input,access){return serialize(()=>createInternal(access));},
    download:readBackup,
    configureCopy(input,{authorizeNow=()=>{}}={}){return serialize(async()=>{authorizeNow();if(!config)fail('BACKUP_SETUP_REQUIRED','Set up the backup password first.',409);await assertIdle();authorizeNow();if(!object(input)||typeof input.folder!=='string')fail('BACKUP_COPY_SETUP_REQUIRED','Choose a folder for the extra copy, or leave it blank to turn this off.');const folder=input.folder.trim()?await secondFolder(input.folder.trim(),config.folder):'';const retention=normalizeRetentionCount(input.retention,config.secondCopyRetention??DEFAULT_SECOND_COPY_RETENTION);if(folder)await readyFolder(folder,authorizeNow);busy=true;try{await save({...config,secondCopyFolder:folder,secondCopyRetention:retention,secondCopyId:null,lastCopyAt:null,lastCopyFilename:null,lastCopySha256:null,lastCopyPrunedCount:0,lastCopyError:null},authorizeNow);if(folder&&config.lastId)await copyLatestInternal({authorizeNow});const value=await status();authorizeNow();return value;}finally{busy=false;}});},
    copyLatest(_input,{authorizeNow=()=>{}}={}){return serialize(async()=>{authorizeNow();await assertIdle();authorizeNow();busy=true;try{return await copyLatestInternal({authorizeNow});}finally{busy=false;}});},
    testRecovery(_input,{authorizeNow=()=>{}}={}){return serialize(async()=>{
      authorizeNow();if(!config?.lastId)fail('BACKUP_NOT_FOUND','Make a backup before testing recovery.',409);await assertIdle();authorizeNow();busy=true;let rehearsal;
      try{
        const {filename,bytes}=await readBackup(config.lastId),checked=await decryptPortable(bytes,config.passphrase);authorizeNow();
        const candidate=path.join(path.dirname(directory),'.shipsimple-recovery-check-'+randomUUID());await mkdir(candidate,{mode:0o700});rehearsal=candidate;await noLinks(rehearsal);authorizeNow();if(restrictPermissions)await restrictWindowsDirectory(rehearsal);authorizeNow();
        const target=path.join(rehearsal,'Sample recovery');await mkdir(target,{mode:0o700});authorizeNow();
        await stage(target,cipher,checked,{restrictPermissions,now,authorizeNow});authorizeNow();const applied=await applyPendingRestore({directory:target,cipher,restrictPermissions,now});authorizeNow();if(!applied?.applied)fail('BACKUP_RECOVERY_CHECK_FAILED','The temporary recovery could not be completed. Current store records were not changed.',500);
        const files=await scan(target,cipher),entries=await decodeFiles(target,files,cipher),counts=validateEntries(entries),recordCounts=value=>Object.fromEntries(Object.entries(value).filter(([key])=>key!=='bytes'));if(JSON.stringify(recordCounts(counts))!==JSON.stringify(recordCounts(checked.counts)))fail('BACKUP_RECOVERY_CHECK_FAILED','The temporary recovery record counts did not match. Current store records were not changed.',500);
        await removeRehearsal(rehearsal);rehearsal=null;
        const checkedAt=now();await save({...config,lastRecoveryCheckAt:checkedAt,lastRecoveryCheckId:config.lastId,lastRecoveryCheckFilename:filename,lastRecoveryCheckError:null},authorizeNow);authorizeNow();return {checked:true,checkedAt,filename,counts,activeRecordsChanged:false,notice:'The backup opened and rebuilt recovery files in a temporary workspace on this Windows account. Current store records were not replaced. Keep the backup password separately; a replacement PC still needs its own recovery test.'};
      }catch(error){authorizeNow();const message=error instanceof BackupError?error.message:'The recovery test could not finish. Current store records were not changed. Check the backup and available disk space.';try{await save({...config,lastRecoveryCheckError:message},authorizeNow);}catch{authorizeNow();configError=message;}if(error instanceof BackupError)throw error;throw new BackupError('BACKUP_RECOVERY_CHECK_FAILED',message,500);
      }finally{try{if(rehearsal)await removeRehearsal(rehearsal);}finally{busy=false;}}
    });},
    async inspect(input,access={}){const {authorizeNow=()=>{}}=access;authorizeNow();const checked=await decryptPortable(input?.backup,input?.passphrase);authorizeNow();return {recoverySource:checkedSource(checked,Buffer.from(input.backup),'Uploaded encrypted backup',access),sourceSoftwareVersion:checked.payload.sourceSoftware?.version??null,inspectionDigest:checked.digest,createdAt:checked.payload.createdAt,counts:checked.counts,bytes:Buffer.byteLength(input.backup),notice:'Recovery replaces the active local records on the next app restart. Current files are preserved. Carrier purchases and printer approval will need manager review.'};},
    stageRestore(input,{authorizeNow=()=>{}}={}){return serialize(async()=>{authorizeNow();await assertIdle();authorizeNow();if(input?.confirmed!==true)fail('RESTORE_CONFIRMATION_REQUIRED','Confirm recovery after reviewing the backup summary.');const checked=await decryptPortable(input.backup,input.passphrase);authorizeNow();if(input.inspectionDigest!==checked.digest)fail('RESTORE_INSPECTION_REQUIRED','Inspect this exact backup before confirming recovery.');await assertIdle();authorizeNow();restoreInProgress=true;const preservedOwner=bindOwnerMaterials(authorizeNow);try{const result=await stage(directory,cipher,checked,{restrictPermissions,now,beforeCommit:assertIdle,authorizeNow:preservedOwner.check,ownerCredentials:preservedOwner.credentials});if(store?.update)await store.update(data=>{authorizeNow();data.maintenanceRestorePending=true;});authorizeNow();return {...result,restartRequired:true};}finally{restoreInProgress=false;}});},
    stageVerifiedRescue(verified,{authorizeNow=()=>{}}={}){return serialize(async()=>{authorizeNow();await assertIdle();if(!store?.read().managerPinHash)fail('RESCUE_TARGET_OWNER_REQUIRED','Set up this PC’s owner access before using a sealed rescue.',409);const {verifiedRescueForStage}=await import('./sealed-rescue.mjs'),checked=verifiedRescueForStage(verified),prepared=prepareRescueStageEntries(checked,store.read(),now()),counts=validateEntries(prepared.entries);authorizeNow();await assertIdle();restoreInProgress=true;const preservedOwner=bindOwnerMaterials(authorizeNow);try{const result=await stage(directory,cipher,{payload:{createdAt:checked.payload.createdAt,entries:prepared.entries},counts,digest:checked.inspectionDigest},{restrictPermissions,now,beforeCommit:assertIdle,authorizeNow:preservedOwner.check,ownerCredentials:preservedOwner.credentials});if(store?.update)await store.update(data=>{authorizeNow();data.maintenanceRestorePending=true;},{authorizeNow});authorizeNow();return {...result,restartRequired:true,sealedRescue:true,requiresOwnerReconciliation:true};}finally{restoreInProgress=false;}});},
    async tick(){if(!config?.automatic||busy)return null;return serialize(async()=>{if(!config?.automatic)return null;if(config.lastSuccessAt&&now()-config.lastSuccessAt<DAY){if(config.secondCopyFolder&&config.lastId&&config.secondCopyId!==config.lastId){await assertIdle();busy=true;try{return await copyLatestInternal();}finally{busy=false;}}return null;}return createInternal();});},
    start(){if(timer)return;timer=setInterval(()=>{this.tick().catch(()=>{});},60000);timer.unref?.();this.tick().catch(()=>{});},
    stop(){clearInterval(timer);timer=null;offsiteJob=null;return queue;},
  };
}

function pendingFilename(directory){return path.join(path.dirname(directory),`.${path.basename(directory)}-pending-restore.json`);}
// Internal continuity adapters reuse the same record allowlist and cross-record
// validators. These exports are never browser routes and contain no passwords.
export function isPortableBusinessRecord(filename){return allowedFile(filename);}
export function checkPortableBusinessEnvelope(filename,envelope){if(!allowedFile(filename))fail('BACKUP_INVALID_DATA','The portable business record path is invalid.');checkEnvelope(filename,envelope);return true;}
export function validatePortableBusinessEntries(entries){return validateEntries(entries);}
export function validateRescueLedgerEntries(entries){
 try{validateRegisterHistoryRecords({events:entries.filter(entry=>REGISTER_RE.test(entry?.path)),checkpoint:entries.find(entry=>entry?.path===CHECKPOINT_PATH)?.data,archives:entries.filter(entry=>REGISTER_ARCHIVE_PATH_RE.test(entry?.path))});const staff=entries.find(entry=>entry?.path==='staff/state.protected.json')?.data,archives=entries.filter(entry=>STAFF_HISTORY_PATH_RE.test(entry?.path));if(staff)validateStaffHistoryRecords({state:staff,archives});else if(archives.length)throw Error();}catch{fail('RESCUE_LEDGER_INVALID','The original register or employee history could not be verified. Keep all original protected files for recovery review.',409);}return true;
}
/** Rescue preservation is a separate read-only operation. It does not claim
 * normal backup readiness and never clears an external-action hold. */
export async function capturePortableRescueSource(options={}){
 let {directory}=resolveStorageTarget(options,{name:'Original rescue source reader'});
 let {cipher,authorizeNow=()=>{}}=options;

 if(!directory||!cipher)throw TypeError('Rescue capture requires protected store records.');
 directory=path.resolve(directory);
 for(let attempt=0;attempt<3;attempt++){
  authorizeNow();const first=await scan(directory,cipher),entries=await decodeFiles(directory,first,cipher);authorizeNow();
  validateRescueLedgerEntries(entries);let counts,validation={canStageForRecovery:true,code:null};
  try{counts=validateEntries(entries);}catch(error){if(!(error instanceof BackupError)||error.code!=='BACKUP_INCOMPLETE')throw error;validation={canStageForRecovery:false,code:error.code};counts={files:entries.length,shipments:entries.filter(entry=>/^shipments\/[a-f0-9-]{36}\.protected\.json$/.test(entry.path)).length,bytes:entries.reduce((sum,entry)=>sum+Buffer.byteLength(JSON.stringify(entry.data)),0)};}
  const second=await scan(directory,cipher,new Map(first.map(file=>[file.path,file])));authorizeNow();
  if(JSON.stringify(first.map(file=>[file.path,file.hash]))!==JSON.stringify(second.map(file=>[file.path,file.hash])))continue;
  const byPath=new Map(entries.map(entry=>[entry.path,entry]));const manifest=first.map(file=>({path:file.path,protectedSha256:file.hash,protectedBytes:file.bytes.length,logicalSha256:hash(Buffer.from(JSON.stringify(byPath.get(file.path))))}));
  return {entries,counts,validation,manifest};
 }
 fail('RESCUE_SOURCE_CHANGED','Store records changed during rescue capture. No original records were changed. Wait a moment and try again.',409);
}
export async function materializePortableBusinessEntries({directory,cipher,entries,restrictPermissions=true,authorizeNow=()=>{}}={}){
  const counts=validateEntries(entries);directory=path.resolve(directory);await noLinks(directory,{missing:true});authorizeNow();await mkdir(directory,{recursive:true,mode:0o700});await noLinks(directory);if((await readdir(directory)).length)fail('CONTINUITY_TARGET_NOT_EMPTY','A continuity copy requires a new empty folder. Existing store records were not changed.');if(restrictPermissions)await restrictWindowsDirectory(directory);const checkpointEntry=entries.find(entry=>entry.path===CHECKPOINT_PATH),ordinary=entries.filter(entry=>entry.path!==CHECKPOINT_PATH).sort((a,b)=>(a.path==='staff/state.protected.json')-(b.path==='staff/state.protected.json')),encrypted=await encryptProtectedValues(cipher,ordinary.map(entry=>JSON.stringify(entry.data)),{maxBytes:MAX_FILE}),eventHashes=new Map();
  for(const [index,entry]of ordinary.entries()){authorizeNow();const target=path.join(directory,...entry.path.split('/'));await mkdir(path.dirname(target),{recursive:true,mode:0o700});const bytes=JSON.stringify({...entry.envelope,cipher:cipher.id,ciphertext:encrypted[index]});await atomicWrite(target,bytes,{exclusive:true,authorizeNow});if(REGISTER_RE.test(entry.path))eventHashes.set(entry.data.id,hash(Buffer.from(bytes)));}
  if(checkpointEntry){const events=entries.filter(entry=>REGISTER_RE.test(entry.path)),materialized=materializeRegisterCheckpoint({events,checkpoint:checkpointEntry.data,archives:entries.filter(entry=>REGISTER_ARCHIVE_PATH_RE.test(entry.path))}),rebound=rebindRegisterCheckpoint(materialized,eventHashes);authorizeNow();await writeRegisterCheckpoint({directory:path.join(directory,'register'),cipher,state:rebound.state,sequence:rebound.sequence,hash:rebound.headHash,entries:rebound.entries,createdAt:rebound.createdAt,...(rebound.version===3?{version:3,archives:rebound.archives,archivedSequence:rebound.archivedSequence,archivedHeadHash:rebound.archivedHeadHash,historyActions:rebound.historyActions}:{})});}
  const files=await scan(directory,cipher),decoded=await decodeFiles(directory,files,cipher);validateEntries(decoded);const canonical=value=>JSON.stringify([...value].map(entry=>entry.path===CHECKPOINT_PATH?{...entry,data:{...entry.data,entries:entry.data.entries.map(row=>({...row,protectedSha256:row.eventHash}))}}:entry).sort((a,b)=>a.path.localeCompare(b.path)));if(canonical(decoded)!==canonical(entries))fail('CONTINUITY_COPY_MISMATCH','The new continuity copy did not match the original business records.',500);authorizeNow();return {directory,counts,manifest:files.map(file=>({path:file.path,sha256:file.hash}))};
}
async function stage(directory,cipher,checked,{restrictPermissions,now,beforeCommit,authorizeNow=()=>{},ownerCredentials={}}) {
  authorizeNow();
  await noLinks(directory);const pending=pendingFilename(directory);
  if(await lstat(pending).then(()=>true,error=>{if(error.code==='ENOENT')return false;throw error;}))fail('RESTORE_PENDING','A recovery is already staged. Restart ShipSimple to finish it.',409);
  const id=randomUUID(),stageName=`.${path.basename(directory)}-restore-${id}`,stageDirectory=path.join(path.dirname(directory),stageName);
  authorizeNow();await mkdir(stageDirectory,{mode:0o700});await noLinks(stageDirectory);authorizeNow();if(restrictPermissions)await restrictWindowsDirectory(stageDirectory);
  const preservedHistory=[];const targetHistoryGraph=await selectCommittedRecordHistory({entries:[{path:'settings.protected.json',data:ownerCredentials}],authorizeNow,loadEntry:async name=>{authorizeNow();const target=path.join(directory,...name.split('/'));await noLinks(target);const raw=await readFile(target);if(raw.length>MAX_FILE*2)fail('RESTORE_OWNER_HISTORY_INVALID','Current owner-access history is too large or changed. The current store was kept.');let envelope,data;try{envelope=JSON.parse(raw);checkEnvelope(name,envelope);if(envelope.cipher!==cipher.id)throw Error();data=JSON.parse(await cipher.decrypt(envelope.ciphertext));}catch{fail('RESTORE_OWNER_HISTORY_INVALID','Current owner-access history could not be checked. Keep its complete original records.',409);}authorizeNow();const entry={path:name,envelope:{format:envelope.format},data};preservedHistory.push(entry);return entry;}});
  const sourceEntries=[...checked.payload.entries],sourceByPath=new Map(sourceEntries.map(entry=>[entry.path,entry]));for(const entry of preservedHistory){const existing=sourceByPath.get(entry.path);if(existing&&hash(Buffer.from(JSON.stringify(existing.data)))!==hash(Buffer.from(JSON.stringify(entry.data))))fail('RESTORE_OWNER_HISTORY_CONFLICT','Current owner history differs from a source record with the same ID. Existing data was kept.',409);if(!existing){sourceEntries.push(entry);sourceByPath.set(entry.path,entry);}}
  const sourceHistoryGraph=validateBusinessRecordHistoryEntries(checked.payload.entries);
  const stagedHistory=createRecordHistoryStore({directory:stageDirectory,cipher,restrictDirectory:restrictPermissions?restrictWindowsDirectory:async()=>{}}),newHistoryEntries=[];
  const checkpointEntry=sourceEntries.find(entry=>entry.path===CHECKPOINT_PATH),eventHashes=new Map(),prepared=[];
  for(const entry of sourceEntries.sort((a,b)=>(a.path==='staff/state.protected.json')-(b.path==='staff/state.protected.json'))) {
    if(entry.path===CHECKPOINT_PATH)continue;
    let data=structuredClone(entry.data);
    if(entry.path==='notifications/state.protected.json')data=prepareRestoredNotificationsSnapshot(data);
    if(entry.path==='settings.protected.json') {
      const shipping={...(data.shipping||{}),enabledCarriers:[]};delete shipping.verifiedAt;delete shipping.test;shipping.dhl4x6Validated=false;if('uspsUntracked4x6Validated' in shipping)shipping.uspsUntracked4x6Validated=false;data.shipping=shipping;
      data.restoreReviewRequired={at:now(),sourceBackupAt:checked.payload.createdAt,message:'Review restored shipments, carrier accounts and printer before buying postage. Previously prepared shipments must be checked against carrier accounts.'};
      const source=data;let credentialHistory=ownerSecurityRestoreHistory({source,target:ownerCredentials,backupSha256:checked.digest,sourceBackupAt:checked.payload.createdAt,restoreId:id,time:now(),sourceRecords:sourceHistoryGraph.families.find(row=>row.role==='owner-restores')?.records||source.ownerSecurityRestores?.records||[],targetRecords:targetHistoryGraph.families.find(row=>row.role==='owner-restores')?.records||ownerCredentials.ownerSecurityRestores?.records||[],prepare:true});const oldArchived=targetHistoryGraph.families.find(row=>row.role==='owner-restores')?.archived||[],archivedIds=new Set(oldArchived.map(row=>row.id));credentialHistory.records=credentialHistory.records.filter(row=>!archivedIds.has(row.id));if(ownerCredentials.ownerSecurityRestores?.history)credentialHistory.history=structuredClone(ownerCredentials.ownerSecurityRestores.history);if(credentialHistory.records.length>6||Buffer.byteLength(JSON.stringify(credentialHistory))>384*1024){const moved=credentialHistory.records.slice(0,-2),protectedRows=await stagedHistory.prepare({family:'owner-security-restores',manifest:credentialHistory.history,records:moved,validateRecord:validateOwnerSecurityRestoreRow,authorizeNow,now});credentialHistory.history=protectedRows.manifest;credentialHistory.records=credentialHistory.records.slice(-2);newHistoryEntries.push(...protectedRows.blocks.map(row=>({path:row.path,envelope:{format:RECORD_HISTORY_FORMAT},data:row.data})));}Object.assign(data,restoredOwnerCredentials(source,ownerCredentials,now()));data.ownerSecurityRestores=credentialHistory;
      if(data.rescueReviewRequired&&Buffer.byteLength(JSON.stringify(data))+16384>1024*1024)fail('RESCUE_REVIEW_CAPACITY','Store settings need more recovery space after retaining this PC’s owner credentials. The rescue file is kept separately.',413);
    }
    prepared.push({entry,data,serialized:JSON.stringify(data)});
  }
  prepared.push(...newHistoryEntries.map(entry=>({entry,data:entry.data,serialized:JSON.stringify(entry.data)})));const proposedEntries=prepared.map(row=>({...row.entry,data:row.data})),proposedByPath=new Map(proposedEntries.map(row=>[row.path,row]));const graph=await selectCommittedRecordHistory({entries:proposedEntries.filter(row=>!RECORD_HISTORY_PATH_RE.test(row.path)),authorizeNow,loadEntry:async name=>{const entry=proposedByPath.get(name);if(!entry)fail('RESTORE_OWNER_HISTORY_INVALID','A referenced earlier owner record is missing. The current store was kept.');return entry;}});for(let index=prepared.length-1;index>=0;index--)if(RECORD_HISTORY_PATH_RE.test(prepared[index].entry.path)&&!graph.paths.has(prepared[index].entry.path))prepared.splice(index,1);
  validateEntries([...prepared.map(record=>({...record.entry,data:record.data})),...(checkpointEntry?[checkpointEntry]:[])]);
  const encrypted=await encryptProtectedValues(cipher,prepared.map(record=>record.serialized),{maxBytes:MAX_FILE}),saved=[];
  for(const [i,record] of prepared.entries()){
    authorizeNow();const {entry}=record,filename=path.join(stageDirectory,...entry.path.split('/'));await mkdir(path.dirname(filename),{recursive:true,mode:0o700});
    const envelope={...entry.envelope,cipher:cipher.id,ciphertext:encrypted[i]};await atomicWrite(filename,JSON.stringify(envelope),{authorizeNow});const savedBytes=await readFile(filename),reread=JSON.parse(savedBytes.toString('utf8'));checkEnvelope(entry.path,reread);if(reread.cipher!==cipher.id||reread.ciphertext!==encrypted[i])fail('RESTORE_VERIFY_FAILED','The recovery copy could not be verified. Existing data has not been changed.',500);saved.push(reread.ciphertext);if(REGISTER_RE.test(entry.path))eventHashes.set(entry.data.id,hash(savedBytes));
  }
  const verified=await decryptProtectedValues(cipher,saved,{maxBytes:MAX_FILE});for(let i=0;i<prepared.length;i++)if(verified[i]!==prepared[i].serialized)fail('RESTORE_VERIFY_FAILED','The recovery copy could not be verified. Existing data has not been changed.',500);
  if(checkpointEntry){
    const entries=checked.payload.entries,events=entries.filter(entry=>REGISTER_RE.test(entry.path)),materialized=materializeRegisterCheckpoint({events,checkpoint:checkpointEntry.data,archives:entries.filter(entry=>REGISTER_ARCHIVE_PATH_RE.test(entry.path))}),rebound=rebindRegisterCheckpoint(materialized,eventHashes);
    authorizeNow();await writeRegisterCheckpoint({directory:path.join(stageDirectory,'register'),cipher,state:rebound.state,sequence:rebound.sequence,hash:rebound.headHash,entries:rebound.entries,createdAt:rebound.createdAt,...(rebound.version===3?{version:3,archives:rebound.archives,archivedSequence:rebound.archivedSequence,archivedHeadHash:rebound.archivedHeadHash,historyActions:rebound.historyActions}:{})});
    const saved=await readRegisterCheckpoint({directory:path.join(stageDirectory,'register'),cipher});validateRegisterHistoryRecords({events:events.map(entry=>({...entry,protectedSha256:eventHashes.get(entry.data.id)})),checkpoint:saved,archives:entries.filter(entry=>REGISTER_ARCHIVE_PATH_RE.test(entry.path))});
  }
  const files=await scan(stageDirectory,cipher),manifest=files.map(file=>({path:file.path,sha256:file.hash}));
  const createdAt=now(),previousName=`${path.basename(directory)} Previous ${new Date(createdAt).toISOString().replace(/[:.]/g,'-')}-${id}`;
  const pendingData={version:1,id,stageName,baseName:path.basename(directory),previousName,createdAt,manifest};
  const pendingEnvelope=JSON.stringify({format:'shipsimple-pending-restore-v1',cipher:cipher.id,ciphertext:await cipher.encrypt(JSON.stringify(pendingData))});
  authorizeNow();await beforeCommit?.();await atomicWrite(pending,pendingEnvelope,{exclusive:true,authorizeNow});authorizeNow();
  return {stagedAt:pendingData.createdAt,counts:checked.counts,message:'Recovery is staged. Restart this Windows PC, then open ShipSimple. The previous local data folder will be preserved.'};
}

export async function applyPendingRestore(options={}) {
  const {directory}=resolveStorageTarget(options,{name:'Staged recovery activation'});let {cipher}=options;const {restrictPermissions=true,now=()=>Date.now(),renameImpl=rename}=options;
  const admittedRename=async(source,target,implementation=renameImpl)=>{assertTestStoragePath(source);assertTestStoragePath(target);return implementation(source,target);};
  const pending=pendingFilename(directory);let raw;
  try{assertTestStoragePath(pending);await noLinks(pending);assertTestStoragePath(pending);raw=await readFile(pending,'utf8');assertTestStoragePath(pending);}catch(error){if(error.code==='ENOENT')return null;throw error;}
  cipher??=createWindowsCipher({maxBytes:MAX_FILE});let data;
  try{const envelope=JSON.parse(raw);if(envelope.format!=='shipsimple-pending-restore-v1'||envelope.cipher!==cipher.id)throw Error();data=JSON.parse(await cipher.decrypt(envelope.ciphertext));}catch{fail('RESTORE_PENDING_INVALID','The staged recovery could not be opened with this Windows account. Existing data has been preserved.',500);}
  if(!object(data)||data.version!==1||!UUID_RE.test(data.id||'')||!Number.isSafeInteger(data.createdAt)||data.baseName!==path.basename(directory)||data.stageName!==`.${path.basename(directory)}-restore-${data.id}`||data.previousName!==`${path.basename(directory)} Previous ${new Date(data.createdAt).toISOString().replace(/[:.]/g,'-')}-${data.id}`||!Array.isArray(data.manifest))fail('RESTORE_PENDING_INVALID','The staged recovery paths are invalid. Existing data has been preserved.',500);
  const stageDirectory=path.join(path.dirname(directory),data.stageName),previousDirectory=path.join(path.dirname(directory),data.previousName);
  const exists=async filename=>{try{assertTestStoragePath(filename);await noLinks(filename);assertTestStoragePath(filename);return true;}catch(error){if(error.code==='ENOENT')return false;throw error;}};
  const hasBase=await exists(directory),hasStage=await exists(stageDirectory),hasPrevious=await exists(previousDirectory);
  if(!hasBase&&!hasStage&&hasPrevious){await admittedRename(previousDirectory,directory);fail('RESTORE_APPLY_FAILED','The staged recovery was missing. Original records have been put back; ask the setup person to review the pending recovery.',500);}
  if(hasStage&&hasBase&&hasPrevious||!hasStage&&(!hasBase||!hasPrevious)||hasStage&&!hasBase&&!hasPrevious)fail('RESTORE_PENDING_INVALID','The recovery folders need a setup-person review. Existing copies have been preserved.',500);
  const sourceDirectory=hasStage?stageDirectory:directory;assertTestStoragePath(sourceDirectory);let files;try{files=await scan(sourceDirectory,cipher);}catch{fail('RESTORE_PENDING_INVALID','The staged recovery changed or its history is incomplete. Existing data has been preserved.',500);}assertTestStoragePath(sourceDirectory);const actual=files.map(file=>({path:file.path,sha256:file.hash}));if(JSON.stringify(actual)!==JSON.stringify(data.manifest))fail('RESTORE_PENDING_INVALID','The staged recovery changed after verification. Existing data has been preserved.',500);
  const entries=await decodeFiles(sourceDirectory,files,cipher);assertTestStoragePath(sourceDirectory);validateEntries(entries);
  if(hasStage){
    if(hasBase)await admittedRename(directory,previousDirectory);
    try{await admittedRename(stageDirectory,directory);}catch(error){try{await admittedRename(previousDirectory,directory);}catch{fail('RESTORE_ROLLBACK_REQUIRED',`Recovery could not finish. The original records are preserved in ${data.previousName}. Ask the setup person to restore that folder before opening ShipSimple.`,500);}throw new BackupError('RESTORE_APPLY_FAILED','Recovery could not finish. The original records have been put back. Restart only after checking available disk space.',500);}
  }
  if(restrictPermissions){assertTestStoragePath(directory);await restrictWindowsDirectory(directory);}
  await admittedRename(pending,path.join(path.dirname(directory),`.${path.basename(directory)}-restore-applied-${data.id}.json`),rename);
  return {applied:true,previousDirectory,message:'Recovery finished. Previous records were preserved; carrier purchases remain disabled until manager review.'};
}
