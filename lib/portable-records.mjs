import {
  CONTENTS_REVIEWS_PATH,
  CONTENTS_REVIEWS_FORMAT,
  validateContentsReviewsSnapshot,
} from './contents-reviews.mjs';
import {
  CARRIER_CAPABILITIES_PATH,
  CARRIER_CAPABILITIES_FORMAT,
  validateCarrierCapabilitiesSnapshot,
} from './carrier-capabilities.mjs';
import {
  RETAIL_TAG_BATCH_FORMAT,
  RETAIL_TAG_BATCH_PATH,
  MAX_RETAIL_TAG_BATCH_BYTES,
  validateRetailTagBatchSnapshot,
} from './retail-tag-batches-store.mjs';
import { STOCKTAKE_FORMAT, validateStocktakeState } from './stocktake-format.mjs';
import { STOCKTAKE_PATH } from './stocktake-store.mjs';
import { CAPACITY_OBSERVATIONS_PATH, CAPACITY_OBSERVATIONS_FORMAT } from './capacity-observations.mjs';
import { RECORD_HISTORY_FORMAT, RECORD_HISTORY_PATH_RE } from './record-history-format.mjs';
import {
  WORK_DRAFTS_FORMAT,
  WORK_DRAFTS_PATH,
  MAX_WORK_DRAFTS_BYTES,
  validateWorkDraftsSnapshot,
} from './work-drafts-format.mjs';
import {
  RECOVERY_EVIDENCE_PATH,
  RECOVERY_EVIDENCE_FORMAT,
  validateRecoveryEvidenceState,
} from './recovery-evidence.mjs';
import {
  COMMISSIONING_PATH,
  COMMISSIONING_FORMAT,
  COMMISSIONING_LIMITS,
  validateCommissioningSnapshot,
} from './commissioning.mjs';
import { validateOperationsSnapshot, OPERATIONS_FORMAT } from './operations.mjs';
import { CLAIMS_PATH, CLAIMS_FORMAT, validateClaimsSnapshot } from './claims.mjs';
import { REGISTER_FORMAT } from './register-store.mjs';
import {
  REGISTER_CHECKPOINT_FORMAT,
  REGISTER_CHECKPOINT_V2_FORMAT,
  REGISTER_CHECKPOINT_V3_FORMAT,
} from './register-history.mjs';
import { STAFF_HISTORY_FORMAT, STAFF_HISTORY_PATH_RE } from './staff-history.mjs';
import { REGISTER_ARCHIVE_FORMAT, REGISTER_ARCHIVE_PATH_RE } from './register-archive.mjs';
import { MAIL_SERVICES_PATH, MAIL_SERVICES_FORMAT, validateMailServicesSnapshot } from './mail-services.mjs';
import { STAFF_FORMAT, MAX_STAFF_BYTES, validateStaffSnapshot } from './staff-store.mjs';
import {
  CUSTOMER_ACCOUNTS_FORMAT,
  MAX_CUSTOMER_ACCOUNTS_BYTES,
  validateCustomerAccountsSnapshot,
} from './customer-accounts-store.mjs';
import { IMPORTED_LABELS_FORMAT, IMPORTED_LABEL_PATH_RE } from './imported-labels-store.mjs';
import {
  MAIL_SERVICES_EXTRAS_FORMAT,
  MAX_MAIL_SERVICES_EXTRAS_BYTES,
  validateMailServicesExtrasSnapshot,
} from './mail-services-extras-store.mjs';
import {
  INVENTORY_PURCHASING_FORMAT,
  MAX_INVENTORY_PURCHASING_BYTES,
  validateInventoryPurchasingSnapshot,
} from './inventory-purchasing-store.mjs';
import {
  LABEL_DESIGNER_FORMAT,
  LABEL_DESIGNER_PATH,
  MAX_LABEL_DESIGNER_BYTES,
  validateLabelDesignerSnapshot,
  validateLabelDesignerLinks,
} from './label-designer-store.mjs';
import {
  CARRIER_CLOSEOUT_FORMAT,
  MAX_CARRIER_CLOSEOUT_BYTES,
  validateCarrierCloseoutSnapshot,
} from './carrier-closeout-store.mjs';
import {
  NOTIFICATIONS_FORMAT,
  MAX_NOTIFICATIONS_BYTES,
  validateNotificationsSnapshot,
} from './notifications-store.mjs';
import {
  MAILBOX_FORMS_FORMAT,
  MAILBOX_FORMS_SOURCE_FORMAT,
  MAILBOX_FORMS_SOURCE_PATH,
  MAILBOX_FORM_PATH_RE,
} from './mailbox-forms-store.mjs';
import { RETURN_CHARGES_FORMAT } from './return-charges-store.mjs';
import { MAX_RETURN_CHARGES_BYTES, validateReturnChargesSnapshot } from './return-charges.mjs';
import {
  PACKAGE_SHELF_LABELS_FORMAT,
  PACKAGE_SHELF_LABELS_PATH,
  MAX_PACKAGE_SHELF_LABELS_BYTES,
  validatePackageShelfLabelsSnapshot,
} from './package-shelf-labels-store.mjs';
import { validateCarrierBillingSnapshot } from './carrier-billing.mjs';
import { CARRIER_BILLING_FORMAT, MAX_CARRIER_BILLING_BYTES } from './carrier-billing-store.mjs';

export const UUID = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const RECORD_RE = new RegExp(`^(shipments|reports)/(${UUID})\\.protected\\.json$`);
export const REGISTER_RE = new RegExp(`^register/events/(${UUID})\\.protected\\.json$`);
export const CHECKPOINT_PATH = 'register/checkpoint.protected.json';

// Each single-file family has one allowlist entry, envelope and snapshot check.
// The id matches capacity reporting. Cross-record checks stay in backups.mjs
// because they require a complete, authenticated set of records.
export const BUSINESS_SNAPSHOTS = Object.freeze(
  [
    {
      id: 'claims',
      path: CLAIMS_PATH,
      format: CLAIMS_FORMAT,
      validate: validateClaimsSnapshot,
      invalid: 'The saved carrier claims are invalid. Keep the original records.',
    },
    {
      id: 'stocktakes',
      path: STOCKTAKE_PATH,
      format: STOCKTAKE_FORMAT,
      validate: validateStocktakeState,
      invalid: 'The saved physical stock counts are invalid. Keep the original records.',
    },
    {
      id: 'contents-reviews',
      path: CONTENTS_REVIEWS_PATH,
      format: CONTENTS_REVIEWS_FORMAT,
      validate: validateContentsReviewsSnapshot,
      invalid: 'Saved contents-review notes are invalid. Keep the original history.',
    },
    {
      id: 'carrier-programs',
      path: CARRIER_CAPABILITIES_PATH,
      format: CARRIER_CAPABILITIES_FORMAT,
      validate: validateCarrierCapabilitiesSnapshot,
      invalid: 'Saved carrier-program approvals are invalid. Keep the original history.',
    },
    {
      id: 'commissioning',
      path: COMMISSIONING_PATH,
      format: COMMISSIONING_FORMAT,
      maxBytes: COMMISSIONING_LIMITS.bytes,
      validate: validateCommissioningSnapshot,
      invalid: 'The saved store-trial evidence is invalid. Keep the original history.',
    },
    {
      id: 'drafts',
      path: WORK_DRAFTS_PATH,
      format: WORK_DRAFTS_FORMAT,
      maxBytes: MAX_WORK_DRAFTS_BYTES,
      validate: validateWorkDraftsSnapshot,
      invalid: 'Saved private drafts are invalid. Keep the original records and choose another backup.',
      status: 409,
    },
    {
      id: 'recovery',
      path: RECOVERY_EVIDENCE_PATH,
      format: RECOVERY_EVIDENCE_FORMAT,
      validate: validateRecoveryEvidenceState,
      invalid:
        'The backup recovery-test evidence is invalid. Keep the original file and choose another copy.',
    },
    {
      id: 'operations',
      path: 'operations/state.protected.json',
      format: OPERATIONS_FORMAT,
      validate: validateOperationsSnapshot,
      invalid: 'The backup counter operations are invalid.',
    },
    {
      id: 'returns',
      path: 'return-charges/state.protected.json',
      format: RETURN_CHARGES_FORMAT,
      maxBytes: MAX_RETURN_CHARGES_BYTES,
      validate: validateReturnChargesSnapshot,
      invalid: 'The saved return fees are invalid. Keep the original records and choose another backup.',
    },
    {
      id: 'mail',
      path: MAIL_SERVICES_PATH,
      format: MAIL_SERVICES_FORMAT,
      validate: validateMailServicesSnapshot,
      invalid: 'The backup incoming-package and mailbox records are invalid.',
    },
    {
      id: 'staff',
      path: 'staff/state.protected.json',
      format: STAFF_FORMAT,
      maxBytes: MAX_STAFF_BYTES,
      validate: validateStaffSnapshot,
      invalid: 'The backup staff and time records are invalid.',
    },
    {
      id: 'accounts',
      path: 'customer-accounts/state.protected.json',
      format: CUSTOMER_ACCOUNTS_FORMAT,
      maxBytes: MAX_CUSTOMER_ACCOUNTS_BYTES,
      validate: validateCustomerAccountsSnapshot,
      invalid: 'The backup customer accounts and invoices are invalid.',
    },
    {
      id: 'retail-tags',
      path: RETAIL_TAG_BATCH_PATH,
      format: RETAIL_TAG_BATCH_FORMAT,
      maxBytes: MAX_RETAIL_TAG_BATCH_BYTES,
      validate: validateRetailTagBatchSnapshot,
      invalid: 'The saved retail tag batches are invalid.',
    },
    {
      id: 'purchasing',
      path: 'inventory-purchasing/state.protected.json',
      format: INVENTORY_PURCHASING_FORMAT,
      maxBytes: MAX_INVENTORY_PURCHASING_BYTES,
      validate: validateInventoryPurchasingSnapshot,
      invalid: 'The backup stock orders and deliveries are invalid.',
    },
    {
      id: 'designer',
      path: LABEL_DESIGNER_PATH,
      format: LABEL_DESIGNER_FORMAT,
      maxBytes: MAX_LABEL_DESIGNER_BYTES,
      validate: validateDesigns,
      invalid: 'The backup store-label templates or print records are invalid.',
    },
    {
      id: 'shelf-labels',
      path: PACKAGE_SHELF_LABELS_PATH,
      format: PACKAGE_SHELF_LABELS_FORMAT,
      maxBytes: MAX_PACKAGE_SHELF_LABELS_BYTES,
      validate: validatePackageShelfLabelsSnapshot,
      invalid: 'The backup shelf-label lookup codes or print records are invalid.',
    },
    {
      id: 'closeout',
      path: 'carrier-closeout/state.protected.json',
      format: CARRIER_CLOSEOUT_FORMAT,
      maxBytes: MAX_CARRIER_CLOSEOUT_BYTES,
      validate: validateCarrierCloseoutSnapshot,
      invalid: 'The backup carrier paperwork is invalid.',
    },
    {
      id: 'billing',
      path: 'carrier-billing/state.protected.json',
      format: CARRIER_BILLING_FORMAT,
      maxBytes: MAX_CARRIER_BILLING_BYTES,
      validate: validateCarrierBillingSnapshot,
      invalid: 'The backup carrier-bill reconciliation records are invalid.',
    },
    {
      id: 'notifications',
      path: 'notifications/state.protected.json',
      format: NOTIFICATIONS_FORMAT,
      maxBytes: MAX_NOTIFICATIONS_BYTES,
      validate: validateNotificationsSnapshot,
      invalid: 'The backup customer email records are invalid.',
    },
    {
      id: 'mail-extras',
      path: 'mail-services-extras/state.protected.json',
      format: MAIL_SERVICES_EXTRAS_FORMAT,
      maxBytes: MAX_MAIL_SERVICES_EXTRAS_BYTES,
      validate: validateMailServicesExtrasSnapshot,
      invalid: 'The backup forwarding and renewal notes are invalid.',
    },
  ].map(Object.freeze)
);

function validateDesigns(data) {
  validateLabelDesignerSnapshot(data);
  validateLabelDesignerLinks({ labelDesigner: data });
}

const snapshots = new Map(BUSINESS_SNAPSHOTS.map((rule) => [rule.path, rule]));
if (snapshots.size !== BUSINESS_SNAPSHOTS.length) throw new Error('Duplicate portable record path');

export function businessSnapshot(path) {
  return snapshots.get(path);
}

// Compound records and journals have their own identity and link checks.
// An unknown path must never inherit another family's envelope format.
const fixedEnvelopes = new Map([
  ['settings.protected.json', { format: 'shipsimple-secure-store-v1' }],
  ['shipments/index.protected.json', { format: 'shipsimple-shipment-store-v1', kind: 'index' }],
  [CAPACITY_OBSERVATIONS_PATH, { format: CAPACITY_OBSERVATIONS_FORMAT }],
  [MAILBOX_FORMS_SOURCE_PATH, { format: MAILBOX_FORMS_SOURCE_FORMAT }],
  [
    CHECKPOINT_PATH,
    { formats: [REGISTER_CHECKPOINT_FORMAT, REGISTER_CHECKPOINT_V2_FORMAT, REGISTER_CHECKPOINT_V3_FORMAT] },
  ],
]);
const journals = [
  [RECORD_HISTORY_PATH_RE, RECORD_HISTORY_FORMAT],
  [STAFF_HISTORY_PATH_RE, STAFF_HISTORY_FORMAT],
  [REGISTER_ARCHIVE_PATH_RE, REGISTER_ARCHIVE_FORMAT],
  [REGISTER_RE, REGISTER_FORMAT],
  [MAILBOX_FORM_PATH_RE, MAILBOX_FORMS_FORMAT],
  [IMPORTED_LABEL_PATH_RE, IMPORTED_LABELS_FORMAT],
];

export function portableEnvelope(path) {
  if (typeof path !== 'string') return;
  const snapshot = businessSnapshot(path);
  if (snapshot) return { format: snapshot.format };
  const fixed = fixedEnvelopes.get(path);
  // Never expose the shared format list to a caller that might mutate it.
  if (fixed) return fixed.formats ? { formats: [...fixed.formats] } : { ...fixed };
  if (RECORD_RE.test(path))
    return path.startsWith('reports/')
      ? { format: 'shipsimple-report-store-v1' }
      : { format: 'shipsimple-shipment-store-v1', kind: 'record' };
  for (const [pattern, format] of journals) if (pattern.test(path)) return { format };
}
