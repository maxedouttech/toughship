import { RegisterError } from './register-error.mjs';
import {
  addReportRefund,
  addReportSale,
  emptyReportTotals,
  finishReportTotals,
  needsShippingFulfillment,
  reportDate,
  reportDateFormatter,
  reportLowStock,
  reportRecordFilter,
  reportSaleSummary,
  stationMatches,
  validateReportDateOrder,
} from './register-report.mjs';
import {
  activeSquareAttempt,
  activeSquareRefund,
  cardRefundFields,
  publicSquarePayment,
  squareId,
  squareUuid,
  stripeChargeId,
  validateSquareAttempt,
  validateCardRefund,
} from './square-register-state.mjs';
import {
  activeCardAttempt,
  activeCardRefund,
  activeStripeAttempt,
  activeStripeRefund,
  cardCartFields,
  cardStockReservations,
  publicStripePayment,
  stripeIntentId,
  stripeLocationId,
  stripeReaderId,
  stripeReviewReason,
  validateStripeAttempt,
} from './register-card-state.mjs';
import { originalReferenceAmbiguous, originalReferenceCandidates } from './original-reference-selection.mjs';
import { previewIdentifierImport } from './identifier-import.mjs';
import {
  validateCatalogIdentifiers,
  identifierLookup,
  identifierOwnerSummary,
  identifierItemFingerprint,
  deriveIdentifierState,
  approveIdentifierChanges,
  retainPrimaryIdentifierClaims,
} from './catalog-identifiers.mjs';
import { capabilityProof, stableStaffIdentity } from '../dist/staff-policy-core.mjs';
import {
  ACTION_APPROVAL_LIMIT,
  ACTION_APPROVAL_TTL,
  approvalDigest,
  approvalOperator,
  validateActionApprovals,
  actionApprovalMetrics,
} from './action-approvals.mjs';
import {
  catalogItemById,
  catalogStockTarget,
  catalogRetirementFingerprint,
  catalogArchiveReservations,
  catalogLifecycleCounts,
} from './catalog-lifecycle.mjs';
import { validateCatalogImportReceipt, validateCatalogImportSummary } from './catalog-import-receipts.mjs';
import {
  validateStocktakeReceipt,
  stocktakePostContent,
  stocktakeKeys,
  stocktakeQuantity,
} from './stocktake-format.mjs';
import { randomUUID, createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import {
  PRIMARY_STATION_ID,
  stationFromSession,
  currentStation,
  runWithStation,
  assertStationCurrent,
} from './station-context.mjs';
import { DEFAULT_RECEIPT_MESSAGE } from '../dist/message-defaults.mjs';
import { isCardPresentReceipt, normalizeCardPresentReceipt } from '../dist/card-receipt.mjs';
import { getShipmentPackages } from './packages.mjs';
import { normalizePackagingDetails, packagingCarrierCompatible } from '../dist/packaging-core.mjs';
import { calculateUnitDiscount } from '../dist/register-discount-core.mjs';
import { MAX_CATALOG_ITEMS, CATALOG_CAPACITY_MESSAGE, catalogCapacityMetrics } from './catalog-capacity.mjs';
import { snapshotNewCatalogCosts, validateCostEvidenceSource } from './cost-evidence-core.mjs';
export { MAX_CATALOG_ITEMS, catalogCapacityMetrics } from './catalog-capacity.mjs';

export const REGISTER_CATEGORIES = Object.freeze(['products', 'packing', 'postage', 'services']);

export const REGISTER_VERSION = 1;
export const REGISTER_MAPS = Object.freeze([
  'carts',
  'sales',
  'refunds',
  'fulfillments',
  'settlements',
  'stockAdjustments',
  'tillShifts',
  'tillClosures',
  'cashMovements',
  'invoiceStockReservations',
  'invoiceStockReleases',
  'inventoryReceipts',
  'catalogRetirements',
  'retiredCatalogItems',
  'catalogImportReceipts',
  'stocktakeReceipts',
  'catalogIdentifierEvents',
  'actionApprovalGrants',
  'actionApprovalUses',
  'recordedCatalogCosts',
]);
export const REGISTER_IMMUTABLE_MAPS = Object.freeze([
  'sales',
  'refunds',
  'settlements',
  'stockAdjustments',
  'tillShifts',
  'tillClosures',
  'cashMovements',
  'invoiceStockReservations',
  'invoiceStockReleases',
  'inventoryReceipts',
  'catalogRetirements',
  'catalogImportReceipts',
  'stocktakeReceipts',
  'catalogIdentifierEvents',
  'actionApprovalGrants',
  'actionApprovalUses',
  'recordedCatalogCosts',
]);
export const REGISTER_SOURCE_TYPES = Object.freeze(['mail-services', 'customer-accounts']);

export const MAX_REGISTER_EVENT_BYTES = 2 * 1024 * 1024;
export const MAX_CART_SHIPMENTS = 20;

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const copy = v => structuredClone(v),
  object = v => !!v && typeof v === 'object' && !Array.isArray(v);

const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');

export { RegisterError };

const fail = (code, message, status) => {
  throw new RegisterError(code, message, status);
};

const text = (v, label, max = 100, required = false) => {
  if (v === undefined || v === null) v = '';
  if (
    typeof v !== 'string' ||
    v.length > max ||
    /[\u0000-\u001f\u007f-\u009f<>]/.test(v) ||
    (required && !v.trim())
  )
    fail('REGISTER_INVALID', `Enter ${label} using plain text.`);
  return v.trim().normalize('NFC');
};

const uuid = (v, label = 'request ID') => {
  if (typeof v !== 'string' || !UUID.test(v)) fail('REGISTER_INVALID', `Use a valid ${label}.`);
  return v.toLowerCase();
};

const money = (v, label, max = 100000000) => {
  if (!Number.isSafeInteger(v) || v < 0 || v > max)
    fail('REGISTER_INVALID_AMOUNT', `Enter a valid ${label}.`);
  return v;
};

const quantity = (v, zero = false) => {
  if (!Number.isSafeInteger(v) || v < (zero ? 0 : 1) || v > 1000000)
    fail('REGISTER_INVALID_QUANTITY', 'Use a whole item quantity from 1 to 1,000,000.');
  return v;
};

const add = (a, b) => money(a + b, 'total', 1000000000);

const mul = (a, b) => money(a * b, 'line total', 1000000000);

const revision = (actual, expected) => {
  if (!Number.isSafeInteger(expected) || expected !== actual)
    fail('REGISTER_CHANGED', 'This screen changed. Review its latest details before continuing.', 409);
};

const attempt = (payload, scope) => {
  const requestId = uuid(payload.requestId);
  return { requestId, requestFingerprint: hash({ scope, ...payload, requestId }) };
};

const registerOperation = new AsyncLocalStorage();
const stationFields = () => {
  const station = currentStation();
  return { stationId: station.stationId, stationName: station.stationName };
};
const sameStation = record => {
  const station = currentStation();
  return (
    record.stationId === station.stationId ||
    (record.stationId === undefined && station.stationId === PRIMARY_STATION_ID && !station.sharedStore)
  );
};
function otherCart(cart) {
  const error = new RegisterError(
    'REGISTER_CART_OTHER_STATION',
    cart.stationId
      ? 'This sale is being continued at another register. Open Unfinished sales to continue it here.'
      : 'This unfinished sale is from before register setup. Choose Continue at this register before changing it.',
    409
  );
  Object.assign(error, {
    cartId: cart.id,
    stationId: cart.stationId || null,
    stationName: cart.stationName || 'Before register setup',
    expectedRevision: cart.revision,
  });
  throw error;
}
function visibleCart(cart) {
  const station = currentStation();
  if (cart.status === 'paid' && !registerOperation.getStore()?.write) return true;
  if (sameStation(cart)) return true;
  if (
    cart.stationId === undefined &&
    station.stationId === PRIMARY_STATION_ID &&
    !registerOperation.getStore()?.write
  )
    return true;
  otherCart(cart);
}
function stationSelection(value = 'all') {
  if (value === 'current') return currentStation().stationId;
  if (value === 'all' || value === 'unassigned') return value;
  return uuid(value, 'report register ID');
}
function registerStations(state) {
  const stations = new Map();
  for (const name of ['carts', 'sales', 'refunds', 'tillShifts', 'cashMovements', 'settlements'])
    for (const record of Object.values(state[name] || {}))
      stations.set(record.stationId || 'unassigned', {
        id: record.stationId || 'unassigned',
        name: record.stationName || 'Before register setup',
      });
  const station = currentStation();
  stations.set(station.stationId, { id: station.stationId, name: station.stationName });
  return [...stations.values()];
}
const sameAttempt = (saved, own) => {
  if (saved.requestFingerprint !== own.requestFingerprint)
    fail(
      'REGISTER_REQUEST_CONFLICT',
      'This action was already saved with different details. Open the saved receipt before trying again.',
      409
    );
};

function catalogAuthorizationNow(session) {
  if (session === undefined) return;
  if (typeof session.catalogAuthorizationCheckNow !== 'function')
    fail(
      'REGISTER_INVENTORY_ACCESS_REQUIRED',
      'The current owner check is unavailable. Unlock Store setup again before saving inventory.',
      401
    );
  const result = session.catalogAuthorizationCheckNow();
  if (result && typeof result.then === 'function') {
    result.catch?.(() => {});
    fail(
      'REGISTER_INVENTORY_ACCESS_REQUIRED',
      'The final owner check must finish before saving inventory. Unlock Store setup again.',
      401
    );
  }
}
function checkRetirementLinksNow(payload, session) {
  if (typeof session?.catalogRetirementCheckNow !== 'function') {
    fail(
      'REGISTER_RETIRE_REFERENCE_CHECK_REQUIRED',
      'Open Items & stock again to check open orders and stock links before retiring this item.',
      409
    );
  }
  const checked = session.catalogRetirementCheckNow(uuid(payload.itemId, 'item ID'));
  if (checked && typeof checked.then === 'function') {
    checked.catch?.(() => {});
    fail(
      'REGISTER_RETIRE_REFERENCE_CHECK_REQUIRED',
      'The final retirement check must finish before saving.',
      409
    );
  }
  if (checked !== true) {
    fail(
      'REGISTER_RETIRE_REFERENCE_CHECK_REQUIRED',
      'An open order, invoice or packing link must be resolved before retirement.',
      409
    );
  }
}
function normalizeRetailCategories(values = []) {
  if (!Array.isArray(values) || values.length > 40)
    fail('REGISTER_INVALID_RETAIL_CATEGORY', 'Use up to 40 store categories.');
  const ids = new Set(),
    names = new Set();
  return values.map(raw => {
    if (!object(raw) || Object.keys(raw).some(key => !['id', 'name'].includes(key)))
      fail('REGISTER_INVALID_RETAIL_CATEGORY', 'Enter a category name.');
    const id = uuid(raw.id, 'store category ID'),
      name = text(raw.name, 'a category name', 40, true),
      key = name.toLocaleLowerCase('en-US');
    if (ids.has(id) || names.has(key))
      fail(
        'REGISTER_INVALID_RETAIL_CATEGORY',
        'Each store category needs its own name. Choose the saved category instead.'
      );
    ids.add(id);
    names.add(key);
    return { id, name };
  });
}
const catalogHash = (catalog, retired) =>
  hash({
    revision: catalog.revision,
    items: catalog.items,
    ...(catalog.retailCategories ? { retailCategories: catalog.retailCategories } : {}),
    ...(retired && Object.keys(retired).length ? { retirementFingerprint: hash(retired) } : {}),
  });
export const stockItemFingerprint = item =>
  hash({
    id: item?.id,
    name: item?.name,
    barcode: item?.barcode,
    category: item?.category,
    trackStock: item?.trackStock,
    active: item?.active,
    stockQuantity: item?.stockQuantity,
    ...(item?.retired ? { retired: true, retirementId: item.retirementId } : {}),
  });
export function stocktakeItemProof(state, itemId) {
  const item = state.catalog.items.find(
    item =>
      item.id === itemId && item.trackStock && item.active && ['products', 'packing'].includes(item.category)
  );
  if (!item) return null;
  // Movement identity catches a sale/refund returning to the same quantity.
  const movements = Object.values(state.stockAdjustments)
    .filter(move => move.itemId === itemId)
    .map(move => move.id)
    .sort();
  return {
    id: item.id,
    name: item.name,
    barcode: item.barcode,
    stockQuantity: item.stockQuantity,
    stockFingerprint: hash({ item: stockItemFingerprint(item), movements }),
  };
}
export function previewStockAdjustment(item, { mode, quantity: inputQuantity, reason } = {}) {
  if (
    !item ||
    !(item.trackStock === true || (item.retired === true && item.stockQuantity > 0)) ||
    !['products', 'packing'].includes(item.category)
  )
    fail('REGISTER_STOCK_ITEM_UNAVAILABLE', 'Choose an item with stock counting turned on.', 409);
  if (!['count', 'add', 'remove'].includes(mode))
    fail('REGISTER_STOCK_MODE_INVALID', 'Choose Count what is here, Add stock or Remove stock.');
  const amount = quantity(inputQuantity, mode === 'count'),
    beforeQuantity = quantity(item.stockQuantity, true),
    afterQuantity = mode === 'count' ? amount : beforeQuantity + (mode === 'add' ? amount : -amount);
  if (!Number.isSafeInteger(afterQuantity) || afterQuantity < 0 || afterQuantity > 1000000)
    fail(
      'REGISTER_STOCK_QUANTITY_INVALID',
      'The new stock count must be from 0 to 1,000,000. Check the amount.'
    );
  return {
    item: { id: item.id, name: item.name, barcode: item.barcode || '' },
    beforeQuantity,
    afterQuantity,
    quantityChange: afterQuantity - beforeQuantity,
    mode,
    quantity: amount,
    reason: text(reason, 'a reason for this stock change', 300, true),
    itemFingerprint: stockItemFingerprint(item),
  };
}
function normalizeCatalogItems(
  values,
  previous,
  retailCategories = [],
  reservations = { itemIds: [], barcodes: {} }
) {
  if (!Array.isArray(values)) fail('REGISTER_INVALID_CATALOG', 'Choose a list of saved catalog items.');
  if (values.length > MAX_CATALOG_ITEMS) fail('REGISTER_CATALOG_FULL', CATALOG_CAPACITY_MESSAGE, 409);
  const ids = new Set(),
    barcodes = new Set();
  const items = values.map(raw => {
    if (!object(raw)) fail('REGISTER_INVALID_CATALOG', 'Enter a valid catalog item.');
    const id = raw.id ? uuid(raw.id, 'item ID') : randomUUID(),
      name = text(raw.name, 'item name', 100, true),
      category = raw.category;
    if (reservations.itemIds.includes(id) && !previous.some(item => item.id === id))
      fail(
        'REGISTER_ITEM_RETIRED',
        'This is a retired item. Open Retired items and restore the original before editing it.',
        409
      );
    if (!['products', 'packing', 'services'].includes(category) || ids.has(id))
      fail('REGISTER_INVALID_CATALOG', 'Use unique products, packing or service items.');
    ids.add(id);
    const barcode = text(raw.barcode, 'barcode', 80);
    if (barcode && reservations.barcodes[barcode] && reservations.barcodes[barcode] !== id)
      fail(
        'REGISTER_RETIRED_BARCODE_RESERVED',
        'This barcode belongs to a retired item. Restore the original item, or use a different barcode.',
        409
      );
    if (barcode && (barcodes.has(barcode) || !/^[A-Za-z0-9 _.-]+$/.test(barcode)))
      fail('REGISTER_INVALID_CATALOG', 'Use a unique plain-text barcode.');
    if (barcode) barcodes.add(barcode);
    const item = {
      id,
      name,
      category,
      unitPriceCents: money(raw.unitPriceCents, 'item price'),
      barcode,
      trackStock: raw.trackStock === true,
      stockQuantity: quantity(raw.stockQuantity ?? 0, true),
      reorderPoint: quantity(raw.reorderPoint ?? 0, true),
      active: raw.active !== false,
    };
    if (raw.unitCostCents !== undefined) item.unitCostCents = money(raw.unitCostCents, 'item cost');
    if (raw.retailCategoryId !== undefined) {
      item.retailCategoryId = uuid(raw.retailCategoryId, 'store category ID');
      if (!retailCategories.some(category => category.id === item.retailCategoryId))
        fail('REGISTER_INVALID_RETAIL_CATEGORY', 'Choose a saved store category.');
    }
    return item;
  });
  for (const old of previous)
    if (!items.some(item => item.id === old.id)) items.push({ ...old, active: false });
  if (items.length > MAX_CATALOG_ITEMS) fail('REGISTER_CATALOG_FULL', CATALOG_CAPACITY_MESSAGE, 409);
  return items;
}

export function initialRegisterState() {
  return {
    version: REGISTER_VERSION,
    settings: {
      revision: 0,
      configured: false,
      taxRules: {},
      acceptChecks: false,
      requireOpenTill: false,
      receiptFooter: '',
    },
    catalog: { revision: 0, items: [] },
    carts: {},
    sales: {},
    refunds: {},
    fulfillments: {},
    settlements: {},
    stockAdjustments: {},
    tillShifts: {},
    tillClosures: {},
    cashMovements: {},
  };
}

function actorSnapshot(session) {
  const actor = session?.counterActor;
  if (actor === undefined) return undefined;
  if (!object(actor) || !['staff', 'owner', 'disabled'].includes(actor.kind))
    fail('REGISTER_INVALID_ACTOR', 'The staff sign-in needs to be checked before saving this action.', 409);
  return {
    kind: actor.kind,
    ...(actor.staffId ? { staffId: uuid(actor.staffId, 'staff ID') } : {}),
    ...(actor.name !== undefined ? { name: text(actor.name, 'staff name', 100) } : {}),
    ...(actor.role !== undefined ? { role: text(actor.role, 'staff role', 40) } : {}),
  };
}
const withActor = session => {
  const actor = actorSnapshot(session);
  return actor ? { actor } : {};
};
function bindOperationActor(session, permission) {
  const check = session?.counterPermissionCheck,
    checkNow = session?.counterPermissionCheckNow;
  if (typeof check !== 'function' && typeof checkNow !== 'function') return { session };
  const identity = actor => (actor === undefined ? undefined : stableStaffIdentity(actor));
  const readNow = action => {
    const actor = checkNow.call(session, action);
    if (actor && typeof actor.then === 'function') {
      actor.catch?.(() => {});
      fail(
        'REGISTER_FINANCIAL_ACCESS_REQUIRED',
        'The current staff check must finish before this action can be saved.',
        401
      );
    }
    return actor;
  };
  const initial = typeof checkNow === 'function' ? readNow(permission) : session.counterActor;
  let expected = identity(initial),
    requiredPermission = permission;
  const sameActor = (actor, action) => {
    // permissionAudit retains the existing supervisor/owner error for lost privileges.
    if (action !== 'counter' && !capabilityProof(actor, action)) return actor;
    const current = identity(actor);
    if (expected === undefined) expected = current;
    else if (current !== expected)
      fail(
        'STAFF_SIGN_IN_CHANGED',
        'The person using this counter changed. Check the signed-in name and review this action again.',
        409
      );
    return actor;
  };
  const scoped = Object.create(session);
  scoped.counterActor = initial;
  if (typeof checkNow === 'function')
    scoped.counterPermissionCheckNow = action => {
      if (action !== 'counter') requiredPermission = action;
      return sameActor(readNow(action), action);
    };
  if (typeof check === 'function')
    scoped.counterPermissionCheck = async action => {
      if (action !== 'counter') requiredPermission = action;
      const actor = sameActor(await check.call(session, action), action);
      if (typeof checkNow === 'function') sameActor(readNow(action), action);
      return actor;
    };
  return {
    session: scoped,
    assertWritable:
      typeof checkNow === 'function'
        ? () => {
            const actor = readNow(requiredPermission);
            if (requiredPermission !== 'counter' && !capabilityProof(actor, requiredPermission))
              fail(
                'REGISTER_FINANCIAL_ACCESS_REQUIRED',
                'Supervisor or owner access ended before this action was saved. Sign in again and check the saved record.',
                401
              );
            sameActor(actor, requiredPermission);
          }
        : undefined,
  };
}
function runRegisterOperation(session, { write, permission }, perform) {
  const station = session === undefined ? currentStation() : stationFromSession(session);
  const access = write ? bindOperationActor(session, permission) : { session };
  const operation = { write, assertWritable: access.assertWritable, finalChecks: [] };
  return runWithStation(station, () => registerOperation.run(operation, () => perform(access.session)));
}
export function bindRegisterReadAccess(session, permission = 'counter') {
  const station = session === undefined ? currentStation() : stationFromSession(session),
    access = bindOperationActor(session, permission),
    lease = session?.managerLeaseId,
    epoch = session?.managerCredentialEpoch;
  const check = () => {
    assertStationCurrent(station);
    if (session !== undefined) {
      const current = stationFromSession(session);
      if (current.stationId !== station.stationId || current.stationName !== station.stationName)
        fail(
          'REGISTER_READER_STATION_CHANGED',
          'This register changed while its saved records were being read.',
          401
        );
      if (session.managerLeaseId !== lease || session.managerCredentialEpoch !== epoch)
        fail(
          'REGISTER_READER_ACCESS_CHANGED',
          'Owner access changed while saved records were being read.',
          401
        );
    }
    access.assertWritable?.();
    return true;
  };
  check();
  return { station, session: access.session, check };
}
async function permissionAudit(session, permission) {
  if (typeof session?.counterPermissionCheck === 'function') {
    const actor = await session.counterPermissionCheck(permission);
    session.counterActor = actor;
    if (permission !== 'counter' && !capabilityProof(actor, permission))
      fail(
        'REGISTER_FINANCIAL_ACCESS_REQUIRED',
        'Supervisor or owner access ended before this action was saved. Sign in again and check the saved record before repeating it.',
        401
      );
  }
  return withActor(session);
}
function inventoryAuthorizationNow(session) {
  if (typeof session?.counterPermissionCheckNow !== 'function') return;
  const actor = session.counterPermissionCheckNow('inventory_receive');
  if (actor && typeof actor.then === 'function') {
    actor.catch?.(() => {});
    fail(
      'REGISTER_FINANCIAL_ACCESS_REQUIRED',
      'The final stock authorization is unavailable. Sign in again before receiving stock.',
      401
    );
  }
  if (!capabilityProof(actor, 'inventory_receive'))
    fail(
      'REGISTER_FINANCIAL_ACCESS_REQUIRED',
      'Supervisor or owner access ended before this stock count was saved.',
      401
    );
  session.counterActor = actor;
}
export function normalizeInventoryReceipt(payload) {
  const receiptId = uuid(payload.receiptId, 'delivery ID'),
    orderId = uuid(payload.orderId, 'order ID'),
    supplierId = uuid(payload.supplierId, 'supplier ID');
  for (const key of ['orderFingerprint', 'receiptFingerprint'])
    if (typeof payload[key] !== 'string' || !/^[a-f0-9]{64}$/.test(payload[key]))
      fail(
        'REGISTER_INVALID_INVENTORY_RECEIPT',
        'This delivery needs its original approved order and counted quantities.'
      );
  if (!Array.isArray(payload.items) || !payload.items.length || payload.items.length > 100)
    fail('REGISTER_INVALID_INVENTORY_RECEIPT', 'Use 1–100 counted stock lines.');
  const seen = new Set();
  let total = 0,
    count = 0;
  const items = payload.items
    .map(line => {
      if (
        !object(line) ||
        Object.keys(line).some(
          key => !['itemId', 'quantity', 'damagedQuantity', 'unitCostCents'].includes(key)
        )
      )
        fail('REGISTER_INVALID_INVENTORY_RECEIPT', 'This stock count has unsupported details.');
      const itemId = uuid(line.itemId, 'stock item ID');
      if (seen.has(itemId))
        fail('REGISTER_INVALID_INVENTORY_RECEIPT', 'Count each stock item once per delivery.');
      seen.add(itemId);
      const q = quantity(line.quantity, true),
        damagedQuantity = quantity(line.damagedQuantity, true),
        unitCostCents = money(line.unitCostCents, 'saved unit cost');
      quantity(q + damagedQuantity);
      count += q + damagedQuantity;
      total = add(total, mul(q, unitCostCents));
      return { itemId, quantity: q, damagedQuantity, unitCostCents };
    })
    .sort((a, b) => a.itemId.localeCompare(b.itemId));
  if (!count) fail('REGISTER_INVALID_INVENTORY_RECEIPT', 'Enter an actual usable or damaged quantity.');
  return {
    receiptId,
    orderId,
    supplierId,
    orderFingerprint: payload.orderFingerprint,
    receiptFingerprint: payload.receiptFingerprint,
    items,
  };
}
const inventoryBindingMatches = (a, b) =>
  JSON.stringify(normalizeInventoryReceipt(a)) === JSON.stringify(normalizeInventoryReceipt(b));
function sourceTaxSnapshot(source) {
  if (source.sourceType !== 'customer-accounts') {
    if (source.sourceTax !== undefined)
      fail('REGISTER_INVALID_SOURCE', 'This service charge has an unsupported tax snapshot.');
    return undefined;
  }
  const value = source.sourceTax;
  if (
    !object(value) ||
    Object.keys(value).some(
      key => !['version', 'subtotalCents', 'taxCents', 'totalCents', 'taxSnapshotId'].includes(key)
    ) ||
    value.version !== 1 ||
    value.subtotalCents !== source.amountCents
  )
    fail('REGISTER_INVALID_SOURCE', 'This account charge needs its original price and tax snapshot.');
  const subtotalCents = money(value.subtotalCents, 'source subtotal', 1000000000),
    taxCents = money(value.taxCents, 'source tax', 1000000000),
    totalCents = money(value.totalCents, 'source total', 1000000000);
  if (totalCents !== subtotalCents + taxCents)
    fail('REGISTER_INVALID_SOURCE', 'This account charge has an invalid frozen tax total.');
  return {
    version: 1,
    subtotalCents,
    taxCents,
    totalCents,
    taxSnapshotId: uuid(value.taxSnapshotId, 'source tax snapshot ID'),
  };
}
export function normalizeInvoiceStockItems(items) {
  if (!Array.isArray(items) || items.length > 100)
    fail('REGISTER_INVALID_INVOICE_STOCK', 'Use up to 100 invoice catalog lines.');
  const grouped = new Map();
  for (const value of items) {
    if (
      !object(value) ||
      Object.keys(value).some(key => !['itemId', 'quantity', 'unitPriceCents', 'trackStock'].includes(key)) ||
      typeof value.trackStock !== 'boolean'
    )
      fail('REGISTER_INVALID_INVOICE_STOCK', 'This invoice needs its original catalog stock details.');
    const itemId = uuid(value.itemId, 'invoice item ID'),
      q = quantity(value.quantity),
      unitPriceCents = money(value.unitPriceCents, 'invoice item price'),
      previous = grouped.get(itemId);
    if (previous) {
      if (previous.unitPriceCents !== unitPriceCents || previous.trackStock !== value.trackStock)
        fail(
          'REGISTER_INVALID_INVOICE_STOCK',
          'An invoice item cannot have two different saved prices or stock settings.'
        );
      previous.quantity = quantity(previous.quantity + q);
    } else grouped.set(itemId, { itemId, quantity: q, unitPriceCents, trackStock: value.trackStock });
  }
  return [...grouped.values()].sort((a, b) => a.itemId.localeCompare(b.itemId));
}
function invoiceStockInput(payload) {
  const invoiceId = uuid(payload.invoiceId, 'invoice ID'),
    taxSnapshotId = uuid(payload.taxSnapshotId, 'invoice tax snapshot ID');
  if (typeof payload.invoiceFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(payload.invoiceFingerprint))
    fail(
      'REGISTER_INVALID_INVOICE_STOCK',
      'This invoice needs its original saved details before stock can be reserved.'
    );
  return {
    invoiceId,
    invoiceFingerprint: payload.invoiceFingerprint,
    taxSnapshotId,
    items: normalizeInvoiceStockItems(payload.items),
  };
}
const sameStockBinding = (record, own) =>
  record.invoiceFingerprint === own.invoiceFingerprint &&
  record.taxSnapshotId === own.taxSnapshotId &&
  JSON.stringify(record.items) === JSON.stringify(own.items);
function invoiceStockProof(state, invoiceId) {
  const reserved = state.invoiceStockReservations?.[invoiceId],
    released = state.invoiceStockReleases?.[invoiceId],
    record = reserved || released;
  if (!record) return null;
  return {
    invoiceId,
    invoiceFingerprint: record.invoiceFingerprint,
    taxSnapshotId: record.taxSnapshotId,
    status: released ? 'released' : 'reserved',
    items: copy(record.items),
    createdAt: reserved?.createdAt ?? released.createdAt,
    stockReserved: !!reserved,
    ...(released ? { releasedAt: released.createdAt } : {}),
  };
}
function invoiceUnrefundedTotals(state) {
  const refunded = new Map(),
    totals = new Map();
  for (const record of Object.values(state.refunds))
    for (const line of record.lines) {
      const key = record.saleId + ':' + line.lineId;
      refunded.set(key, (refunded.get(key) || 0) + line.totalCents);
    }
  for (const sale of Object.values(state.sales))
    for (const line of sale.lines)
      if (line.sourceType === 'customer-accounts' && line.sourceInvoiceId)
        totals.set(
          line.sourceInvoiceId,
          (totals.get(line.sourceInvoiceId) || 0) +
            line.totalCents -
            (refunded.get(sale.id + ':' + line.id) || 0)
        );
  return totals;
}
const invoiceUnrefundedCents = (state, invoiceId) => invoiceUnrefundedTotals(state).get(invoiceId) || 0;
function assertInvoiceReservation(state, source) {
  const invoiceId = source.invoiceId ?? source.sourceInvoiceId,
    fingerprint = source.invoiceFingerprint ?? source.sourceInvoiceFingerprint;
  if (!invoiceId) return;
  if (state.invoiceStockReleases?.[invoiceId])
    fail('REGISTER_INVOICE_VOIDED', 'This invoice was closed. Do not collect another payment for it.', 409);
  if (fingerprint !== undefined) {
    const reserved = state.invoiceStockReservations?.[invoiceId];
    if (
      !reserved ||
      reserved.invoiceFingerprint !== fingerprint ||
      reserved.taxSnapshotId !== source.sourceTax?.taxSnapshotId
    )
      fail(
        'REGISTER_INVOICE_STOCK_NOT_RESERVED',
        'This invoice’s stock reservation needs to finish before taking payment. Reopen the invoice and use its recovery action.',
        409
      );
  }
}
function activeTill(state) {
  const closed = new Set(Object.values(state.tillClosures || {}).map(record => record.shiftId));
  return (
    Object.values(state.tillShifts || {}).find(shift => !closed.has(shift.id) && sameStation(shift)) || null
  );
}
function tillTotals(state) {
  const totals = new Map(
    Object.keys(state.tillShifts || {}).map(id => [
      id,
      {
        saleCount: 0,
        refundCount: 0,
        cashSalesCents: 0,
        checkSalesCents: 0,
        cashRefundedCents: 0,
        checkRefundedCents: 0,
        cashInCents: 0,
        cashOutCents: 0,
      },
    ])
  );
  for (const sale of Object.values(state.sales)) {
    const record = totals.get(sale.shiftId);
    if (record) {
      record.saleCount++;
      record.cashSalesCents += sale.payment.cashAppliedCents;
      record.checkSalesCents += sale.payment.checkAppliedCents;
    }
  }
  for (const refund of Object.values(state.refunds)) {
    const record = totals.get(refund.shiftId);
    if (record) {
      record.refundCount++;
      record[refund.method === 'cash' ? 'cashRefundedCents' : 'checkRefundedCents'] += refund.totalCents;
    }
  }
  for (const movement of Object.values(state.cashMovements)) {
    const record = totals.get(movement.shiftId);
    if (record) record[movement.direction === 'in' ? 'cashInCents' : 'cashOutCents'] += movement.amountCents;
  }
  return totals;
}
function tillProjection(state, id, allTotals) {
  const shift = id ? state.tillShifts?.[uuid(id, 'till shift ID')] : activeTill(state);
  if (!shift) return null;
  const totals = (allTotals || tillTotals(state)).get(shift.id),
    movements = Object.values(state.cashMovements)
      .filter(record => record.shiftId === shift.id)
      .sort((a, b) => a.createdAt - b.createdAt),
    closure = Object.values(state.tillClosures).find(record => record.shiftId === shift.id) || null;
  const expectedCashCents =
    shift.openingCashCents +
    totals.cashSalesCents -
    totals.cashRefundedCents +
    totals.cashInCents -
    totals.cashOutCents;
  return {
    ...copy(shift),
    status: closure ? 'closed' : 'open',
    expectedCashCents,
    totals,
    movements: movements.map(copy),
    closure: closure ? copy(closure) : null,
  };
}

function taxRule(input) {
  if (!object(input))
    fail('REGISTER_TAX_SETUP_REQUIRED', 'A manager must choose the tax treatment for every sales category.');

  if (input.exempt === true) return { exempt: true, percent: '0', rateMillionths: 0 };

  if (typeof input.percent !== 'string' || !/^\d{1,3}(?:\.\d{1,4})?$/.test(input.percent.trim()))
    fail(
      'REGISTER_INVALID_TAX',
      'Enter a tax percentage with up to four decimal places, or explicitly choose tax exempt.'
    );

  const parts = input.percent.trim().split('.'),
    rate = Number(parts[0]) * 10000 + Number((parts[1] || '').padEnd(4, '0'));

  if (!Number.isSafeInteger(rate) || rate > 1000000)
    fail('REGISTER_INVALID_TAX', 'Use a tax percentage from 0 to 100.');

  return { exempt: false, percent: String(Number(input.percent)), rateMillionths: rate };
}

const tax = (cents, rule) => Number((BigInt(cents) * BigInt(rule.rateMillionths) + 500000n) / 1000000n);

const wholeShare = (cents, part, total) =>
  Number((BigInt(cents) * BigInt(part) + BigInt(Math.floor(total / 2))) / BigInt(total));

function requireConfigured(state) {
  if (!state.settings.configured)
    fail(
      'REGISTER_SETUP_REQUIRED',
      'A manager must finish register and tax setup before taking payment.',
      409
    );
}

function selectedCart(state, id, own) {
  const key = uuid(id, 'cart ID');
  if (originalReferenceAmbiguous(state.carts, key)) {
    // An exact original request may recover its already recorded cart action.
    const known = own
      ? originalReferenceCandidates(state.carts, key).filter(cart =>
          own.transferRequestId
            ? cart.transfers?.at(-1)?.requestId === own.transferRequestId &&
              (cart.requests || []).some(
                record =>
                  record.requestId === own.transferRequestId &&
                  record.requestFingerprint === cart.transfers.at(-1).requestFingerprint
              )
            : (cart.requests || []).some(
                record =>
                  record.requestId === own.requestId && record.requestFingerprint === own.requestFingerprint
              )
        )
      : [];
    if (known.length === 1) return known[0];
    fail(
      'REGISTER_REFERENCE_AMBIGUOUS',
      'Two saved sales share this reference. Nothing was changed. Ask the owner to review the original sales.',
      409
    );
  }
  const cart = state.carts[key];
  if (!cart) fail('REGISTER_CART_NOT_FOUND', 'This sale was not found.', 404);
  return cart;
}
function findCart(state, id, own) {
  const cart = selectedCart(state, id, own);
  visibleCart(cart);
  return cart;
}
function selectedLine(cart, id) {
  const key = uuid(id, 'sale line ID');
  if (originalReferenceAmbiguous(cart.lines, key))
    fail(
      'REGISTER_REFERENCE_AMBIGUOUS',
      'Two sale items share this reference. Nothing was changed. Ask the owner to review the original sale.',
      409
    );
  return cart.lines.find(line => line.id === key);
}

function findSale(state, id) {
  const sale = state.sales[uuid(id, 'sale ID')];
  if (!sale) fail('REGISTER_SALE_NOT_FOUND', 'This saved receipt was not found.', 404);
  return sale;
}

function editable(cart) {
  if (activeStripeAttempt(cart))
    fail(
      'REGISTER_STRIPE_PAYMENT_ACTIVE',
      'Check the Stripe payment on the original register before changing this sale or taking another payment.',
      409
    );
  if (activeSquareAttempt(cart))
    fail(
      'REGISTER_SQUARE_PAYMENT_ACTIVE',
      'Check the Square payment on the original register before changing this sale or taking another payment.',
      409
    );
  if (cart.status !== 'open')
    fail('REGISTER_CART_CLOSED', 'This sale is already paid or cancelled. Start a new sale.', 409);
}

function findItem(state, id) {
  const item = state.catalog.items.find(item => item.id === id && item.active);
  if (!item)
    fail(
      'REGISTER_ITEM_UNAVAILABLE',
      'This item is no longer available. Remove it or ask a manager to update the catalog.',
      409
    );
  return item;
}

function pricedCart(state, cart) {
  const pending = activeCardAttempt(cart);
  if (pending) {
    const { lines, subtotalCents, taxCents, totalCents } = pending.frozen;
    return {
      ...cardCartFields(cart),
      lines: copy(lines),
      subtotalCents,
      taxCents,
      totalCents,
      currency: 'USD',
      taxConfigured: true,
      reviewRequired: false,
      needsReview: false,
    };
  }

  let subtotalCents = 0,
    taxCents = 0;

  const lines = cart.lines.map(line => {
    const item = line.itemId ? state.catalog.items.find(item => item.id === line.itemId) : null,
      supply = line.packingStockItemId
        ? state.catalog.items.find(item => item.id === line.packingStockItemId)
        : null,
      originalUnitPriceCents = item ? item.unitPriceCents : line.unitPriceCents,
      unitDiscountCents = line.discount?.unitDiscountCents || 0,
      discountInvalid = unitDiscountCents > originalUnitPriceCents,
      unitPriceCents = discountInvalid ? 0 : originalUnitPriceCents - unitDiscountCents,
      category = item ? item.category : line.category,
      rule = state.settings.taxRules[category];

    const subtotal = mul(unitPriceCents, line.quantity),
      lineTax = line.sourceTax ? line.sourceTax.taxCents : rule ? tax(subtotal, rule) : 0;
    subtotalCents = add(subtotalCents, subtotal);
    taxCents = add(taxCents, lineTax);

    return {
      ...copy(line),
      name: item ? item.name : line.name,
      category,
      taxCategory: category,
      kind: line.sourceType
        ? 'source'
        : line.shipping
          ? line.shippingPart === 'packing'
            ? 'packing'
            : 'shipping'
          : line.itemId
            ? 'catalog'
            : 'service',
      originalUnitPriceCents,
      unitDiscountCents,
      unitPriceCents,
      subtotalCents: subtotal,
      taxCents: lineTax,
      totalCents: add(subtotal, lineTax),
      taxRule: line.sourceTax
        ? { kind: 'source_snapshot', taxSnapshotId: line.sourceTax.taxSnapshotId }
        : rule
          ? copy(rule)
          : null,
      inventoryTracked: !!(item || supply)?.trackStock,
      discountInvalid,
      unavailable:
        discountInvalid ||
        (!!line.itemId && (!item || !item.active)) ||
        (!!line.packingStockItemId &&
          (!supply ||
            !supply.active ||
            !supply.trackStock ||
            !['products', 'packing'].includes(supply.category))),
    };
  });

  return {
    ...cardCartFields(cart),
    lines,
    subtotalCents,
    taxCents,
    totalCents: add(subtotalCents, taxCents),
    currency: 'USD',
    taxConfigured: state.settings.configured,
    reviewRequired:
      cart.catalogRevision !== state.catalog.revision || cart.taxRevision !== state.settings.revision,
    needsReview:
      cart.catalogRevision !== state.catalog.revision || cart.taxRevision !== state.settings.revision,
  };
}

function assertReviewed(state, cart) {
  requireConfigured(state);
  if (cart.catalogRevision !== state.catalog.revision || cart.taxRevision !== state.settings.revision)
    fail(
      'REGISTER_PRICE_REVIEW_REQUIRED',
      'Item prices or tax settings changed. Review the updated sale before taking payment.',
      409
    );
}

function cartAction(state, cart, own, payload, change, at) {
  editable(cart);
  const old = (cart.requests || []).find(r => r.requestId === own.requestId);
  if (old) {
    sameAttempt(old, own);
    return pricedCart(state, cart);
  }
  revision(cart.revision, payload.expectedRevision);
  change();
  cart.catalogRevision = state.catalog.revision;
  cart.taxRevision = state.settings.revision;
  cart.revision++;
  cart.updatedAt = at;
  cart.requests = [...(cart.requests || []), { ...own }].slice(-200);
  return pricedCart(state, cart);
}

export function validateRegisterState(state) {
  const invalid = () =>
    fail(
      'REGISTER_STORAGE_UNAVAILABLE',
      'The protected register journal needs review. Its saved receipts have not been replaced.',
      500
    );

  try {
    if (
      !object(state) ||
      state.version !== REGISTER_VERSION ||
      !object(state.settings) ||
      !object(state.catalog) ||
      !Array.isArray(state.catalog.items) ||
      state.catalog.items.length > 500
    )
      invalid();

    if (
      !Number.isSafeInteger(state.settings.revision) ||
      state.settings.revision < 0 ||
      typeof state.settings.configured !== 'boolean' ||
      typeof state.settings.acceptChecks !== 'boolean' ||
      !object(state.settings.taxRules)
    )
      invalid();

    text(state.settings.receiptFooter, 'receipt footer', 500);

    if (state.settings.configured)
      for (const category of REGISTER_CATEGORIES) {
        const rule = state.settings.taxRules[category],
          checked = taxRule(rule);
        if (
          checked.exempt !== rule.exempt ||
          checked.rateMillionths !== rule.rateMillionths ||
          checked.percent !== rule.percent
        )
          invalid();
      }

    if (!Number.isSafeInteger(state.catalog.revision) || state.catalog.revision < 0) invalid();

    const retailCategories = normalizeRetailCategories(state.catalog.retailCategories);
    const itemIds = new Set(),
      barcodes = new Set();

    for (const item of state.catalog.items) {
      if (
        !object(item) ||
        !UUID.test(item.id) ||
        itemIds.has(item.id) ||
        !['products', 'packing', 'services'].includes(item.category) ||
        typeof item.active !== 'boolean' ||
        typeof item.trackStock !== 'boolean'
      )
        invalid();
      itemIds.add(item.id);
      text(item.name, 'item name', 100, true);
      text(item.barcode, 'barcode', 80);
      if (item.barcode) {
        if (barcodes.has(item.barcode)) invalid();
        barcodes.add(item.barcode);
      }
      money(item.unitPriceCents, 'item price');
      quantity(item.stockQuantity, true);
      quantity(item.reorderPoint, true);
      if (item.unitCostCents !== undefined) money(item.unitCostCents, 'item cost');
      if (
        item.retailCategoryId !== undefined &&
        (!UUID.test(item.retailCategoryId) ||
          !retailCategories.some(category => category.id === item.retailCategoryId))
      )
        invalid();
    }

    const retired = state.retiredCatalogItems || {},
      transitions = state.catalogRetirements || {},
      reservedCodes = new Map(
        state.catalog.items.filter(item => item.barcode).map(item => [item.barcode, item.id])
      );
    const validSnapshot = item => {
      if (
        !object(item) ||
        Object.keys(item).some(
          key =>
            ![
              'id',
              'name',
              'category',
              'unitPriceCents',
              'barcode',
              'trackStock',
              'stockQuantity',
              'reorderPoint',
              'active',
              'unitCostCents',
              'retailCategoryId',
            ].includes(key)
        ) ||
        !UUID.test(item.id || '') ||
        item.active !== false ||
        !['products', 'packing', 'services'].includes(item.category) ||
        typeof item.trackStock !== 'boolean'
      )
        invalid();
      text(item.name, 'retired item name', 100, true);
      text(item.barcode, 'retired barcode', 80);
      money(item.unitPriceCents, 'retired item price');
      quantity(item.stockQuantity, true);
      quantity(item.reorderPoint, true);
      if (item.unitCostCents !== undefined) money(item.unitCostCents, 'retired item cost');
      if (item.retailCategoryId !== undefined && !UUID.test(item.retailCategoryId)) invalid();
    };
    for (const [id, record] of Object.entries(transitions)) {
      if (
        !object(record) ||
        Object.keys(record).some(
          key =>
            ![
              'id',
              'itemId',
              'kind',
              'itemSnapshot',
              'createdAt',
              'reason',
              'actor',
              'stationId',
              'stationName',
              'requestId',
              'requestFingerprint',
              'previousTransitionId',
            ].includes(key)
        ) ||
        record.id !== id ||
        record.requestId !== id ||
        !UUID.test(id) ||
        !UUID.test(record.itemId || '') ||
        !['retire', 'restore'].includes(record.kind) ||
        !/^[a-f0-9]{64}$/.test(record.requestFingerprint || '') ||
        !Number.isSafeInteger(record.createdAt) ||
        record.createdAt < 0
      )
        invalid();
      if (record.previousTransitionId !== null && !UUID.test(record.previousTransitionId || '')) invalid();
      validSnapshot(record.itemSnapshot);
      if (
        record.itemSnapshot.id !== record.itemId ||
        (record.kind === 'retire' && record.itemSnapshot.stockQuantity !== 0)
      )
        invalid();
      text(record.reason, 'retirement reason', 300, true);
      const code = record.itemSnapshot.barcode;
      if (code) {
        if (reservedCodes.has(code) && reservedCodes.get(code) !== record.itemId) invalid();
        reservedCodes.set(code, record.itemId);
      }
    }
    for (const [id, record] of Object.entries(retired)) {
      if (
        !object(record) ||
        Object.keys(record).some(
          key =>
            ![
              'id',
              'item',
              'stockQuantity',
              'currentRetirementId',
              'lastTransitionId',
              'status',
              'retiredAt',
              'updatedAt',
            ].includes(key)
        ) ||
        record.id !== id ||
        !UUID.test(id) ||
        !['retired', 'restored'].includes(record.status) ||
        !Number.isSafeInteger(record.retiredAt) ||
        record.retiredAt < 0 ||
        !Number.isSafeInteger(record.updatedAt) ||
        record.updatedAt < record.retiredAt
      )
        invalid();
      validSnapshot(record.item);
      quantity(record.stockQuantity, true);
      const original = transitions[record.currentRetirementId],
        latest = transitions[record.lastTransitionId];
      if (
        !original ||
        original.kind !== 'retire' ||
        original.itemId !== id ||
        original.createdAt !== record.retiredAt ||
        JSON.stringify(original.itemSnapshot) !== JSON.stringify(record.item) ||
        !latest ||
        latest.itemId !== id ||
        latest.createdAt !== record.updatedAt ||
        latest.kind !== (record.status === 'retired' ? 'retire' : 'restore')
      )
        invalid();
      if (record.status === 'retired') {
        if (itemIds.has(id)) invalid();
        itemIds.add(id);
      } else if (!itemIds.has(id)) invalid();
    }
    const successors = new Map(),
      transitionCounts = new Map();
    for (const record of Object.values(transitions)) {
      transitionCounts.set(record.itemId, (transitionCounts.get(record.itemId) || 0) + 1);
      if (!retired[record.itemId]) invalid();
      const previous = record.previousTransitionId === null ? null : transitions[record.previousTransitionId];
      if (record.previousTransitionId === null) {
        if (record.kind !== 'retire' || successors.has('start:' + record.itemId)) invalid();
        successors.set('start:' + record.itemId, record.id);
      } else {
        if (
          !previous ||
          previous.itemId !== record.itemId ||
          previous.kind === record.kind ||
          previous.createdAt > record.createdAt ||
          successors.has(previous.id)
        )
          invalid();
        successors.set(previous.id, record.id);
      }
    }
    for (const projection of Object.values(retired)) {
      if (successors.has(projection.lastTransitionId)) invalid();
      const seen = new Set();
      let value = transitions[projection.lastTransitionId];
      while (value) {
        if (seen.has(value.id)) invalid();
        seen.add(value.id);
        value = value.previousTransitionId === null ? null : transitions[value.previousTransitionId];
      }
      if (transitionCounts.get(projection.id) !== seen.size) invalid();
    }
    for (const name of ['tillShifts', 'tillClosures', 'cashMovements'])
      if (state[name] === undefined) state[name] = {};
    if (state.settings.requireOpenTill !== undefined && typeof state.settings.requireOpenTill !== 'boolean')
      invalid();
    for (const name of REGISTER_MAPS)
      if (
        !object(state[name]) &&
        !(
          state[name] === undefined &&
          [
            'invoiceStockReservations',
            'invoiceStockReleases',
            'inventoryReceipts',
            'catalogRetirements',
            'retiredCatalogItems',
            'catalogImportReceipts',
            'stocktakeReceipts',
            'catalogIdentifierEvents',
            'actionApprovalGrants',
            'actionApprovalUses',
            'recordedCatalogCosts',
          ].includes(name)
        )
      )
        invalid();

    for (const collection of REGISTER_MAPS)
      for (const [id, value] of Object.entries(state[collection] || {}))
        if (!UUID.test(id) || !object(value) || value.id !== id) invalid();

    for (const name of [
      'carts',
      'sales',
      'refunds',
      'settlements',
      'tillShifts',
      'tillClosures',
      'cashMovements',
    ])
      for (const record of Object.values(state[name] || {})) {
        if (
          (record.stationId !== undefined &&
            (!UUID.test(record.stationId) ||
              typeof record.stationName !== 'string' ||
              !record.stationName.trim() ||
              record.stationName.length > 40 ||
              /[\u0000-\u001f\u007f<>]/u.test(record.stationName))) ||
          (record.stationName !== undefined && record.stationId === undefined)
        )
          invalid();
        if (
          record.shiftId &&
          state.tillShifts[record.shiftId]?.stationId &&
          record.stationId !== state.tillShifts[record.shiftId].stationId
        )
          invalid();
        if (
          name === 'sales' &&
          state.carts[record.cartId]?.stationId &&
          record.stationId !== state.carts[record.cartId].stationId
        )
          invalid();
      }
    const validActor = record => {
      if (
        record.actor !== undefined &&
        JSON.stringify(record.actor) !== JSON.stringify(actorSnapshot({ counterActor: record.actor }))
      )
        invalid();
    };
    for (const record of Object.values(transitions)) {
      validActor(record);
      if (
        !UUID.test(record.stationId || '') ||
        typeof record.stationName !== 'string' ||
        !record.stationName.trim() ||
        record.stationName.length > 40 ||
        /[\u0000-\u001f\u007f<>]/u.test(record.stationName)
      )
        invalid();
    }
    validateCatalogIdentifiers(state);
    const lineValid = (line, priced) => {
      if (!object(line) || !UUID.test(line.id) || !REGISTER_CATEGORIES.includes(line.category)) invalid();
      text(line.name, 'sale line name', 100, true);
      money(line.unitPriceCents, 'item price');
      quantity(line.quantity);
      if (line.itemId && !itemIds.has(line.itemId)) invalid();
      if (
        line.packingStockItemId !== undefined &&
        (!UUID.test(line.packingStockItemId) ||
          !itemIds.has(line.packingStockItemId) ||
          line.itemId ||
          !line.shipping ||
          line.shippingPart !== 'packing' ||
          line.category !== 'packing' ||
          typeof line.packingItemId !== 'string' ||
          (priced && line.inventoryTracked !== true))
      )
        invalid();
      if (line.sourceType) {
        if (
          !REGISTER_SOURCE_TYPES.includes(line.sourceType) ||
          !UUID.test(line.sourceId) ||
          line.quantity !== 1 ||
          line.category !== 'services' ||
          (line.sourceInvoiceId !== undefined &&
            (line.sourceType !== 'customer-accounts' || !UUID.test(line.sourceInvoiceId))) ||
          (line.sourceInvoiceFingerprint !== undefined &&
            (!line.sourceInvoiceId || !/^[a-f0-9]{64}$/.test(line.sourceInvoiceFingerprint)))
        )
          invalid();
        const frozen = sourceTaxSnapshot({
          sourceType: line.sourceType,
          amountCents: line.unitPriceCents,
          sourceTax: line.sourceTax,
        });
        if (frozen && JSON.stringify(frozen) !== JSON.stringify(line.sourceTax)) invalid();
      } else if (line.sourceTax !== undefined) invalid();
      if (line.discount !== undefined) {
        const discount = line.discount;
        if (
          !object(discount) ||
          line.shipping ||
          line.sourceType ||
          line.category === 'postage' ||
          !Number.isSafeInteger(discount.approvedAt) ||
          discount.approvedAt < 0 ||
          !['manager', 'employee_permission', 'named_approval'].includes(discount.authorization)
        )
          invalid();
        if (!money(discount.unitDiscountCents, 'discount per item')) invalid();
        text(discount.reason, 'discount reason', 300, true);
        validActor(discount);
        if (
          discount.authorization === 'named_approval' &&
          (!state.actionApprovalUses?.[discount.approvalId] ||
            state.actionApprovalUses[discount.approvalId].action !== 'discount' ||
            JSON.stringify(discount.approver) !==
              JSON.stringify(state.actionApprovalGrants[discount.approvalId]?.approver))
        )
          invalid();
      }
      if (priced) {
        if (
          line.subtotalCents !== mul(line.unitPriceCents, line.quantity) ||
          !object(line.taxRule) ||
          line.taxCents !==
            (line.sourceTax ? line.sourceTax.taxCents : tax(line.subtotalCents, line.taxRule)) ||
          (line.sourceTax &&
            (line.sourceTax.subtotalCents !== line.subtotalCents ||
              line.sourceTax.totalCents !== line.totalCents ||
              line.taxRule.kind !== 'source_snapshot' ||
              line.taxRule.taxSnapshotId !== line.sourceTax.taxSnapshotId)) ||
          line.totalCents !== line.subtotalCents + line.taxCents
        )
          invalid();
        money(line.taxCents, 'line tax', 1000000000);
        if (line.originalUnitPriceCents !== undefined) {
          money(line.originalUnitPriceCents, 'original item price');
          if (
            line.originalUnitPriceCents - line.unitPriceCents !== (line.discount?.unitDiscountCents || 0) ||
            line.unitDiscountCents !== (line.discount?.unitDiscountCents || 0)
          )
            invalid();
        } else if (line.discount) invalid();
      }
    };

    const importReceipts = state.catalogImportReceipts || {};
    for (const record of Object.values(importReceipts)) {
      validateCatalogImportReceipt(record);
      validActor(record);
      if (record.catalogRevision > state.catalog.revision || transitions[record.id]) invalid();
    }
    const requests = new Set(Object.keys(transitions)),
      cardPayments = new Set(),
      cardAttempts = new Set(),
      costSources = new Set();
    for (const row of Object.values(state.recordedCatalogCosts || {})) {
      if (costSources.has(row.sourceId) || !state.sales[row.sourceId]) invalid();
      validateCostEvidenceSource(row, { kind: 'sale', source: state.sales[row.sourceId] });
      costSources.add(row.sourceId);
    }

    for (const sale of Object.values(state.sales)) {
      if (
        sale.status !== 'paid' ||
        !Array.isArray(sale.lines) ||
        !sale.lines.length ||
        sale.lines.length > 200 ||
        sale.payment?.status !== 'paid' ||
        !Number.isSafeInteger(sale.totalCents) ||
        sale.totalCents !== sale.subtotalCents + sale.taxCents ||
        !UUID.test(sale.requestId) ||
        requests.has(sale.requestId) ||
        !/^[a-f0-9]{64}$/.test(sale.requestFingerprint || '')
      )
        invalid();
      requests.add(sale.requestId);

      sale.lines.forEach(line => lineValid(line, true));
      if (
        new Set(sale.lines.map(l => l.id)).size !== sale.lines.length ||
        sale.lines.reduce((n, l) => n + l.subtotalCents, 0) !== sale.subtotalCents ||
        sale.lines.reduce((n, l) => n + l.taxCents, 0) !== sale.taxCents
      )
        invalid();

      if (
        !Array.isArray(sale.tenders) ||
        !sale.tenders.length ||
        sale.tenders.some(
          t =>
            !['cash', 'check', 'card'].includes(t.method) ||
            !Number.isSafeInteger(t.amountCents) ||
            t.amountCents <= 0
        )
      )
        invalid();
      const cash = sale.tenders.filter(t => t.method === 'cash').reduce((n, t) => n + t.amountCents, 0),
        checks = sale.tenders.filter(t => t.method === 'check').reduce((n, t) => n + t.amountCents, 0),
        cards = sale.tenders.filter(t => t.method === 'card');
      if (cards.length) {
        const card = sale.payment,
          amount = cards[0].amountCents;
        const identity =
          card.provider === 'square'
            ? squareId(card.paymentId) &&
              squareId(card.checkoutId) &&
              squareId(card.locationId) &&
              squareId(card.deviceId)
            : card.provider === 'stripe' &&
              stripeIntentId(card.paymentId) &&
              stripeLocationId(card.locationId) &&
              stripeReaderId(card.deviceId) &&
              squareUuid(card.connectionId);
        const paymentKey = card.provider + ':' + card.paymentId;
        if (
          sale.tenders.length !== 1 ||
          !identity ||
          cardPayments.has(paymentKey) ||
          card.cardAppliedCents !== amount ||
          amount !== sale.totalCents ||
          amount !== sale.tenderedCents ||
          sale.changeCents !== 0 ||
          card.cashAppliedCents !== 0 ||
          card.checkAppliedCents !== 0
        )
          invalid();
        if (
          card.cardPresentReceipt !== undefined &&
          !isCardPresentReceipt(card.cardPresentReceipt, card.provider)
        )
          invalid();
        cardPayments.add(paymentKey);
      } else if (
        cash + checks !== sale.tenderedCents ||
        sale.changeCents !== sale.tenderedCents - sale.totalCents ||
        sale.changeCents < 0 ||
        sale.changeCents > cash ||
        sale.payment.cashAppliedCents !== cash - sale.changeCents ||
        sale.payment.checkAppliedCents !== checks ||
        sale.payment.provider !== undefined ||
        sale.payment.cardAppliedCents !== undefined ||
        sale.payment.cardPresentReceipt !== undefined
      )
        invalid();
    }

    for (const cart of Object.values(state.carts)) {
      if (
        !['open', 'paid', 'cancelled'].includes(cart.status) ||
        !Number.isSafeInteger(cart.revision) ||
        cart.revision < 0 ||
        !Array.isArray(cart.lines) ||
        cart.lines.length > 200 ||
        (cart.status === 'paid' && !state.sales[cart.saleId])
      )
        invalid();
      cart.lines.forEach(line => lineValid(line, false));
      if (cart.handoffPending !== undefined && typeof cart.handoffPending !== 'boolean') invalid();
      if (cart.status !== 'open' && cart.handoffPending) invalid();
      if (cart.transfers !== undefined) {
        if (!Array.isArray(cart.transfers) || cart.transfers.length > 100) invalid();
        for (const transfer of cart.transfers) {
          if (
            !object(transfer) ||
            !Number.isSafeInteger(transfer.at) ||
            transfer.at < 0 ||
            (transfer.fromStationId !== null && !UUID.test(transfer.fromStationId || '')) ||
            !UUID.test(transfer.stationId || '') ||
            !UUID.test(transfer.requestId || '') ||
            !/^[a-f0-9]{64}$/.test(transfer.requestFingerprint || '')
          )
            invalid();
          text(transfer.fromStationName, 'previous register name', 40, true);
          text(transfer.stationName, 'register name', 40, true);
          validActor(transfer);
        }
        if (cart.transfers.length && cart.transfers.at(-1).stationId !== cart.stationId) invalid();
      }
    }

    for (const cart of Object.values(state.carts)) {
      validateSquareAttempt(cart, invalid, lineValid);
      for (const entry of cart.squareRecoveryHistory || []) validActor(entry);
      validateStripeAttempt(cart, invalid, lineValid);
      validateCardRefund(cart, state.sales[cart.saleId], invalid, 'square');
      validateCardRefund(cart, state.sales[cart.saleId], invalid, 'stripe');
      const savedRefund = cart.squareRefund || cart.stripeRefund;
      if (savedRefund) {
        const record = savedRefund.record;
        validActor(record);
        if (record.approvalId !== undefined) {
          const grant = state.actionApprovalGrants?.[record.approvalId];
          if (
            !grant ||
            grant.action !== 'refund' ||
            grant.sourceId !== record.saleId ||
            grant.amountCents !== record.totalCents ||
            grant.stationId !== record.stationId ||
            record.createdAt < grant.createdAt ||
            record.createdAt >= grant.expiresAt ||
            JSON.stringify(record.approver) !== JSON.stringify(grant.approver)
          )
            invalid();
        }
      }
      if (cart.squareAttempt) {
        const row = cart.squareAttempt,
          sale = state.sales[cart.saleId];
        if (
          cardAttempts.has(row.id) ||
          (row.status === 'paid' &&
            (sale?.requestId !== row.id ||
              sale.payment.provider !== 'square' ||
              sale.payment.paymentId !== row.paymentId ||
              sale.payment.checkoutId !== row.checkoutId))
        )
          invalid();
        cardAttempts.add(row.id);
      }
      if (cart.stripeAttempt) {
        const row = cart.stripeAttempt,
          sale = state.sales[cart.saleId],
          payment = sale?.payment;
        if (
          cardAttempts.has(row.id) ||
          (row.status === 'paid' &&
            (sale?.requestId !== row.id ||
              payment?.provider !== 'stripe' ||
              payment.paymentId !== row.intentId ||
              payment.deviceId !== row.deviceId ||
              payment.locationId !== row.locationId ||
              payment.connectionId !== row.connectionId ||
              payment.cardAppliedCents !== row.amountCents))
        )
          invalid();
        validActor(row.audit);
        cardAttempts.add(row.id);
      }
    }
    for (const [itemId, units] of cardStockReservations(state)) {
      const item = catalogItemById(state, itemId);
      if (!item?.active || !item.trackStock || !(catalogStockTarget(state, itemId)?.stockQuantity >= units))
        invalid();
    }
    const refunded = new Map(),
      cardRefundIds = new Set();
    for (const refund of Object.values(state.refunds)) {
      const sale = state.sales[refund.saleId];
      if (
        !sale ||
        !Array.isArray(refund.lines) ||
        !refund.lines.length ||
        !['cash', 'check', 'card'].includes(refund.method) ||
        !UUID.test(refund.requestId) ||
        requests.has(refund.requestId)
      )
        invalid();
      if (refund.method === 'card') {
        const provider = sale.payment.provider,
          fields = cardRefundFields[provider],
          remoteId = refund[fields?.saved],
          key = provider + ':' + remoteId;
        if (
          !fields?.validId(remoteId) ||
          cardRefundIds.has(key) ||
          refund.shiftId ||
          (provider === 'square' && refund.stripeRefundId !== undefined) ||
          (provider === 'stripe' && refund.squareRefundId !== undefined)
        )
          invalid();
        cardRefundIds.add(key);
      } else if (
        sale.payment.provider ||
        refund.squareRefundId !== undefined ||
        refund.stripeRefundId !== undefined
      )
        invalid();
      requests.add(refund.requestId);
      let sub = 0,
        taxes = 0;
      for (const line of refund.lines) {
        const original = sale.lines.find(l => l.id === line.lineId);
        if (!original) invalid();
        quantity(line.quantity);
        const key = sale.id + ':' + line.lineId,
          old = refunded.get(key) || { quantity: 0, tax: 0 };
        old.quantity += line.quantity;
        old.tax += line.taxCents;
        if (
          old.quantity > original.quantity ||
          old.tax > original.taxCents ||
          line.subtotalCents !== mul(original.unitPriceCents, line.quantity) ||
          !Number.isSafeInteger(line.taxCents) ||
          line.taxCents < 0 ||
          line.totalCents !== line.subtotalCents + line.taxCents
        )
          invalid();
        refunded.set(key, old);
        sub += line.subtotalCents;
        taxes += line.taxCents;
      }
      if (refund.subtotalCents !== sub || refund.taxCents !== taxes || refund.totalCents !== sub + taxes)
        invalid();
    }

    for (const f of Object.values(state.fulfillments)) {
      if (
        !state.sales[f.saleId] ||
        !['paid', 'reserved', 'purchased', 'unknown', 'rejected', 'completed', 'refunded'].includes(
          f.status
        ) ||
        !UUID.test(f.quoteId) ||
        !/^[a-f0-9]{64}$/.test(f.shipmentFingerprint || '') ||
        !/^[a-f0-9]{64}$/.test(f.packingFingerprint || '')
      )
        invalid();
      money(f.customerTotalCents, 'shipping total', 1000000000);
    }

    validateActionApprovals(state, invalid);
    for (const collection of [
      'sales',
      'refunds',
      'settlements',
      'tillShifts',
      'tillClosures',
      'cashMovements',
    ])
      for (const record of Object.values(state[collection])) {
        validActor(record);
        if (record.shiftId && !state.tillShifts[record.shiftId]) invalid();
      }
    const closedShifts = new Set(),
      shiftTotals = tillTotals(state),
      closingByShift = new Map();
    for (const collection of ['tillShifts', 'tillClosures', 'cashMovements'])
      for (const record of Object.values(state[collection])) {
        if (
          !UUID.test(record.requestId) ||
          requests.has(record.requestId) ||
          !/^[a-f0-9]{64}$/.test(record.requestFingerprint || '') ||
          !Number.isSafeInteger(record.createdAt) ||
          record.createdAt < 0
        )
          invalid();
        requests.add(record.requestId);
      }
    for (const shift of Object.values(state.tillShifts)) {
      money(shift.openingCashCents, 'starting cash');
      text(shift.note, 'opening note', 500);
    }
    for (const movement of Object.values(state.cashMovements)) {
      if (
        !['in', 'out'].includes(movement.direction) ||
        !UUID.test(movement.shiftId) ||
        !state.tillShifts[movement.shiftId] ||
        !money(movement.amountCents, 'cash movement')
      )
        invalid();
      text(movement.reason, 'cash movement reason', 300, true);
    }
    for (const close of Object.values(state.tillClosures)) {
      if (!UUID.test(close.shiftId) || !state.tillShifts[close.shiftId] || closedShifts.has(close.shiftId))
        invalid();
      closedShifts.add(close.shiftId);
      money(close.countedCashCents, 'cash count');
      text(close.note, 'closing note', 500);
      const totals = shiftTotals.get(close.shiftId),
        shift = state.tillShifts[close.shiftId],
        expected =
          shift.openingCashCents +
          totals.cashSalesCents -
          totals.cashRefundedCents +
          totals.cashInCents -
          totals.cashOutCents;
      if (
        expected !== close.expectedCashCents ||
        close.differenceCents !== close.countedCashCents - close.expectedCashCents ||
        JSON.stringify(close.totals) !== JSON.stringify(totals)
      )
        invalid();
      closingByShift.set(close.shiftId, close);
    }
    const openStations = new Set();
    for (const shift of Object.values(state.tillShifts)) {
      if (closedShifts.has(shift.id)) continue;
      const station = shift.stationId || 'unassigned';
      if (openStations.has(station)) invalid();
      openStations.add(station);
    }
    for (const shift of Object.values(state.tillShifts)) {
      const close = closingByShift.get(shift.id);
      if (close && close.createdAt < shift.createdAt) invalid();
    }
    for (const collection of ['sales', 'refunds', 'cashMovements'])
      for (const record of Object.values(state[collection]))
        if (record.shiftId) {
          const shift = state.tillShifts[record.shiftId],
            close = closingByShift.get(record.shiftId);
          if (record.createdAt < shift.createdAt || (close && record.createdAt > close.createdAt)) invalid();
        }
    const invoiceBalances = Object.keys(state.invoiceStockReleases || {}).length
      ? invoiceUnrefundedTotals(state)
      : new Map();
    for (const collection of ['invoiceStockReservations', 'invoiceStockReleases'])
      for (const record of Object.values(state[collection] || {})) {
        const release = collection === 'invoiceStockReleases',
          allowed = [
            'id',
            'invoiceId',
            'invoiceFingerprint',
            'taxSnapshotId',
            'items',
            'createdAt',
            'stockAdjustmentIds',
            'staff',
            'actor',
            'requestId',
            'requestFingerprint',
            ...(release ? ['stockReserved', 'reason'] : ['expectedCatalogRevision']),
          ];
        if (
          Object.keys(record).some(key => !allowed.includes(key)) ||
          record.id !== record.invoiceId ||
          !UUID.test(record.requestId) ||
          requests.has(record.requestId) ||
          !/^[a-f0-9]{64}$/.test(record.requestFingerprint || '') ||
          !Number.isSafeInteger(record.createdAt) ||
          record.createdAt < 0
        )
          invalid();
        requests.add(record.requestId);
        validActor(record);
        text(record.staff, 'invoice stock staff reference', 100);
        const binding = invoiceStockInput(record);
        if (JSON.stringify(binding.items) !== JSON.stringify(record.items)) invalid();
        const original = state.invoiceStockReservations?.[record.invoiceId];
        if (release) {
          if (
            typeof record.stockReserved !== 'boolean' ||
            record.stockReserved !== !!original ||
            (original && (!sameStockBinding(original, record) || record.createdAt < original.createdAt)) ||
            (invoiceBalances.get(record.invoiceId) || 0) > 0
          )
            invalid();
          text(record.reason, 'invoice cancellation reason', 300, true);
        } else if (
          !Number.isSafeInteger(record.expectedCatalogRevision) ||
          record.expectedCatalogRevision < 0
        )
          invalid();
        const tracked = release && !record.stockReserved ? [] : record.items.filter(line => line.trackStock);
        if (
          !Array.isArray(record.stockAdjustmentIds) ||
          record.stockAdjustmentIds.length !== tracked.length ||
          new Set(record.stockAdjustmentIds).size !== tracked.length
        )
          invalid();
        for (const [index, line] of tracked.entries()) {
          if (!itemIds.has(line.itemId)) invalid();
          const move = state.stockAdjustments[record.stockAdjustmentIds[index]];
          if (
            !move ||
            move.itemId !== line.itemId ||
            move.delta !== (release ? line.quantity : -line.quantity) ||
            move.reference !== record.invoiceId ||
            move.kind !== (release ? 'invoice_void' : 'invoice_issue') ||
            move.at !== record.createdAt
          )
            invalid();
        }
      }
    const inventoryMoves = new Set();
    for (const record of Object.values(state.inventoryReceipts || {})) {
      const allowed = [
        'id',
        'receiptId',
        'orderId',
        'supplierId',
        'orderFingerprint',
        'receiptFingerprint',
        'items',
        'status',
        'createdAt',
        'stockAdjustmentIds',
        'totalAcceptedCostCents',
        'actor',
        'requestId',
        'requestFingerprint',
        'reason',
      ];
      if (
        Object.keys(record).some(key => !allowed.includes(key)) ||
        record.id !== record.receiptId ||
        !['posted', 'cancelled'].includes(record.status) ||
        !UUID.test(record.requestId) ||
        requests.has(record.requestId) ||
        !/^[a-f0-9]{64}$/.test(record.requestFingerprint || '') ||
        !Number.isSafeInteger(record.createdAt) ||
        record.createdAt < 0
      )
        invalid();
      requests.add(record.requestId);
      validActor(record);
      const binding = normalizeInventoryReceipt(record);
      if (JSON.stringify(binding.items) !== JSON.stringify(record.items)) invalid();
      if (record.status === 'cancelled') text(record.reason, 'delivery cancellation reason', 300, true);
      else if (record.reason !== undefined) invalid();
      const tracked = record.status === 'posted' ? record.items.filter(line => line.quantity > 0) : [];
      if (
        !Array.isArray(record.stockAdjustmentIds) ||
        record.stockAdjustmentIds.length !== tracked.length ||
        record.totalAcceptedCostCents !==
          tracked.reduce((n, line) => add(n, mul(line.quantity, line.unitCostCents)), 0)
      )
        invalid();
      for (const [index, line] of tracked.entries()) {
        const key = record.stockAdjustmentIds[index],
          move = state.stockAdjustments[key];
        if (
          !itemIds.has(line.itemId) ||
          inventoryMoves.has(key) ||
          !move ||
          move.itemId !== line.itemId ||
          move.delta !== line.quantity ||
          move.reference !== record.receiptId ||
          move.kind !== 'purchase_receipt' ||
          move.at !== record.createdAt
        )
          invalid();
        inventoryMoves.add(key);
      }
    }
    for (const move of Object.values(state.stockAdjustments))
      if (move.kind === 'purchase_receipt' && !inventoryMoves.has(move.id)) invalid();
    for (const sale of Object.values(state.sales))
      for (const line of sale.lines.filter(line => line.sourceInvoiceFingerprint)) {
        const held = state.invoiceStockReservations?.[line.sourceInvoiceId];
        if (
          !held ||
          held.invoiceFingerprint !== line.sourceInvoiceFingerprint ||
          held.taxSnapshotId !== line.sourceTax?.taxSnapshotId
        )
          invalid();
      }
    const stockRequests = new Map();
    for (const move of Object.values(state.stockAdjustments))
      if (move.auditVersion !== undefined) {
        if (
          move.auditVersion !== 1 ||
          Object.keys(move).some(
            key =>
              ![
                'id',
                'itemId',
                'delta',
                'kind',
                'reference',
                'at',
                'auditVersion',
                'previousQuantity',
                'quantity',
                'reason',
                'operation',
                'stationId',
                'stationName',
                'actor',
                'requestId',
                'requestFingerprint',
                'previewToken',
              ].includes(key)
          ) ||
          !itemIds.has(move.itemId) ||
          !['opening_stock', 'stock_count', 'stock_import'].includes(move.kind) ||
          !['opening', 'edit', 'import', 'count', 'add', 'remove'].includes(move.operation) ||
          !Number.isSafeInteger(move.previousQuantity) ||
          move.previousQuantity < 0 ||
          move.previousQuantity > 1000000 ||
          !Number.isSafeInteger(move.quantity) ||
          move.quantity < 0 ||
          move.quantity > 1000000 ||
          move.delta !== move.quantity - move.previousQuantity ||
          !Number.isSafeInteger(move.at) ||
          move.at < 0 ||
          !UUID.test(move.requestId) ||
          move.reference !== move.requestId ||
          !/^[a-f0-9]{64}$/.test(move.requestFingerprint || '') ||
          requests.has(move.requestId) ||
          !UUID.test(move.stationId || '') ||
          typeof move.stationName !== 'string' ||
          !move.stationName.trim() ||
          move.stationName.length > 40 ||
          /[\u0000-\u001f\u007f<>]/u.test(move.stationName) ||
          !object(move.actor) ||
          !['staff', 'owner'].includes(move.actor.kind)
        )
          invalid();
        text(move.reason, 'stock change reason', 300, true);
        validActor(move);
        if (
          (move.kind === 'opening_stock' && (move.operation !== 'opening' || move.previousQuantity !== 0)) ||
          (move.kind === 'stock_import' && move.operation !== 'import') ||
          (['count', 'add', 'remove'].includes(move.operation) &&
            (!UUID.test(move.previewToken || '') || move.kind !== 'stock_count')) ||
          (!['count', 'add', 'remove'].includes(move.operation) && move.previewToken !== undefined) ||
          (move.operation === 'add' && move.delta <= 0) ||
          (move.operation === 'remove' && move.delta >= 0)
        )
          invalid();
        const group = stockRequests.get(move.requestId) || {
          fingerprint: move.requestFingerprint,
          items: new Set(),
        };
        if (group.fingerprint !== move.requestFingerprint || group.items.has(move.itemId)) invalid();
        group.items.add(move.itemId);
        stockRequests.set(move.requestId, group);
      }
    for (const record of Object.values(importReceipts)) {
      if (
        requests.has(record.id) ||
        (stockRequests.has(record.id) &&
          stockRequests.get(record.id).fingerprint !== record.requestFingerprint)
      )
        invalid();
    }
    const countedMoves = new Set(),
      countedSessions = new Set();
    for (const record of Object.values(state.stocktakeReceipts || {})) {
      validateStocktakeReceipt(record);
      validActor(record);
      if (
        requests.has(record.id) ||
        importReceipts[record.id] ||
        transitions[record.id] ||
        countedSessions.has(record.sessionId) ||
        (stockRequests.has(record.id) &&
          stockRequests.get(record.id).fingerprint !== record.requestFingerprint)
      )
        invalid();
      countedSessions.add(record.sessionId);
      const changed = record.lines.filter(line => line.delta !== 0);
      for (const [index, line] of changed.entries()) {
        const move = state.stockAdjustments[record.stockAdjustmentIds[index]];
        if (
          !move ||
          countedMoves.has(move.id) ||
          move.requestId !== record.id ||
          move.requestFingerprint !== record.requestFingerprint ||
          move.itemId !== line.itemId ||
          move.kind !== 'stock_count' ||
          move.operation !== 'count' ||
          move.previewToken !== record.sessionId ||
          move.at !== record.createdAt ||
          move.previousQuantity !== line.beforeQuantity ||
          move.quantity !== line.quantity ||
          JSON.stringify(move.actor) !== JSON.stringify(record.actor) ||
          move.stationId !== record.stationId ||
          move.stationName !== record.stationName
        )
          invalid();
        countedMoves.add(move.id);
      }
    }
    return state;
  } catch (error) {
    if (error?.code === 'REGISTER_STORAGE_UNAVAILABLE') throw error;
    invalid();
  }
}

export function paidSourceFromSnapshot(
  s,
  { saleId, sourceType, sourceId, expectedCents, expectedTaxCents, expectedTotalCents, taxSnapshotId }
) {
  const sale = findSale(s, saleId),
    lines = sale.lines.filter(line => line.sourceType === sourceType && line.sourceId === sourceId),
    line = lines[0];
  if (
    sale.status !== 'paid' ||
    lines.length !== 1 ||
    line.subtotalCents !== expectedCents ||
    (expectedTaxCents !== undefined && line.taxCents !== expectedTaxCents) ||
    (expectedTotalCents !== undefined && line.totalCents !== expectedTotalCents) ||
    (taxSnapshotId !== undefined && line.sourceTax?.taxSnapshotId !== taxSnapshotId)
  )
    fail(
      'REGISTER_PAID_SOURCE_REQUIRED',
      'This service needs its exact unrefunded paid register receipt.',
      409
    );
  const refundRecords = Object.values(s.refunds).filter(
      refund => refund.saleId === sale.id && refund.lines.some(value => value.lineId === line.id)
    ),
    refunds = refundRecords.flatMap(refund => refund.lines).filter(refund => refund.lineId === line.id),
    refunded = refunds.length > 0;
  const detail =
    sourceType === 'customer-accounts'
      ? {
          receiptNumber: sale.receiptNumber,
          paidAt: sale.createdAt,
          refunds: refundRecords.map(record => {
            const own = record.lines.filter(value => value.lineId === line.id);
            return {
              id: record.id,
              createdAt: record.createdAt,
              subtotalCents: own.reduce((n, value) => n + value.subtotalCents, 0),
              taxCents: own.reduce((n, value) => n + value.taxCents, 0),
              totalCents: own.reduce((n, value) => n + value.totalCents, 0),
            };
          }),
          subtotalCents: line.subtotalCents,
          taxCents: line.taxCents,
          totalCents: line.totalCents,
          taxSnapshotId: line.sourceTax.taxSnapshotId,
          refundedSubtotalCents: refunds.reduce((total, refund) => total + refund.subtotalCents, 0),
          refundedTaxCents: refunds.reduce((total, refund) => total + refund.taxCents, 0),
          refundedTotalCents: refunds.reduce((total, refund) => total + refund.totalCents, 0),
        }
      : {};
  return {
    paid: !refunded,
    ...(refunded ? { refunded: true } : {}),
    saleId: sale.id,
    sourceType,
    sourceId,
    amountCents: expectedCents,
    ...(!refunded ? { refunded: false } : {}),
    ...detail,
  };
}

export function paidShipmentEvidenceFromSnapshot(state, job, saleId) {
  const sale = findSale(state, saleId),
    f = state.fulfillments[job.id];
  if (
    sale.status !== 'paid' ||
    !f ||
    f.saleId !== sale.id ||
    f.quoteId !== job.quoteId ||
    f.customerTotalCents !== job.customerTotalCents ||
    f.shipmentFingerprint !== shippingFingerprint(job.shipment) ||
    f.packingFingerprint !== packingFingerprint(job.packingLines || [])
  )
    fail(
      'REGISTER_PAID_SALE_REQUIRED',
      'Complete payment for this exact shipment in the ShipSimple register before buying labels.',
      409
    );
  const group = sale.lines.filter(l => l.shipping?.shipmentId === job.id),
    refunded = Object.values(state.refunds)
      .filter(r => r.saleId === sale.id)
      .flatMap(r => r.lines);
  if (
    !group.length ||
    group.reduce((n, l) => n + l.subtotalCents, 0) !== job.customerTotalCents ||
    refunded.some(l => group.some(g => g.id === l.lineId))
  )
    fail(
      'REGISTER_SHIPPING_PAYMENT_REFUNDED',
      'This shipping payment was refunded or changed. A manager must reconcile it before buying a label.',
      409
    );
  return { sale, fulfillment: f };
}
export function paidManualContinuationFromSnapshot(state, saleId, manualId, station = currentStation()) {
  const sale = findSale(state, uuid(saleId, 'paid sale ID')),
    key = uuid(manualId, 'manual shipping ID'),
    fulfillment = state.fulfillments[key];
  if (
    !(
      sale.stationId === station.stationId ||
      (sale.stationId === undefined && station.stationId === PRIMARY_STATION_ID && !station.sharedStore)
    )
  )
    fail(
      'REGISTER_OTHER_STATION',
      'Continue this paid carrier website shipment at the register that collected its payment.',
      409
    );
  const lines = sale.lines.filter(line => line.shipping?.manualId === key),
    group = lines[0]?.shipping,
    refunds = Object.values(state.refunds)
      .filter(value => value.saleId === sale.id)
      .flatMap(value => value.lines);
  if (
    sale.status !== 'paid' ||
    !fulfillment?.manual ||
    fulfillment.saleId !== sale.id ||
    !group?.manual ||
    !lines.length ||
    !['paid', 'reserved', 'completed'].includes(fulfillment.status)
  )
    fail(
      'REGISTER_PAID_SALE_REQUIRED',
      'Open the exact paid receipt for this carrier website shipment.',
      409
    );
  if (refunds.some(line => lines.some(original => original.id === line.lineId)))
    fail(
      'REGISTER_SHIPPING_PAYMENT_REFUNDED',
      'This carrier website shipment payment was refunded. Do not buy another label.',
      409
    );
  if (fulfillment.fulfilledJobId && fulfillment.fulfilledJobId !== key)
    fail(
      'REGISTER_MANUAL_SHIPPING_ALREADY_USED',
      'This paid shipment is already linked to another saved completion record. Open that record.',
      409
    );
  if (
    lines.some(line => JSON.stringify(line.shipping) !== JSON.stringify(group)) ||
    lines.reduce((total, line) => total + line.subtotalCents, 0) !== group.customerTotalCents ||
    fulfillment.canonicalFingerprint !== group.canonicalFingerprint ||
    fulfillment.customerTotalCents !== group.customerTotalCents
  )
    fail('REGISTER_PAID_SALE_REQUIRED', 'The original paid shipping group could not be confirmed.', 409);
  const postage = lines.filter(line => line.shippingPart === 'postage'),
    packingLines = lines
      .filter(line => line.shippingPart === 'packing')
      .map(line => ({
        itemId: line.packingItemId,
        name: line.name,
        quantity: line.quantity,
        unitPriceCents: line.unitPriceCents,
        lineTotalCents: line.subtotalCents,
        unitCostCents: null,
        lineCostCents: null,
        ...(line.packingStockItemId ? { inventoryItemId: line.packingStockItemId } : {}),
      }));
  if (postage.length !== 1 || packingFingerprint(packingLines) !== group.packingFingerprint)
    fail(
      'REGISTER_PAID_SALE_REQUIRED',
      'The saved shipping and packing amounts could not be confirmed.',
      409
    );
  const snapshot = {
    saleId: sale.id,
    receiptNumber: sale.receiptNumber,
    manualId: key,
    stationId: sale.stationId || PRIMARY_STATION_ID,
    stationName: sale.stationName || 'Register 1',
    carrier: group.carrier,
    serviceName: group.serviceName,
    carrierCostCents: group.carrierCostCents,
    customerTotalCents: group.customerTotalCents,
    shippingCustomerTotalCents: postage[0].subtotalCents,
    packingTotalCents: packingLines.reduce((total, line) => total + line.lineTotalCents, 0),
    packingLines,
    packingCatalogRevision: group.packingCatalogRevision,
    rawShipment: copy(group.rawShipment),
    origin: copy(sale.business.address),
    canonicalFingerprint: group.canonicalFingerprint,
    paymentSource: 'shipsimple_register',
    fulfillmentStatus: fulfillment.status,
    fulfilledJobId: fulfillment.fulfilledJobId || null,
  };
  return {
    ...snapshot,
    bindingFingerprint: hash({
      saleId: sale.id,
      manualId: key,
      group,
      lines,
      origin: sale.business.address,
      stationId: snapshot.stationId,
    }),
  };
}
export function paidShipmentFromSnapshot(state, job, saleId) {
  if (!UUID.test(saleId || ''))
    fail(
      'REGISTER_PAID_SALE_REQUIRED',
      'Complete payment for this exact shipment in the ShipSimple register before buying labels.',
      409
    );
  const { sale, fulfillment } = paidShipmentEvidenceFromSnapshot(state, job, saleId);
  if (!['paid', 'reserved', 'purchased', 'unknown', 'rejected'].includes(fulfillment.status))
    fail('REGISTER_PAID_SALE_REQUIRED', 'This shipping payment is not available for buying postage.', 409);
  return {
    saleId: sale.id,
    receiptNumber: sale.receiptNumber,
    customerTotalCents: job.customerTotalCents,
    paymentSource: 'shipsimple_register',
  };
}

export function createRegister(
  storage,
  {
    now = Date.now,
    business = () => ({}),
    verifyQuote = async () => {
      fail('REGISTER_SHIPPING_UNAVAILABLE', 'Shipping prices are not connected.');
    },
    verifyShipment = async () => null,
    resolveSource = async () => {
      fail('REGISTER_SOURCE_UNAVAILABLE', 'This service charge is not connected.');
    },
    verifyManualShipping = async () => {
      fail('REGISTER_SHIPPING_UNAVAILABLE', 'Carrier website shipping is not connected.');
    },
  } = {}
) {
  function assertManualPackaging(shipment, carrier, { raw = false } = {}) {
    const choices = raw
      ? normalizePackagingDetails(shipment?.packagingDetails, shipment?.packages?.length || 1)
      : getShipmentPackages(shipment).map(piece => piece.packagingChoice);
    if (!packagingCarrierCompatible(choices, carrier))
      fail(
        'PACKAGING_CARRIER_MISMATCH',
        'This branded packaging belongs to another carrier. Use the matching carrier or choose the actual store packaging before taking payment or saving this shipment.',
        400
      );
  }
  const manualQuote = async payload => {
    const result = await verifyManualShipping(payload);
    assertManualPackaging(result.shipment, result.carrier);
    return result;
  };
  const assertManualCart = cart => {
    for (const line of cart.lines || [])
      if (line.shipping?.manual)
        assertManualPackaging(line.shipping.rawShipment, line.shipping.carrier, { raw: true });
  };
  const assertPackingStockBinding = (cart, group, packingLines) => {
    const frozen = cart.lines
      .filter(line => line.shipping?.shipmentId === group.shipmentId && line.shippingPart === 'packing')
      .map(line => ({
        itemId: line.packingItemId,
        name: line.name,
        quantity: line.quantity,
        unitPriceCents: line.unitPriceCents,
        lineTotalCents: line.unitPriceCents * line.quantity,
        ...(line.packingStockItemId ? { inventoryItemId: line.packingStockItemId } : {}),
      }));
    if (packingFingerprint(frozen) !== packingFingerprint(packingLines))
      fail(
        'REGISTER_PACKING_STOCK_CHANGED',
        'A packing item or its stock link changed. Remove this shipment from the sale and review its current price before taking payment.',
        409
      );
  };

  const durableStorage = storage;
  storage = {
    ...storage,
    update(mutator) {
      const station = currentStation(),
        staffCheck = registerOperation.getStore()?.assertWritable,
        assertWritable = () => {
          assertStationCurrent(station);
          staffCheck?.();
          for (const check of registerOperation.getStore()?.finalChecks || []) check();
        };
      return durableStorage.update(
        async state => {
          assertWritable();
          const value = await mutator(state);
          assertWritable();
          for (const [itemId, units] of cardStockReservations(state)) {
            const item = catalogItemById(state, itemId);
            if (
              !item?.active ||
              !item.trackStock ||
              !(catalogStockTarget(state, itemId)?.stockQuantity >= units)
            ) {
              if (
                Object.values(state.carts).some(cart =>
                  activeStripeAttempt(cart)?.frozen.lines.some(
                    line => line.inventoryTracked && (line.itemId || line.packingStockItemId) === itemId
                  )
                )
              )
                fail(
                  'REGISTER_STRIPE_STOCK_RESERVED',
                  'Some of this stock is held for a Stripe payment. Check the payment before changing the count or selling those units.',
                  409
                );
              fail(
                'REGISTER_SQUARE_STOCK_RESERVED',
                'Some of this stock is held for a Square payment. Check the payment before changing the count or selling those units.',
                409
              );
            }
          }
          return value;
        },
        { assertWritable }
      );
    },
  };
  const readState = () =>
    typeof durableStorage.readView === 'function' ? durableStorage.readView() : storage.read();
  const act = (...args) => cartAction(...args, now());

  const paidCart = (cart, sale) => ({
    ...cardCartFields(cart),
    lines: copy(sale.lines),
    subtotalCents: sale.subtotalCents,
    taxCents: sale.taxCents,
    totalCents: sale.totalCents,
    currency: 'USD',
    needsReview: false,
    reviewRequired: false,
    receipt: sale,
  });
  const receipt = state => sale => ({
    ...copy(sale),
    saleId: sale.id,
    refunds: Object.values(state.refunds)
      .filter(r => r.saleId === sale.id)
      .map(copy),
    fulfillments: Object.values(state.fulfillments)
      .filter(f => f.saleId === sale.id)
      .map(copy),
  });

  function approvalReview(s, input) {
    if (!object(input) || !['refund', 'discount'].includes(input.action) || !object(input.actionPayload))
      fail('REGISTER_APPROVAL_INPUT', 'Choose the exact refund or retail discount to approve.');
    const sourceId = uuid(input.sourceId),
      lineId = input.action === 'discount' ? uuid(input.lineId) : null,
      payload = copy(input.actionPayload);
    delete payload.approvalId;
    uuid(payload.requestId);
    let amountCents = 0,
      source;
    if (input.action === 'discount') {
      const cart = findCart(s, sourceId);
      editable(cart);
      revision(cart.revision, payload.expectedRevision);
      const line = selectedLine(cart, lineId);
      if (!line || line.shipping || line.sourceType || line.category === 'postage')
        fail('REGISTER_DISCOUNT_NOT_ALLOWED', 'Choose a separate retail product or service.', 409);
      const item = line.itemId ? findItem(s, line.itemId) : null,
        price = item?.unitPriceCents ?? line.unitPriceCents;
      try {
        amountCents = mul(
          calculateUnitDiscount({
            originalUnitPriceCents: price,
            unitDiscountCents: payload.unitDiscountCents,
            percentBasisPoints: payload.percentBasisPoints,
          }),
          line.quantity
        );
      } catch (error) {
        fail(error.code || 'REGISTER_APPROVAL_INPUT', error.message);
      }
      source = { cart, catalogRevision: s.catalog.revision, taxRevision: s.settings.revision, price };
    } else {
      const sale = findSale(s, sourceId),
        lines = resolveLines(s, sale),
        seen = new Set();
      if (!Array.isArray(payload.lines) || !payload.lines.length || payload.lines.length > 100)
        fail('REGISTER_INVALID_REFUND', 'Choose the exact items to refund.');
      for (const value of payload.lines) {
        const line = lines.find(row => row.id === uuid(value.lineId)),
          q = quantity(value.quantity);
        if (!line || seen.has(line.id) || q > line.quantity - line.refundedQuantity)
          fail('REGISTER_REFUND_EXCEEDS_SALE', 'Review the original remaining item quantities.');
        seen.add(line.id);
        amountCents = add(
          amountCents,
          add(
            mul(line.unitPriceCents, q),
            wholeShare(line.taxCents, line.refundedQuantity + q, line.quantity) -
              wholeShare(line.taxCents, line.refundedQuantity, line.quantity)
          )
        );
      }
      source = {
        sale,
        refunds: Object.values(s.refunds).filter(row => row.saleId === sale.id),
        fulfillments: Object.values(s.fulfillments).filter(row => row.saleId === sale.id),
      };
    }
    return {
      action: input.action,
      sourceId,
      lineId,
      amountCents,
      bindingHash: approvalDigest({ action: input.action, sourceId, lineId, payload, source }),
    };
  }
  function approvalAuthority(session) {
    const policy = session?.businessPolicyNow?.();
    if (!policy) return null;
    const actor = session.counterPermissionCheckNow?.('counter');
    if (!actor || actor.kind !== 'staff' || actor.policyRevision !== policy.revision)
      fail(
        'REGISTER_APPROVAL_EMPLOYEE_REQUIRED',
        'Sign in with your employee PIN before requesting approval.',
        401
      );
    return { policy, operator: approvalOperator(actor) };
  }
  function consumeApproval(s, input, session, { resultId, reserve = false }) {
    const authority = approvalAuthority(session);
    if (!authority) return null;
    const review = approvalReview(s, input),
      limit =
        authority.policy[
          input.action === 'refund' ? 'refundApprovalAboveCents' : 'discountApprovalAboveCents'
        ];
    if (review.amountCents <= limit) return null;
    const grant = s.actionApprovalGrants?.[input.actionPayload.approvalId];
    if (!grant)
      fail(
        'REGISTER_APPROVAL_REQUIRED',
        'Ask another authorized employee to approve this exact action.',
        409
      );
    if (
      grant.stationId !== currentStation().stationId ||
      grant.policyRevision !== authority.policy.revision ||
      JSON.stringify(grant.operator) !== JSON.stringify(authority.operator) ||
      Object.keys(review).some(key => grant[key] !== review[key]) ||
      grant.expiresAt <= now() ||
      s.actionApprovalUses?.[grant.id]
    )
      fail(
        'REGISTER_APPROVAL_CHANGED',
        'This approval expired, was used, or belongs to different details. Review the action and ask again.',
        409
      );
    const final = () => {
      const latest = approvalAuthority(session);
      if (
        !latest ||
        JSON.stringify(latest.operator) !== JSON.stringify(grant.operator) ||
        latest.policy.revision !== grant.policyRevision ||
        grant.expiresAt <= now()
      )
        fail(
          'REGISTER_APPROVAL_CHANGED',
          'The employee, policy or approval changed before saving. Review the original action.',
          409
        );
      if (typeof session.approverNow !== 'function' || session.approverNow(grant.approver) !== true)
        fail('REGISTER_APPROVER_CHANGED', 'The approver’s access changed before saving.', 409);
    };
    final();
    registerOperation.getStore()?.finalChecks.push(final);
    s.actionApprovalUses ??= {};
    if (Object.keys(s.actionApprovalUses).length >= ACTION_APPROVAL_LIMIT)
      fail(
        'REGISTER_APPROVAL_CAPACITY',
        'Approval history is full. Keep the records and ask the owner to review saved history.',
        413
      );
    if (!reserve)
      s.actionApprovalUses[grant.id] = {
        id: grant.id,
        requestId: uuid(input.actionPayload.requestId),
        resultId,
        action: grant.action,
        at: now(),
      };
    return grant;
  }

  const publicCatalog = state => ({
    revision: state.catalog.revision,
    ...(state.catalogIdentifierEvents !== undefined ? { identifierLookup: identifierLookup(state) } : {}),
    ...(state.catalog.retailCategories ? { retailCategories: copy(state.catalog.retailCategories) } : {}),
    items: state.catalog.items.filter(i => i.active).map(({ unitCostCents, ...item }) => copy(item)),
  });
  const ownerCatalog = (state, { reservations = false } = {}) => {
    const lifecycle = catalogLifecycleCounts(state),
      fingerprint = catalogRetirementFingerprint(state);
    return {
      ...copy(state.catalog),
      ...(state.catalogIdentifierEvents !== undefined
        ? { identifierLookup: identifierLookup(state), identifiers: identifierOwnerSummary(state) }
        : {}),
      identifierFingerprint: identifierItemFingerprint(state),
      ...(fingerprint ? { retirementFingerprint: fingerprint } : {}),
      fingerprint: catalogHash(state.catalog, state.retiredCatalogItems),
      capacity: catalogCapacityMetrics(state.catalog, lifecycle),
      ...(reservations ? { archiveReservations: catalogArchiveReservations(state) } : {}),
    };
  };

  const stock = (state, itemId, delta, kind, reference, at, force = false) => {
    const item = catalogItemById(state, itemId),
      target = catalogStockTarget(state, itemId);
    if (!item || !target || (!force && !item.trackStock)) return false;
    if (target.stockQuantity + delta < 0 || target.stockQuantity + delta > 1000000)
      fail('REGISTER_INSUFFICIENT_STOCK', `Check the stock count for ${item.name} before continuing.`, 409);
    target.stockQuantity += delta;
    const id = randomUUID();
    state.stockAdjustments[id] = { id, itemId, delta, kind, reference, at };
    return id;
  };
  const catalogActor = session => {
    const raw =
      typeof session?.catalogActorNow === 'function' ? session.catalogActorNow() : session?.counterActor;
    if (raw && typeof raw.then === 'function') {
      raw.catch?.(() => {});
      fail('REGISTER_INVENTORY_ACCESS_REQUIRED', 'The employee check must finish before saving stock.', 401);
    }
    return actorSnapshot({ counterActor: raw }) || { kind: 'owner', name: 'Store owner' };
  };
  const priorStockRequest = (state, own) => {
    const previous = Object.values(state.stockAdjustments).find(
      move => move.auditVersion === 1 && move.requestId === own.requestId
    );
    if (previous) sameAttempt(previous, own);
    return previous;
  };
  const recordStockCount = (
    state,
    { itemId, previousQuantity, quantity: nextQuantity, kind, operation, reason, previewToken },
    own,
    session,
    at
  ) => {
    const id = randomUUID(),
      record = {
        id,
        itemId,
        delta: nextQuantity - previousQuantity,
        kind,
        reference: own.requestId,
        at,
        auditVersion: 1,
        previousQuantity,
        quantity: nextQuantity,
        reason,
        operation,
        ...stationFields(),
        actor: catalogActor(session),
        ...own,
        ...(previewToken ? { previewToken } : {}),
      };
    state.stockAdjustments[id] = record;
    return record;
  };
  const auditCatalogStock = (state, previous, items, own, payload, session) => {
    // All installed inventory routes supply the owner guard. Internal legacy fixture
    // seeding without a session keeps its original journal shape.
    if (session === undefined) return;
    const at = now(),
      kind = payload.stockChangeSource === 'import' ? 'stock_import' : 'stock_count',
      defaultReason = kind === 'stock_import' ? 'Inventory import' : 'Stock count updated',
      reason = text(payload.stockReason ?? defaultReason, 'a reason for the stock count', 300, true);
    for (const item of items) {
      const old = previous.find(row => row.id === item.id);
      if (!old?.trackStock && !item.trackStock) continue;
      const opening = item.trackStock && !old?.trackStock,
        before = opening ? 0 : (old?.stockQuantity ?? 0);
      if (before === item.stockQuantity) continue;
      recordStockCount(
        state,
        {
          itemId: item.id,
          previousQuantity: before,
          quantity: item.stockQuantity,
          kind: opening ? 'opening_stock' : kind,
          operation: opening ? 'opening' : kind === 'stock_import' ? 'import' : 'edit',
          reason: opening && payload.stockReason === undefined ? 'Opening stock' : reason,
        },
        own,
        session,
        at
      );
    }
  };

  function priorFinancial(state, own) {
    if (state.actionApprovalGrants?.[own.requestId])
      fail('REGISTER_REQUEST_CONFLICT', 'This request belongs to a saved approval.', 409);
    if (state.catalogIdentifierEvents?.[own.requestId])
      fail('REGISTER_REQUEST_CONFLICT', 'This request belongs to saved product codes.', 409);
    if (state.stocktakeReceipts?.[own.requestId])
      fail('REGISTER_REQUEST_CONFLICT', 'This request belongs to a saved stock count.', 409);
    if (state.catalogImportReceipts?.[own.requestId])
      fail('REGISTER_REQUEST_CONFLICT', 'This request belongs to a saved inventory import.', 409);
    if (state.catalogRetirements?.[own.requestId])
      fail(
        'REGISTER_REQUEST_CONFLICT',
        'This request belongs to a saved item retirement or restoration.',
        409
      );
    if (priorStockRequest(state, own))
      fail(
        'REGISTER_REQUEST_CONFLICT',
        'This request belongs to a saved inventory change. Use a fresh request for this action.',
        409
      );
    for (const name of [
      'sales',
      'refunds',
      'settlements',
      'tillShifts',
      'tillClosures',
      'cashMovements',
      'invoiceStockReservations',
      'invoiceStockReleases',
      'inventoryReceipts',
    ]) {
      const previous = Object.values(state[name] || {}).find(r => r.requestId === own.requestId);
      if (previous) {
        if (
          ['sales', 'refunds', 'settlements', 'tillShifts', 'tillClosures', 'cashMovements'].includes(name) &&
          !sameStation(previous)
        )
          fail(
            'REGISTER_OTHER_STATION',
            'This saved money action belongs to another register. Open its original receipt instead of repeating it.',
            409
          );
        sameAttempt(previous, own);
        return previous;
      }
    }
    return null;
  }

  function resolveLines(state, sale) {
    const previous = Object.values(state.refunds).filter(r => r.saleId === sale.id);
    return sale.lines.map(line => ({
      ...line,
      refundedQuantity: previous
        .flatMap(r => r.lines)
        .filter(l => l.lineId === line.id)
        .reduce((n, l) => n + l.quantity, 0),
    }));
  }

  function planRefund(s, sale, payload) {
    if (!Array.isArray(payload.lines) || !payload.lines.length || payload.lines.length > 100)
      fail('REGISTER_INVALID_REFUND', 'Choose the items and quantities to refund.');
    const original = resolveLines(s, sale),
      seen = new Set(),
      lines = [];
    let subtotalCents = 0,
      taxCents = 0;
    for (const item of payload.lines) {
      const line = original.find(l => l.id === uuid(item.lineId, 'sale line ID'));
      if (!line || seen.has(line.id)) fail('REGISTER_INVALID_REFUND', 'Choose each original sale line once.');
      seen.add(line.id);
      const q = quantity(item.quantity);
      if (q > line.quantity - line.refundedQuantity)
        fail('REGISTER_REFUND_EXCEEDS_SALE', 'The refund exceeds the original item quantity.');
      const fulfillment = line.shipping ? s.fulfillments[line.shipping.shipmentId] : null;
      if (fulfillment && ['reserved', 'unknown'].includes(fulfillment.status))
        fail(
          'REGISTER_SHIPPING_CHECK_REQUIRED',
          'A shipping purchase is running or uncertain. Reconcile its carrier status before refunding this payment.',
          409
        );
      const subtotal = mul(line.unitPriceCents, q);
      const lineTax =
        wholeShare(line.taxCents, line.refundedQuantity + q, line.quantity) -
        wholeShare(line.taxCents, line.refundedQuantity, line.quantity);
      subtotalCents = add(subtotalCents, subtotal);
      taxCents = add(taxCents, lineTax);
      lines.push({
        lineId: line.id,
        name: line.name,
        quantity: q,
        subtotalCents: subtotal,
        taxCents: lineTax,
        totalCents: add(subtotal, lineTax),
        restocked:
          payload.restock === true &&
          !!(line.itemId || line.packingStockItemId) &&
          line.inventoryTracked === true,
      });
    }
    return { original, lines, subtotalCents, taxCents, totalCents: add(subtotalCents, taxCents) };
  }

  function cardRefundSource(s, saleId, provider) {
    const sale = findSale(s, saleId),
      cart = s.carts[sale.cartId];
    if (sale.payment.provider !== provider || !cart || cart.saleId !== sale.id)
      fail(
        'REGISTER_' + provider.toUpperCase() + '_REFUND_REQUIRED',
        'Open the original card receipt before refunding this payment.',
        409
      );
    return { sale, cart };
  }

  function cardRefundResult(s, sale, cart, fields) {
    const records = Object.values(s.refunds).filter(row => row.saleId === sale.id);
    return {
      sale: copy(sale),
      row: cart[fields.current] ? copy(cart[fields.current]) : null,
      refundedCents: records.reduce((total, row) => add(total, row.totalCents), 0),
      knownRefundIds: [
        ...records.map(row => row[fields.saved]),
        ...(cart[fields.failed] || []).map(row => row.refundId),
      ].filter(Boolean),
    };
  }

  const evidence = paidShipmentEvidenceFromSnapshot;
  function paidManualMatches(state, canonicalFingerprint, { shipmentFingerprint } = {}) {
    const matches = [];
    for (const fulfillment of Object.values(state.fulfillments)) {
      if (
        !fulfillment.manual ||
        fulfillment.status === 'completed' ||
        (!shipmentFingerprint && fulfillment.status === 'refunded')
      )
        continue;
      const sale = state.sales[fulfillment.saleId];
      if (sale?.status !== 'paid') continue;
      const lines = sale.lines.filter(line => line.shipping?.manualId === fulfillment.manualId),
        group = lines[0]?.shipping;
      if (
        !group ||
        (shipmentFingerprint
          ? group.shipmentFingerprint !== shipmentFingerprint
          : group.canonicalFingerprint !== canonicalFingerprint)
      )
        continue;
      const refunded = Object.values(state.refunds)
        .filter(refund => refund.saleId === sale.id)
        .flatMap(refund => refund.lines);
      const relevantRefunds = refunded.filter(line => lines.some(original => original.id === line.lineId));
      if (
        shipmentFingerprint
          ? lines.every(
              original =>
                relevantRefunds
                  .filter(line => line.lineId === original.id)
                  .reduce((total, line) => total + line.quantity, 0) >= original.quantity
            )
          : relevantRefunds.length
      )
        continue;
      matches.push({
        paid: true,
        manualId: fulfillment.manualId,
        saleId: sale.id,
        receiptNumber: sale.receiptNumber,
        shippingSubtotalCents: fulfillment.customerTotalCents,
        fulfillmentStatus: fulfillment.status,
      });
    }
    return matches;
  }
  const paidManualContinuation = paidManualContinuationFromSnapshot;

  function assertNoCardShippingConflict(s, cart) {
    const groups = cart.lines.map(line => line.shipping).filter(Boolean);
    if (!groups.length) return;
    const keys = new Set(
      groups.flatMap(group =>
        [group.shipmentId, group.quoteId, group.canonicalFingerprint, group.shipmentFingerprint].filter(
          Boolean
        )
      )
    );
    for (const other of Object.values(s.carts)) {
      if (
        other.id === cart.id ||
        !activeCardAttempt(other)?.frozen.groups.some(group =>
          [group.shipmentId, group.quoteId, group.canonicalFingerprint, group.shipmentFingerprint].some(
            key => key && keys.has(key)
          )
        )
      )
        continue;
      if (activeStripeAttempt(other))
        fail(
          'REGISTER_STRIPE_PAYMENT_ACTIVE',
          'A Stripe payment already holds this shipment. Check that payment on its original register.',
          409
        );
      fail(
        'REGISTER_SQUARE_PAYMENT_ACTIVE',
        'A Square payment already holds this shipment. Check that payment on its original register.',
        409
      );
    }
  }

  function assertNoCardSourceConflict(s, cart) {
    const lines = cart.lines.filter(line => line.sourceType);
    if (!lines.length) return;
    for (const other of Object.values(s.carts)) {
      if (other.id === cart.id) continue;
      const pending = activeCardAttempt(other);
      if (
        pending?.frozen.lines.some(
          line =>
            line.sourceType &&
            lines.some(
              source =>
                source.sourceType === line.sourceType &&
                (source.sourceId === line.sourceId ||
                  (source.sourceInvoiceId && source.sourceInvoiceId === line.sourceInvoiceId))
            )
        )
      )
        fail(
          'REGISTER_SOURCE_PAYMENT_PENDING',
          'Check the original card payment before collecting this invoice or mailbox charge again.',
          409
        );
    }
  }

  async function checkPaymentCart(s, cart, payload, session, checkPrepared) {
    if (cart.handoffPending)
      fail(
        'REGISTER_HANDOFF_SYNC_PENDING',
        'Finish moving this sale with Continue here before recording payment. No money was recorded.',
        409
      );
    revision(cart.revision, payload.expectedRevision);
    session?.mailSourceCartCheckNow?.(cart);
    assertNoCardSourceConflict(s, cart);
    assertReviewed(s, cart);
    const c = pricedCart(s, cart);
    if (c.lines.some(line => line.discountInvalid))
      fail(
        'REGISTER_DISCOUNT_PRICE_CHANGED',
        'An item price is now lower than its approved discount. A manager must adjust or remove the discount before payment.',
        409
      );
    if (c.lines.some(line => line.unavailable))
      fail('REGISTER_ITEM_UNAVAILABLE', 'Remove unavailable items before taking payment.', 409);
    const invoiceGroups = new Set();
    for (const line of c.lines.filter(line => line.sourceType)) {
      if (line.sourceInvoiceId) {
        if (invoiceGroups.has(line.sourceInvoiceId))
          fail(
            'REGISTER_DUPLICATE_INVOICE_PAYMENT',
            'This sale contains two payment requests for the same invoice. Keep one current amount before collecting payment.',
            409
          );
        invoiceGroups.add(line.sourceInvoiceId);
      }
      if (
        line.quantity !== 1 ||
        Object.values(s.sales).some(sale =>
          sale.lines.some(other => other.sourceType === line.sourceType && other.sourceId === line.sourceId)
        )
      )
        fail(
          'REGISTER_SOURCE_ALREADY_PAID',
          'This service charge already has a saved receipt. Open that receipt instead of collecting payment again.',
          409
        );
      const source = await resolveSource({ sourceType: line.sourceType, sourceId: line.sourceId });
      if (
        source.amountCents !== line.unitPriceCents ||
        source.revision !== line.sourceRevision ||
        (source.invoiceId === undefined ? undefined : uuid(source.invoiceId, 'invoice ID')) !==
          line.sourceInvoiceId ||
        source.invoiceFingerprint !== line.sourceInvoiceFingerprint ||
        JSON.stringify(sourceTaxSnapshot(source)) !== JSON.stringify(line.sourceTax)
      )
        fail(
          'REGISTER_SOURCE_CHANGED',
          'This service charge changed. Remove it and add its current charge before taking payment.',
          409
        );
      assertInvoiceReservation(s, source);
    }
    if (!c.lines.length || c.totalCents <= 0)
      fail('REGISTER_EMPTY_SALE', 'Add an item with a positive price before taking payment.');
    assertNoCardShippingConflict(s, cart);
    const groups = [
      ...new Map(cart.lines.filter(l => l.shipping).map(l => [l.shipping.shipmentId, l.shipping])).values(),
    ];
    for (const group of groups) {
      if (group.manual) {
        if (s.fulfillments[group.manualId])
          fail(
            'REGISTER_MANUAL_SHIPPING_ALREADY_PAID',
            'This carrier website shipment ID already has a saved payment. Open its receipt instead of paying again.',
            409
          );
        const q = await manualQuote({
          carrier: group.carrier,
          serviceName: group.serviceName,
          carrierCostCents: group.carrierCostCents,
          shipment: group.rawShipment,
          packingLines: group.packingLines,
          packingCatalogRevision: group.packingCatalogRevision,
          allBoxesConfirmed: true,
        });
        assertPackingStockBinding(cart, group, q.packing.lines);
        if (q.canonicalFingerprint !== group.canonicalFingerprint)
          fail(
            'REGISTER_SHIPPING_PRICE_CHANGED',
            'This carrier website shipment or packing price changed. Review it before taking payment.',
            409
          );
        if (paidManualMatches(s, undefined, { shipmentFingerprint: q.shipmentFingerprint }).length)
          fail(
            'REGISTER_MANUAL_SHIPPING_ALREADY_PAID',
            'This unfinished carrier website shipment already has a saved payment. Open its receipt and ask a manager to reconcile or refund it before collecting any more money.',
            409
          );
        continue;
      }
      const q = await verifyQuote(
          {
            quoteId: group.quoteId,
            shipmentId: group.shipmentId,
            packingLines: group.packingLines,
            packingCatalogRevision: group.packingCatalogRevision,
          },
          session
        ),
        job = await verifyShipment(group.shipmentId);
      assertPackingStockBinding(cart, group, q.packing.lines);
      if (
        !job ||
        job.status !== 'prepared' ||
        q.totalCents !== group.customerTotalCents ||
        shippingFingerprint(job.shipment) !== group.shipmentFingerprint ||
        packingFingerprint(q.packing.lines) !== group.packingFingerprint
      )
        fail(
          'REGISTER_SHIPPING_PRICE_CHANGED',
          'This shipping price changed. Review a fresh price before taking payment.',
          409
        );
      checkPrepared?.(job);
      if ((job.stationId || PRIMARY_STATION_ID) !== currentStation().stationId)
        fail(
          'REGISTER_CART_SHIPPING_OTHER_STATION',
          'This shipment was prepared at another register. No payment was saved here.',
          409
        );
      if (Object.values(s.fulfillments).some(f => f.quoteId === group.quoteId))
        fail(
          'REGISTER_SHIPPING_ALREADY_PAID',
          'This shipment already has a saved payment. Open its receipt.',
          409
        );
    }
    return { c, groups };
  }

  function savePayment(
    s,
    cart,
    c,
    groups,
    { tenders, tenderedCents, changeCents, cashTender, checkTender, card },
    audit,
    own
  ) {
    const shift = activeTill(s);
    if (
      (s.settings.requireOpenTill || currentStation().sharedStore) &&
      cashTender - changeCents > 0 &&
      !shift
    )
      fail(
        'REGISTER_TILL_REQUIRED',
        'A manager must open the till with its counted starting cash before recording a cash sale.',
        409
      );
    const saleId = randomUUID(),
      at = now(),
      receiptNumber = `SS-${new Intl.DateTimeFormat('en-CA', { timeZone: business().origin?.timeZone || 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at).replaceAll('-', '')}-${String(Object.keys(s.sales).length + 1).padStart(6, '0')}`;
    for (const line of c.lines) {
      if (line.itemId && (!card || line.inventoryTracked))
        stock(s, line.itemId, -line.quantity, 'sale', saleId, at);
      else if (
        line.packingStockItemId &&
        !stock(s, line.packingStockItemId, -line.quantity, 'sale', saleId, at)
      )
        fail(
          'REGISTER_PACKING_STOCK_CHANGED',
          'The packing stock item is no longer tracked. Ask a manager to check Items & stock before taking payment.',
          409
        );
    }
    const provider = card?.provider || 'square';
    const cardPresentReceipt = normalizeCardPresentReceipt(card?.cardPresentReceipt, provider);
    const payment = {
      status: 'paid',
      cashAppliedCents: cashTender - changeCents,
      checkAppliedCents: checkTender,
      ...(card
        ? {
            provider,
            cardAppliedCents: tenderedCents,
            paymentId: card.id,
            locationId: card.locationId,
            deviceId: card.deviceId,
            ...(provider === 'stripe'
              ? { connectionId: card.connectionId }
              : { checkoutId: card.checkoutId }),
            ...(cardPresentReceipt ? { cardPresentReceipt } : {}),
          }
        : {}),
    };
    const b = business(),
      sale = {
        id: saleId,
        ...stationFields(),
        status: 'paid',
        receiptNumber,
        cartId: cart.id,
        createdAt: at,
        currency: 'USD',
        lines: c.lines.map(copy),
        subtotalCents: c.subtotalCents,
        taxCents: c.taxCents,
        totalCents: c.totalCents,
        tenders,
        tenderedCents,
        changeCents,
        payment,
        business: {
          name: b.businessName || 'ShipSimple',
          address: copy(b.origin || {}),
          receiptFooter: s.settings.receiptFooter || DEFAULT_RECEIPT_MESSAGE,
        },
        ...(shift ? { shiftId: shift.id } : {}),
        ...audit,
        ...own,
      };
    s.sales[saleId] = sale;
    if (
      sale.lines.some(
        line => ['products', 'packing'].includes(line.category) && (line.itemId || line.packingStockItemId)
      )
    ) {
      const evidence = snapshotNewCatalogCosts({ kind: 'sale', source: sale, catalog: s.catalog });
      s.recordedCatalogCosts ??= {};
      s.recordedCatalogCosts[evidence.id] = evidence;
    }
    if (cart.stationId === undefined) Object.assign(cart, stationFields());
    cart.status = 'paid';
    cart.saleId = saleId;
    cart.revision++;
    cart.updatedAt = at;
    for (const group of groups)
      s.fulfillments[group.shipmentId] = {
        id: group.shipmentId,
        saleId,
        quoteId: group.quoteId,
        shipmentFingerprint: group.shipmentFingerprint,
        packingFingerprint: group.packingFingerprint,
        customerTotalCents: group.customerTotalCents,
        status: 'paid',
        ...(group.manual
          ? { manual: true, manualId: group.manualId, canonicalFingerprint: group.canonicalFingerprint }
          : {}),
        createdAt: at,
        updatedAt: at,
      };
    return receipt(s)(sale);
  }

  // Catalog writes inherit the station of the authenticated request. Check each
  // receipt against the current state again just before the durable commit.
  function runCatalogWrite(payload, session, policy, perform) {
    const station = currentStation();
    let identity;
    function assertWritable() {
      catalogAuthorizationNow(session);
      const state = storage.read();
      const requestId = payload?.requestId;
      if (!policy.allowIdentifierReceipt && state.catalogIdentifierEvents?.[requestId]) {
        fail('REGISTER_REQUEST_CONFLICT', 'This request belongs to saved product codes.', 409);
      }
      if (policy.postStocktake) {
        if (
          typeof session?.stocktakeSourceNow !== 'function' ||
          session.stocktakeSourceNow(payload) !== true
        ) {
          fail('STOCKTAKE_SOURCE_REQUIRED', 'Reopen the original saved stock count before posting.', 401);
        }
      } else if (state.stocktakeReceipts?.[requestId]) {
        fail('REGISTER_REQUEST_CONFLICT', 'This request belongs to a saved stock count.', 409);
      }
      if (!policy.allowImportReceipt && state.catalogImportReceipts?.[requestId]) {
        fail('REGISTER_REQUEST_CONFLICT', 'This request belongs to a saved inventory import.', 409);
      }
      if (policy.retireItem && !state.catalogRetirements?.[requestId]) {
        checkRetirementLinksNow(payload, session);
      }
      if (session === undefined) return;
      const actor =
        typeof session.catalogActorNow === 'function' ? session.catalogActorNow() : session.counterActor;
      const current = JSON.stringify([
        actor?.kind,
        actor?.staffId,
        actor?.name,
        actor?.role,
        actor?.signedInAt,
        actor?.authGeneration,
      ]);
      if (identity !== undefined && identity !== current) {
        fail(
          'STAFF_SIGN_IN_CHANGED',
          'The person changing stock changed. Review the stock adjustment again.',
          409
        );
      }
      identity = current;
    }
    assertWritable();
    return runWithStation(station, () => registerOperation.run({ write: true, assertWritable }, perform));
  }

  const service = {
    ...storage,

    publicState(session) {
      return runRegisterOperation(session, { write: false }, () => {
        const s = readState(),
          station = currentStation();
        return {
          version: 1,
          station: {
            id: station.stationId,
            name: station.stationName,
            sharedStore: station.sharedStore === true,
            effectiveRequireOpenTill: s.settings.requireOpenTill === true || station.sharedStore === true,
          },
          configured: s.settings.configured,
          taxConfigured: s.settings.configured,
          settings: copy(s.settings),
          catalogRevision: s.catalog.revision,
          catalogCapacity: catalogCapacityMetrics(s.catalog, catalogLifecycleCounts(s)),
          approvalCapacity: actionApprovalMetrics(s),
          paymentMethods: s.settings.acceptChecks ? ['cash', 'check'] : ['cash'],
          cardStatus: 'not_connected',
          ...(Object.values(s.carts).some(cart => sameStation(cart) && activeCardAttempt(cart))
            ? { cardPaymentInProgress: true }
            : {}),
          saleCount: Object.keys(s.sales).length,
          openCartCount: Object.values(s.carts).filter(c => c.status === 'open' && sameStation(c)).length,
          unfulfilledShippingCount: Object.values(s.fulfillments).filter(
            f => !['purchased', 'completed'].includes(f.status)
          ).length,
          till: { open: !!activeTill(s), shiftId: activeTill(s)?.id || null },
          history: storage.historyStatus?.() || { status: 'not_needed' },
        };
      });
    },

    catalog({ manager = false, reservations = false } = {}) {
      const s = readState();
      return manager ? ownerCatalog(s, { reservations }) : publicCatalog(s);
    },

    cart(id, session) {
      return runRegisterOperation(session, { write: false }, () => {
        const s = readState(),
          cart = findCart(s, id);
        if (cart.status === 'paid') {
          const sale = s.sales[cart.saleId];
          return paidCart(cart, receipt(s)(sale));
        }
        return {
          ...pricedCart(s, cart),
          ...(cart.stationId === undefined && currentStation().sharedStore ? { canClaim: true } : {}),
        };
      });
    },

    carts(session) {
      return runRegisterOperation(session, { write: false }, () => {
        const s = readState(),
          station = currentStation();
        return {
          carts: Object.values(s.carts)
            .filter(
              c =>
                c.status === 'open' &&
                (c.stationId === station.stationId ||
                  (c.stationId === undefined && station.stationId === PRIMARY_STATION_ID))
            )
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .map(c => ({
              ...pricedCart(s, c),
              canClaim: c.stationId === undefined && station.sharedStore === true,
            })),
        };
      });
    },

    reviewActionApproval(payload, session) {
      return runRegisterOperation(session, { write: false }, async () => {
        await permissionAudit(session, payload.action === 'refund' ? 'refunds' : 'discounts');
        const authority = approvalAuthority(session);
        if (!authority)
          fail(
            'REGISTER_APPROVAL_UNAVAILABLE',
            'Enable employee permissions before using named approvals.',
            409
          );
        const review = approvalReview(storage.read(), payload);
        return {
          ...review,
          operatorName: authority.operator.name,
          thresholdCents:
            authority.policy[
              payload.action === 'refund' ? 'refundApprovalAboveCents' : 'discountApprovalAboveCents'
            ],
        };
      });
    },
    actionApproval(id, session) {
      return runRegisterOperation(session, { write: false }, () => {
        const authority = approvalAuthority(session),
          s = storage.read(),
          grant = s.actionApprovalGrants?.[uuid(id)];
        if (!authority || !grant || JSON.stringify(authority.operator) !== JSON.stringify(grant.operator))
          fail('REGISTER_APPROVAL_NOT_FOUND', 'This employee’s approval was not found.', 404);
        return { ...copy(grant), used: !!s.actionApprovalUses?.[grant.id] };
      });
    },
    async grantActionApproval(payload, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, async scopedSession => {
        if (
          Object.keys(payload || {}).some(
            key =>
              ![
                'requestId',
                'action',
                'sourceId',
                'lineId',
                'actionPayload',
                'approverStaffId',
                'pin',
                'expectedBindingHash',
              ].includes(key)
          )
        )
          fail('REGISTER_APPROVAL_INPUT', 'Review only the requested action and approval PIN.');
        const id = uuid(payload.requestId),
          authority = approvalAuthority(scopedSession);
        if (!authority || typeof scopedSession.verifyBusinessApprover !== 'function')
          fail(
            'REGISTER_APPROVAL_UNAVAILABLE',
            'Enable employee permissions before using named approvals.',
            409
          );
        await permissionAudit(scopedSession, payload.action === 'refund' ? 'refunds' : 'discounts');
        const approver = await scopedSession.verifyBusinessApprover({
            staffId: payload.approverStaffId,
            pin: payload.pin,
          }),
          requestFingerprint = approvalDigest({
            action: payload.action,
            sourceId: payload.sourceId,
            lineId: payload.lineId ?? null,
            actionPayload: payload.actionPayload,
            approverStaffId: payload.approverStaffId,
            ...(payload.expectedBindingHash !== undefined
              ? { expectedBindingHash: payload.expectedBindingHash }
              : {}),
          });
        return storage.update(s => {
          const latest = approvalAuthority(scopedSession);
          if (!latest || JSON.stringify(latest) !== JSON.stringify(authority))
            fail('STAFF_SIGN_IN_CHANGED', 'The employee changed before approval was saved.', 409);
          if (!s.actionApprovalGrants?.[id] && priorFinancial(s, { requestId: id, requestFingerprint }))
            fail(
              'REGISTER_REQUEST_CONFLICT',
              'This approval number belongs to an original money action.',
              409
            );
          const old = s.actionApprovalGrants?.[id];
          if (old) {
            if (
              old.requestFingerprint !== requestFingerprint ||
              JSON.stringify(old.operator) !== JSON.stringify(authority.operator)
            )
              fail(
                'REGISTER_REQUEST_CONFLICT',
                'This approval request already belongs to different details.',
                409
              );
            return copy(old);
          }
          if (Object.keys(s.actionApprovalGrants || {}).length >= ACTION_APPROVAL_LIMIT)
            fail(
              'REGISTER_APPROVAL_CAPACITY',
              'Approval history is full. Ask the owner to review saved history.',
              413
            );
          if (approver.staffId === authority.operator.staffId)
            fail('REGISTER_OTHER_APPROVER_REQUIRED', 'Ask a different authorized employee to approve.');
          const review = approvalReview(s, payload);
          if (payload.expectedBindingHash !== undefined && payload.expectedBindingHash !== review.bindingHash)
            fail(
              'REGISTER_APPROVAL_SOURCE_CHANGED',
              'The amount or original sale changed. Review it again before approving.',
              409
            );
          const createdAt = now(),
            grant = {
              id,
              ...review,
              operator: authority.operator,
              approver,
              policyRevision: authority.policy.revision,
              ...stationFields(),
              createdAt,
              expiresAt: createdAt + ACTION_APPROVAL_TTL,
              requestFingerprint,
            };
          const check = () => {
            const current = approvalAuthority(scopedSession);
            if (
              !current ||
              JSON.stringify(current) !== JSON.stringify(authority) ||
              scopedSession.approverNow?.(approver) !== true
            )
              fail('REGISTER_APPROVER_CHANGED', 'Employee or approver access changed before saving.', 409);
          };
          check();
          registerOperation.getStore()?.finalChecks.push(check);
          s.actionApprovalGrants ??= {};
          s.actionApprovalGrants[id] = grant;
          return copy(grant);
        });
      });
    },
    handoffs(session) {
      return runRegisterOperation(session, { write: false }, async () => {
        await permissionAudit(session, 'counter');
        const s = storage.read();
        return {
          carts: Object.values(s.carts)
            .filter(cart => cart.status === 'open' && cart.lines.length > 0)
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .map(cart => ({
              ...pricedCart(s, cart),
              canResume: !activeCardAttempt(cart),
              ...(activeCardAttempt(cart)
                ? {
                    resumeBlockedReason: activeStripeAttempt(cart)
                      ? 'Check this Stripe payment at the original register.'
                      : 'Check this Square payment at the original register.',
                  }
                : {}),
            })),
        };
      });
    },

    async resumeUnpaidCart(id, payload, session, options = {}) {
      const permission = 'counter';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        const { checkPrepared } = options;
        const own = attempt(payload, 'cart-resume:' + id);
        return storage.update(async s => {
          const cart = selectedCart(s, id, own);
          editable(cart);
          const previous = (cart.requests || []).find(record => record.requestId === own.requestId);
          if (previous) {
            visibleCart(cart);
            sameAttempt(previous, own);
            await permissionAudit(scopedSession, permission);
            return pricedCart(s, cart);
          }
          revision(cart.revision, payload.expectedRevision);
          if (!cart.lines.length) fail('REGISTER_EMPTY_SALE', 'Choose an unfinished sale with items.');
          if (
            cart.lines.some(
              line =>
                (line.shipping && s.fulfillments[line.shipping.shipmentId]) ||
                (line.sourceType &&
                  Object.values(s.sales).some(sale =>
                    sale.lines.some(
                      original =>
                        original.sourceType === line.sourceType && original.sourceId === line.sourceId
                    )
                  ))
            )
          )
            fail(
              'REGISTER_CART_PAYMENT_STARTED',
              'A saved payment already uses this shipment or charge. Open its receipt before continuing.',
              409
            );
          assertNoCardShippingConflict(s, cart);
          const prepared = [
            ...new Set(
              cart.lines
                .filter(line => line.shipping && !line.shipping.manual)
                .map(line => line.shipping.shipmentId)
            ),
          ];
          for (const shipmentId of prepared) {
            const job = await verifyShipment(shipmentId);
            if (!job || job.status !== 'prepared')
              fail(
                'REGISTER_CART_PAYMENT_STARTED',
                'This shipment is no longer unpaid. Open its saved receipt or shipment status.',
                409
              );
            if (typeof checkPrepared !== 'function')
              fail(
                'REGISTER_HANDOFF_SHIPPING_REQUIRED',
                'This prepared shipment needs its original price and printer checks before it can move.',
                409
              );
            await checkPrepared(job, cart);
          }
          const audit = await permissionAudit(scopedSession, permission),
            fromStationId = cart.stationId || null,
            fromStationName = cart.stationName || 'Before register setup';
          Object.assign(cart, stationFields());
          cart.handoffPending = prepared.length > 0;
          cart.transfers = [
            ...(cart.transfers || []),
            { at: now(), fromStationId, fromStationName, ...stationFields(), ...audit, ...own },
          ];
          if (cart.transfers.length > 100)
            fail(
              'REGISTER_CART_TRANSFER_LIMIT',
              'This sale has been moved too many times. Ask the owner to review it.',
              409
            );
          cart.requests = [...(cart.requests || []), own].slice(-200);
          cart.revision++;
          cart.updatedAt = now();
          return pricedCart(s, cart);
        });
      });
    },

    async finishUnpaidResume(id, payload, session) {
      const permission = 'counter';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        const { requestId, expectedRevision } = payload;
        return storage.update(async s => {
          const cart = findCart(s, id, { transferRequestId: uuid(requestId) });
          editable(cart);
          if (cart.transfers?.at(-1)?.requestId !== uuid(requestId))
            fail('REGISTER_HANDOFF_CHANGED', 'This sale moved again. Open its current unfinished sale.', 409);
          await permissionAudit(scopedSession, permission);
          if (!cart.handoffPending) return pricedCart(s, cart);
          revision(cart.revision, expectedRevision);
          cart.handoffPending = false;
          cart.revision++;
          cart.updatedAt = now();
          return pricedCart(s, cart);
        });
      });
    },

    async configure(payload) {
      const own = attempt(payload, 'settings');
      return storage.update(s => {
        const prior = s.settings.requestId === own.requestId ? s.settings : null;
        if (prior) {
          sameAttempt(prior, own);
          return copy(s.settings);
        }
        revision(s.settings.revision, payload.expectedRevision);
        if (!object(payload.taxRules) || REGISTER_CATEGORIES.some(c => !Object.hasOwn(payload.taxRules, c)))
          fail(
            'REGISTER_TAX_SETUP_REQUIRED',
            'Choose a tax rate or tax-exempt treatment for products, packing, postage and services.'
          );
        const taxRules = Object.fromEntries(REGISTER_CATEGORIES.map(c => [c, taxRule(payload.taxRules[c])]));
        s.settings = {
          configured: true,
          revision: s.settings.revision + 1,
          taxRules,
          acceptChecks: payload.acceptChecks === true,
          requireOpenTill:
            payload.requireOpenTill === undefined
              ? s.settings.requireOpenTill === true
              : payload.requireOpenTill === true,
          receiptFooter: text(payload.receiptFooter, 'receipt footer', 500),
          ...own,
          updatedAt: now(),
        };
        return copy(s.settings);
      });
    },

    catalogLifecycleMetrics() {
      const state = storage.read();
      return catalogCapacityMetrics(state.catalog, catalogLifecycleCounts(state));
    },
    retiredCatalog({ query = '', offset = 0, limit = 25 } = {}) {
      query = text(query, 'a retired item name or barcode', 100).toLocaleLowerCase('en-US');
      if (
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 50
      )
        fail('REGISTER_RETIRED_PAGE_INVALID', 'Open a page of up to 50 retired items.');
      const state = storage.read(),
        items = Object.values(state.retiredCatalogItems || {})
          .filter(record => record.status === 'retired')
          .map(record => catalogItemById(state, record.id))
          .filter(
            item =>
              !query ||
              [item.name, item.barcode, item.id].some(value =>
                String(value || '')
                  .toLocaleLowerCase('en-US')
                  .includes(query)
              )
          )
          .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
      return {
        items: copy(items.slice(offset, offset + limit)),
        total: items.length,
        offset,
        limit,
        catalog: ownerCatalog(state),
      };
    },
    catalogItemReference(itemId) {
      const item = catalogItemById(storage.read(), uuid(itemId, 'item ID'));
      return item ? copy(item) : null;
    },
    async retireInventoryItem(payload, session) {
      return runCatalogWrite(payload, session, { retireItem: true }, () => {
        const own = attempt(payload, 'catalog-retire');
        return storage.update(state => {
          catalogAuthorizationNow(session);
          const previous = state.catalogRetirements?.[own.requestId];
          if (previous) {
            sameAttempt(previous, own);
            return {
              record: copy(previous),
              repeated: true,
              item: copy(catalogItemById(state, previous.itemId)),
              catalog: ownerCatalog(state),
            };
          }
          if (payload.confirmed !== true)
            fail('REGISTER_RETIRE_REVIEW_REQUIRED', 'Review this stopped item and confirm retirement.');
          revision(state.catalog.revision, payload.expectedRevision);
          if (payload.expectedCatalogFingerprint !== catalogHash(state.catalog, state.retiredCatalogItems))
            fail(
              'REGISTER_CATALOG_CHANGED',
              'Items or stock changed. Open the latest items and review retirement again.',
              409
            );
          const itemId = uuid(payload.itemId, 'item ID'),
            item = state.catalog.items.find(item => item.id === itemId);
          if (!item)
            fail('REGISTER_ITEM_UNAVAILABLE', 'Open the original stopped item before retiring it.', 409);
          if (item.active !== false)
            fail('REGISTER_RETIRE_STOP_FIRST', 'Stop selling this item before retiring it.', 409);
          if (item.stockQuantity !== 0)
            fail(
              'REGISTER_RETIRE_STOCK_REMAINING',
              'Count or adjust the remaining stock to zero before retiring this item. No stock has been written off.',
              409
            );
          if (
            Object.values(state.carts).some(
              cart =>
                cart.status === 'open' &&
                cart.lines.some(line => line.itemId === itemId || line.packingStockItemId === itemId)
            )
          )
            fail(
              'REGISTER_RETIRE_OPEN_SALE',
              'This item is in an unfinished sale. Finish or remove that line at its register before retiring it.',
              409
            );
          if (
            Object.values(state.fulfillments).some(
              f =>
                !['completed', 'refunded'].includes(f.status) &&
                state.sales[f.saleId]?.lines.some(
                  line => line.itemId === itemId || line.packingStockItemId === itemId
                )
            )
          )
            fail(
              'REGISTER_RETIRE_UNFINISHED_SHIPPING',
              'Finish the paid shipment using this item before retiring it.',
              409
            );
          if (priorFinancial(state, own) || state.catalog.requestId === own.requestId)
            fail('REGISTER_REQUEST_CONFLICT', 'This request already belongs to another saved action.', 409);
          const reason = text(payload.reason, 'a retirement reason', 300, true),
            at = now(),
            snapshot = copy(item),
            record = {
              id: own.requestId,
              itemId,
              kind: 'retire',
              previousTransitionId: state.retiredCatalogItems?.[itemId]?.lastTransitionId || null,
              itemSnapshot: snapshot,
              createdAt: at,
              reason,
              actor: catalogActor(session),
              ...stationFields(),
              ...own,
            };
          state.catalogRetirements ??= {};
          state.retiredCatalogItems ??= {};
          state.catalogRetirements[record.id] = record;
          state.retiredCatalogItems[itemId] = {
            id: itemId,
            item: snapshot,
            stockQuantity: item.stockQuantity,
            currentRetirementId: record.id,
            lastTransitionId: record.id,
            status: 'retired',
            retiredAt: at,
            updatedAt: at,
          };
          state.catalog = {
            ...state.catalog,
            revision: state.catalog.revision + 1,
            items: state.catalog.items.filter(value => value.id !== itemId),
            updatedAt: at,
          };
          return {
            record: copy(record),
            item: copy(catalogItemById(state, itemId)),
            catalog: ownerCatalog(state),
          };
        });
      });
    },
    async restoreInventoryItem(payload, session) {
      return runCatalogWrite(payload, session, {}, () => {
        const own = attempt(payload, 'catalog-restore');
        return storage.update(state => {
          catalogAuthorizationNow(session);
          const previous = state.catalogRetirements?.[own.requestId];
          if (previous) {
            sameAttempt(previous, own);
            return {
              record: copy(previous),
              repeated: true,
              item: copy(catalogItemById(state, previous.itemId)),
              catalog: ownerCatalog(state),
            };
          }
          if (payload.confirmed !== true)
            fail('REGISTER_RESTORE_REVIEW_REQUIRED', 'Review this retired item and confirm restoration.');
          revision(state.catalog.revision, payload.expectedRevision);
          if (payload.expectedCatalogFingerprint !== catalogHash(state.catalog, state.retiredCatalogItems))
            fail(
              'REGISTER_CATALOG_CHANGED',
              'Items or stock changed. Open the latest retired items and review restoration again.',
              409
            );
          const itemId = uuid(payload.itemId, 'item ID'),
            retired = state.retiredCatalogItems?.[itemId];
          if (retired?.status !== 'retired' || state.catalog.items.some(item => item.id === itemId))
            fail(
              'REGISTER_ITEM_NOT_RETIRED',
              'This item is already in the working list. Open its current details.',
              409
            );
          if (state.catalog.items.length >= MAX_CATALOG_ITEMS)
            fail(
              'REGISTER_CATALOG_FULL',
              'All 500 working item slots are in use. Retire a stopped, zero-stock item before restoring this one.',
              409
            );
          if (priorFinancial(state, own) || state.catalog.requestId === own.requestId)
            fail('REGISTER_REQUEST_CONFLICT', 'This request already belongs to another saved action.', 409);
          if (payload.trackReturnedStock !== undefined && typeof payload.trackReturnedStock !== 'boolean')
            fail(
              'REGISTER_RESTORE_REVIEW_REQUIRED',
              'Review how returned units will be counted before restoring this item.'
            );
          const returnsNeedCounting = retired.stockQuantity > 0 && retired.item.trackStock === false;
          if (returnsNeedCounting && payload.trackReturnedStock !== true)
            fail(
              'REGISTER_RESTORE_RETURNED_STOCK_REVIEW',
              'This original item has returned units. Confirm stock counting for those units before restoring it.',
              409
            );
          const reason = text(payload.reason, 'a restoration reason', 300, true),
            at = now(),
            item = {
              ...copy(retired.item),
              stockQuantity: retired.stockQuantity,
              active: false,
              ...(returnsNeedCounting ? { trackStock: true } : {}),
            };
          if (
            item.retailCategoryId &&
            !state.catalog.retailCategories?.some(category => category.id === item.retailCategoryId)
          )
            delete item.retailCategoryId;
          const record = {
            id: own.requestId,
            itemId,
            kind: 'restore',
            previousTransitionId: retired.lastTransitionId,
            itemSnapshot: copy(item),
            createdAt: at,
            reason,
            actor: catalogActor(session),
            ...stationFields(),
            ...own,
          };
          state.catalogRetirements[record.id] = record;
          retired.status = 'restored';
          retired.lastTransitionId = record.id;
          retired.updatedAt = at;
          state.catalog = {
            ...state.catalog,
            revision: state.catalog.revision + 1,
            items: [...state.catalog.items, item],
            updatedAt: at,
          };
          return { record: copy(record), item: copy(item), catalog: ownerCatalog(state) };
        });
      });
    },
    identifierReceipt({ requestId }) {
      const record = storage.read().catalogIdentifierEvents?.[uuid(requestId)];
      return record ? copy(record) : null;
    },
    previewIdentifierImport(data, context) {
      return {
        ...previewIdentifierImport(storage.read(), data, context),
        expectedIdentifierFingerprint: identifierItemFingerprint(storage.read()),
      };
    },
    identifierAliasReserved(code) {
      return [...deriveIdentifierState(storage.read()).aliases.values()].some(row => row.code === code);
    },
    identifierSummary() {
      const state = storage.read();
      return { ...identifierOwnerSummary(state), fingerprint: identifierItemFingerprint(state) };
    },
    async saveIdentifiers(payload, session) {
      return runCatalogWrite(payload, session, { allowIdentifierReceipt: true }, async () => {
        const own = attempt(payload, 'catalog-identifiers'),
          previous = storage.read().catalogIdentifierEvents?.[own.requestId];
        if (previous) {
          sameAttempt(previous, own);
          return { receipt: copy(previous), repeated: true, catalog: ownerCatalog(storage.read()) };
        }
        const preparation = deriveIdentifierState(storage.read()).seeded
          ? null
          : await storage.identifierHistorySeed?.();
        if (!deriveIdentifierState(storage.read()).seeded && !preparation)
          fail(
            'REGISTER_IDENTIFIERS_HISTORY_UNAVAILABLE',
            'Original barcode history is unavailable. Keep the original journal and ask for help before adding extra codes.',
            409
          );
        return storage.update(state => {
          catalogAuthorizationNow(session);
          const prior = state.catalogIdentifierEvents?.[own.requestId];
          if (prior) {
            sameAttempt(prior, own);
            return { receipt: copy(prior), repeated: true, catalog: ownerCatalog(state) };
          }
          if (priorFinancial(state, own) || state.catalog.requestId === own.requestId)
            fail('REGISTER_REQUEST_CONFLICT', 'This request belongs to another saved action.', 409);
          preparation?.assertCurrent();
          const reservedCodes =
            typeof session?.catalogIdentifierReservedCodesNow === 'function'
              ? session.catalogIdentifierReservedCodesNow()
              : [];
          if (!Array.isArray(reservedCodes))
            fail(
              'REGISTER_IDENTIFIERS_REFERENCE_REQUIRED',
              'Saved box codes must be checked before adding a barcode.',
              409
            );
          const receipt = approveIdentifierChanges(state, payload, {
            own,
            at: now(),
            actor: catalogActor(session),
            station: stationFields(),
            historySeed: preparation?.seed,
            reservedCodes,
          });
          return { receipt, catalog: ownerCatalog(state) };
        });
      });
    },
    catalogImportReceipt({ requestId }) {
      const record = storage.read().catalogImportReceipts?.[uuid(requestId)];
      return record ? copy(record) : null;
    },

    stocktakeItemProof(itemId) {
      return stocktakeItemProof(storage.read(), uuid(itemId, 'item ID'));
    },

    stocktakeItems() {
      return storage
        .read()
        .catalog.items.filter(
          item => item.active && item.trackStock && ['products', 'packing'].includes(item.category)
        )
        .map(({ id, name, barcode, stockQuantity }) => ({ id, name, barcode, stockQuantity }));
    },

    stocktakeReceipt({ requestId }) {
      const record = storage.read().stocktakeReceipts?.[uuid(requestId)];
      return record ? copy(record) : null;
    },

    async postStocktake(payload, session) {
      return runCatalogWrite(payload, session, { postStocktake: true }, () => {
        stocktakeKeys(payload, ['requestId', 'sessionId', 'contentFingerprint', 'lines']);
        const own = attempt(payload, 'physical-stocktake'),
          sessionId = uuid(payload.sessionId, 'stock-count ID');
        if (
          !Array.isArray(payload.lines) ||
          !payload.lines.length ||
          payload.lines.length > 500 ||
          new Set(payload.lines.map(line => line.itemId)).size !== payload.lines.length ||
          payload.contentFingerprint !== hash(stocktakePostContent(payload.lines))
        )
          fail('STOCKTAKE_SOURCE_CHANGED', 'Review the original saved physical counts before posting.', 409);
        for (const line of payload.lines) {
          stocktakeKeys(line, [
            'itemId',
            'quantity',
            'stockFingerprint',
            'countedAt',
            'countedBy',
            'stationId',
            'stationName',
          ]);
          uuid(line.itemId);
          stocktakeQuantity(line.quantity);
        }
        return storage.update(state => {
          catalogAuthorizationNow(session);
          if (
            typeof session?.stocktakeSourceNow !== 'function' ||
            session.stocktakeSourceNow(payload) !== true
          )
            fail(
              'STOCKTAKE_SOURCE_REQUIRED',
              'Open your saved stock count and review it before posting.',
              401
            );
          const prior = state.stocktakeReceipts?.[own.requestId];
          if (prior) {
            sameAttempt(prior, own);
            return copy(prior);
          }
          if (
            Object.values(state.stocktakeReceipts || {}).some(record => record.sessionId === sessionId) ||
            priorFinancial(state, own) ||
            state.catalog.requestId === own.requestId
          )
            fail(
              'REGISTER_REQUEST_CONFLICT',
              'This stock count or request already has a saved result. Open its original receipt.',
              409
            );
          const checked = payload.lines.map(line => {
            const current = stocktakeItemProof(state, line.itemId);
            if (!current)
              fail(
                'STOCKTAKE_ITEM_UNAVAILABLE',
                'An item was stopped, retired or no longer counts stock. Review and recount it before posting.',
                409
              );
            if (current.stockFingerprint !== line.stockFingerprint)
              fail(
                'STOCKTAKE_STOCK_CHANGED',
                'A sale or stock change happened after counting. Recount the affected item; no stock was changed.',
                409
              );
            return {
              ...copy(line),
              itemName: current.name,
              beforeQuantity: current.stockQuantity,
              delta: line.quantity - current.stockQuantity,
            };
          });
          const at = now(),
            stockAdjustmentIds = [];
          for (const line of checked)
            if (line.delta) {
              catalogStockTarget(state, line.itemId).stockQuantity = line.quantity;
              stockAdjustmentIds.push(
                recordStockCount(
                  state,
                  {
                    itemId: line.itemId,
                    previousQuantity: line.beforeQuantity,
                    quantity: line.quantity,
                    kind: 'stock_count',
                    operation: 'count',
                    reason: 'Physical stock count',
                    previewToken: sessionId,
                  },
                  own,
                  session,
                  at
                ).id
              );
            }
          const record = {
            id: own.requestId,
            ...own,
            sessionId,
            contentFingerprint: payload.contentFingerprint,
            createdAt: at,
            actor: catalogActor(session),
            ...stationFields(),
            lines: checked,
            stockAdjustmentIds,
            changedItems: stockAdjustmentIds.length,
          };
          validateStocktakeReceipt(record);
          state.stocktakeReceipts ??= {};
          state.stocktakeReceipts[record.id] = record;
          return copy(record);
        });
      });
    },
    async saveCatalog(payload, session) {
      return runCatalogWrite(
        payload,
        session,
        { allowIdentifierReceipt: true, allowImportReceipt: true },
        () => {
          const own = attempt(payload, 'catalog');
          return storage.update(s => {
            catalogAuthorizationNow(session);
            const priorIdentifier = s.catalogIdentifierEvents?.[own.requestId];
            if (priorIdentifier) {
              sameAttempt(priorIdentifier, own);
              return ownerCatalog(s);
            }
            let importMeta;
            if (typeof session?.catalogImportReceiptNow === 'function') {
              importMeta = session.catalogImportReceiptNow();
              if (importMeta && typeof importMeta.then === 'function') {
                importMeta.catch?.(() => {});
                fail(
                  'REGISTER_INVENTORY_ACCESS_REQUIRED',
                  'The import receipt check must finish before saving.',
                  401
                );
              }
              if (
                !object(importMeta) ||
                Object.keys(importMeta).length !== 3 ||
                Object.keys(importMeta).some(
                  key => !['contentFingerprint', 'submissionFingerprint', 'summary'].includes(key)
                ) ||
                !/^[a-f0-9]{64}$/.test(importMeta.contentFingerprint || '') ||
                !/^[a-f0-9]{64}$/.test(importMeta.submissionFingerprint || '')
              )
                fail(
                  'REGISTER_INVENTORY_REVIEW_REQUIRED',
                  'Review this import before saving its original result.'
                );
              validateCatalogImportSummary(importMeta.summary);
            }
            const priorImport = s.catalogImportReceipts?.[own.requestId];
            if (priorImport) {
              if (!importMeta)
                fail('REGISTER_REQUEST_CONFLICT', 'This request belongs to a saved inventory import.', 409);
              sameAttempt(priorImport, own);
              if (
                priorImport.contentFingerprint !== importMeta.contentFingerprint ||
                priorImport.submissionFingerprint !== importMeta.submissionFingerprint ||
                JSON.stringify(priorImport.summary) !== JSON.stringify(importMeta.summary)
              )
                fail(
                  'REGISTER_REQUEST_CONFLICT',
                  'This import request already saved different details.',
                  409
                );
              return ownerCatalog(s);
            }
            if (s.catalog.requestId === own.requestId || priorStockRequest(s, own)) {
              if (s.catalog.requestId === own.requestId) sameAttempt(s.catalog, own);
              return ownerCatalog(s);
            }
            if (importMeta && priorFinancial(s, own))
              fail('REGISTER_REQUEST_CONFLICT', 'This request belongs to another saved action.', 409);
            revision(s.catalog.revision, payload.expectedRevision);
            if (
              payload.expectedCatalogFingerprint !== undefined &&
              (typeof payload.expectedCatalogFingerprint !== 'string' ||
                payload.expectedCatalogFingerprint !== catalogHash(s.catalog, s.retiredCatalogItems))
            )
              fail(
                'REGISTER_CATALOG_CHANGED',
                'Catalog prices or stock counts changed. Reload the catalog before saving so the current stock is preserved.',
                409
              );
            const retailCategories = normalizeRetailCategories(
              payload.retailCategories ?? s.catalog.retailCategories
            );
            if (
              (s.catalog.retailCategories || []).some(
                old => !retailCategories.some(category => category.id === old.id)
              )
            )
              fail(
                'REGISTER_INVALID_RETAIL_CATEGORY',
                'Keep saved categories and rename them instead of deleting them.'
              );
            const items = normalizeCatalogItems(
              payload.items,
              s.catalog.items,
              retailCategories,
              catalogArchiveReservations(s)
            );
            retainPrimaryIdentifierClaims(s, items, {
              own,
              at: now(),
              actor: catalogActor(session),
              station: stationFields(),
            });
            const noChange =
              importMeta &&
              JSON.stringify(items) === JSON.stringify(s.catalog.items) &&
              JSON.stringify(retailCategories) === JSON.stringify(s.catalog.retailCategories || []);
            if (!noChange) {
              auditCatalogStock(s, s.catalog.items, items, own, payload, session);
              s.catalog = {
                revision: s.catalog.revision + 1,
                items,
                ...(retailCategories.length || s.catalog.retailCategories ? { retailCategories } : {}),
                ...own,
                updatedAt: now(),
              };
            }
            if (importMeta) {
              const record = {
                id: own.requestId,
                ...own,
                contentFingerprint: importMeta.contentFingerprint,
                submissionFingerprint: importMeta.submissionFingerprint,
                summary: copy(importMeta.summary),
                catalogRevision: s.catalog.revision,
                catalogFingerprint: catalogHash(s.catalog, s.retiredCatalogItems),
                createdAt: now(),
                actor: catalogActor(session),
                ...stationFields(),
              };
              validateCatalogImportReceipt(record);
              s.catalogImportReceipts ??= {};
              s.catalogImportReceipts[record.id] = record;
            }
            return ownerCatalog(s);
          });
        }
      );
    },

    async saveInventoryItem(payload, session) {
      return runCatalogWrite(payload, session, { allowIdentifierReceipt: true }, () => {
        const own = attempt(payload, 'inventory-item');
        return storage.update(s => {
          catalogAuthorizationNow(session);
          const priorIdentifier = s.catalogIdentifierEvents?.[own.requestId];
          if (priorIdentifier) {
            sameAttempt(priorIdentifier, own);
            return ownerCatalog(s);
          }
          if (s.catalog.requestId === own.requestId || priorStockRequest(s, own)) {
            if (s.catalog.requestId === own.requestId) sameAttempt(s.catalog, own);
            return ownerCatalog(s);
          }
          revision(s.catalog.revision, payload.expectedRevision);
          if (
            typeof payload.expectedCatalogFingerprint !== 'string' ||
            payload.expectedCatalogFingerprint !== catalogHash(s.catalog, s.retiredCatalogItems)
          )
            fail(
              'REGISTER_CATALOG_CHANGED',
              'An item, price or stock count changed. Open the latest inventory and review your changes again.',
              409
            );
          const raw = payload.item;
          if (
            !object(raw) ||
            Object.keys(raw).some(
              key =>
                ![
                  'id',
                  'name',
                  'category',
                  'unitPriceCents',
                  'barcode',
                  'trackStock',
                  'stockQuantity',
                  'reorderPoint',
                  'unitCostCents',
                  'active',
                  'retailCategoryId',
                ].includes(key)
            )
          )
            fail('REGISTER_INVALID_CATALOG', 'Enter a valid inventory item.');
          const id = uuid(raw.id, 'item ID'),
            old = s.catalog.items.find(item => item.id === id);
          if (!old && !Object.hasOwn(raw, 'unitPriceCents'))
            fail(
              'REGISTER_INVALID_AMOUNT',
              'Enter a selling price for the new item. Enter 0 only when the item is free.'
            );
          const next = {
            id,
            name: '',
            category: 'products',
            unitPriceCents: 0,
            barcode: '',
            trackStock: false,
            stockQuantity: 0,
            reorderPoint: 0,
            active: true,
            ...old,
            ...raw,
          };
          if (next.unitCostCents === null) delete next.unitCostCents;
          const retailCategories = normalizeRetailCategories(s.catalog.retailCategories);
          if (payload.retailCategoryName !== undefined) {
            const name = text(payload.retailCategoryName, 'a category name', 40);
            if (!name) delete next.retailCategoryId;
            else {
              let category = retailCategories.find(
                category => category.name.toLocaleLowerCase('en-US') === name.toLocaleLowerCase('en-US')
              );
              if (!category) {
                category = { id: randomUUID(), name };
                retailCategories.push(category);
                normalizeRetailCategories(retailCategories);
              }
              next.retailCategoryId = category.id;
            }
          }
          const values = old
              ? s.catalog.items.map(item => (item.id === id ? next : item))
              : [...s.catalog.items, next],
            items = normalizeCatalogItems(
              values,
              s.catalog.items,
              retailCategories,
              catalogArchiveReservations(s)
            );
          retainPrimaryIdentifierClaims(s, items, {
            own,
            at: now(),
            actor: catalogActor(session),
            station: stationFields(),
          });
          auditCatalogStock(s, s.catalog.items, items, own, payload, session);
          s.catalog = {
            revision: s.catalog.revision + 1,
            items,
            ...(retailCategories.length || s.catalog.retailCategories ? { retailCategories } : {}),
            ...own,
            updatedAt: now(),
          };
          return ownerCatalog(s);
        });
      });
    },

    async saveRetailCategory(payload, session) {
      return runCatalogWrite(payload, session, {}, () => {
        const own = attempt(payload, 'retail-category');
        return storage.update(s => {
          catalogAuthorizationNow(session);
          if (s.catalogRetirements?.[own.requestId])
            fail(
              'REGISTER_REQUEST_CONFLICT',
              'This request belongs to an earlier item retirement or restoration. Use a new request for this change.',
              409
            );
          if (s.catalog.requestId === own.requestId) {
            sameAttempt(s.catalog, own);
            return ownerCatalog(s);
          }
          revision(s.catalog.revision, payload.expectedRevision);
          if (
            typeof payload.expectedCatalogFingerprint !== 'string' ||
            payload.expectedCatalogFingerprint !== catalogHash(s.catalog, s.retiredCatalogItems)
          )
            fail(
              'REGISTER_CATALOG_CHANGED',
              'Items or categories changed. Open the latest inventory before saving.',
              409
            );
          const raw = payload.category;
          if (!object(raw) || Object.keys(raw).some(key => !['id', 'name'].includes(key)))
            fail('REGISTER_INVALID_RETAIL_CATEGORY', 'Enter a category name.');
          const id = uuid(raw.id, 'store category ID'),
            name = text(raw.name, 'a category name', 40, true),
            previous = s.catalog.retailCategories || [],
            retailCategories = normalizeRetailCategories(
              previous.some(category => category.id === id)
                ? previous.map(category => (category.id === id ? { id, name } : category))
                : [...previous, { id, name }]
            );
          s.catalog = {
            ...s.catalog,
            revision: s.catalog.revision + 1,
            retailCategories,
            ...own,
            updatedAt: now(),
          };
          return ownerCatalog(s);
        });
      });
    },

    lookupStockAdjustment(requestId, previewToken) {
      const record = Object.values(storage.read().stockAdjustments).find(
        move =>
          move.auditVersion === 1 && move.requestId === uuid(requestId) && move.previewToken === previewToken
      );
      return record ? copy(record) : null;
    },

    async adjustInventoryStock(payload, session) {
      return runCatalogWrite(payload, session, {}, () => {
        const own = attempt(payload, 'stock-adjustment');
        return storage.update(state => {
          catalogAuthorizationNow(session);
          if (state.catalogRetirements?.[own.requestId])
            fail(
              'REGISTER_REQUEST_CONFLICT',
              'This request belongs to an earlier item retirement or restoration. Use a new request for this change.',
              409
            );
          const previous = priorStockRequest(state, own);
          if (previous) return copy(previous);
          const item = catalogItemById(state, uuid(payload.itemId, 'stock item ID'));
          if (
            typeof payload.expectedItemFingerprint !== 'string' ||
            payload.expectedItemFingerprint !== stockItemFingerprint(item)
          )
            fail(
              'REGISTER_STOCK_CHANGED',
              'This item or its stock count changed. Review the latest count before saving your adjustment.',
              409
            );
          const checked = previewStockAdjustment(item, payload);
          uuid(payload.previewToken, 'stock review ID');
          const at = now();
          catalogStockTarget(state, item.id).stockQuantity = checked.afterQuantity;
          return copy(
            recordStockCount(
              state,
              {
                itemId: item.id,
                previousQuantity: checked.beforeQuantity,
                quantity: checked.afterQuantity,
                kind: 'stock_count',
                operation: checked.mode,
                reason: checked.reason,
                previewToken: payload.previewToken,
              },
              own,
              session,
              at
            )
          );
        });
      });
    },

    async createCart(payload, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, () => {
        const own = attempt(payload, 'new-cart');
        return storage.update(s => {
          const old = Object.values(s.carts).find(c => c.requestId === own.requestId);
          if (old) {
            visibleCart(old);
            sameAttempt(old, own);
            return pricedCart(s, old);
          }
          const id = randomUUID(),
            cart = {
              id,
              ...stationFields(),
              status: 'open',
              revision: 0,
              createdAt: now(),
              updatedAt: now(),
              catalogRevision: s.catalog.revision,
              taxRevision: s.settings.revision,
              lines: [],
              requests: [],
              ...own,
            };
          s.carts[id] = cart;
          return pricedCart(s, cart);
        });
      });
    },

    async transferUnpaidCart(id, payload, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, scopedSession => {
        const own = attempt(payload, 'cart-transfer:' + id);
        return storage.update(async s => {
          const cart = selectedCart(s, id, own);
          editable(cart);
          const previous = (cart.requests || []).find(record => record.requestId === own.requestId);
          if (previous) {
            visibleCart(cart);
            sameAttempt(previous, own);
            return pricedCart(s, cart);
          }
          revision(cart.revision, payload.expectedRevision);
          for (const shipmentId of new Set(
            cart.lines
              .filter(line => line.shipping && !line.shipping.manual)
              .map(line => line.shipping.shipmentId)
          )) {
            const job = await verifyShipment(shipmentId);
            if (!job || job.status !== 'prepared')
              fail(
                'REGISTER_CART_PAYMENT_STARTED',
                'This prepared shipment is no longer available for moving. Check its saved status first.',
                409
              );
            if ((job.stationId || PRIMARY_STATION_ID) !== currentStation().stationId)
              fail(
                'REGISTER_CART_SHIPPING_OTHER_STATION',
                'This shipment was prepared at another register. Finish its payment and labels at that register.',
                409
              );
          }
          if (
            cart.lines.some(
              line =>
                (line.shipping && s.fulfillments[line.shipping.shipmentId]) ||
                (line.sourceType &&
                  Object.values(s.sales).some(sale =>
                    sale.lines.some(
                      original =>
                        original.sourceType === line.sourceType && original.sourceId === line.sourceId
                    )
                  ))
            )
          )
            fail(
              'REGISTER_CART_PAYMENT_STARTED',
              'A saved payment already uses this shipment or charge. Open its receipt before moving this sale.',
              409
            );
          const audit = await permissionAudit(
              scopedSession,
              cart.stationId && cart.stationId !== currentStation().stationId ? 'cash_management' : 'counter'
            ),
            fromStationId = cart.stationId || null,
            fromStationName = cart.stationName || 'Before register setup';
          Object.assign(cart, stationFields());
          cart.transfers = [
            ...(cart.transfers || []),
            { at: now(), fromStationId, fromStationName, ...stationFields(), ...audit, ...own },
          ];
          if (cart.transfers.length > 100)
            fail(
              'REGISTER_CART_TRANSFER_LIMIT',
              'This sale has been moved too many times. Review it before continuing.',
              409
            );
          cart.requests = [...(cart.requests || []), own].slice(-200);
          cart.revision++;
          cart.updatedAt = now();
          return pricedCart(s, cart);
        });
      });
    },

    async addItem(id, payload, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, () => {
        const own = attempt(payload, 'add-item:' + id);
        return storage.update(s => {
          const cart = findCart(s, id, own);
          return act(s, cart, own, payload, () => {
            const item = findItem(s, uuid(payload.itemId, 'item ID'));
            if (payload.scan !== undefined) {
              const scan = payload.scan,
                lookup = identifierLookup(s),
                row = object(scan) ? lookup?.codes.find(row => row.code === scan.code) : null;
              if (
                !object(scan) ||
                Object.keys(scan).some(
                  key => !['code', 'resolutionFingerprint', 'unitsPerScan'].includes(key)
                ) ||
                !row ||
                row.itemId !== item.id ||
                row.resolutionFingerprint !== scan.resolutionFingerprint ||
                row.unitsPerScan !== scan.unitsPerScan ||
                payload.quantity !== row.unitsPerScan
              )
                fail(
                  'REGISTER_BARCODE_REVIEW_REQUIRED',
                  'This barcode or its case quantity changed. Remove this queued scan, refresh the item list and scan it again.',
                  409
                );
            } else if (payload.barcode !== undefined && s.catalogIdentifierEvents !== undefined)
              fail(
                'REGISTER_BARCODE_REVIEW_REQUIRED',
                'Refresh the item list before scanning this barcode.',
                409
              );
            cart.lines.push({
              id: randomUUID(),
              itemId: item.id,
              name: item.name,
              category: item.category,
              unitPriceCents: item.unitPriceCents,
              quantity: quantity(payload.quantity ?? 1),
            });
          });
        });
      });
    },

    async changeLine(id, lineId, payload, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, () => {
        const own = attempt(payload, 'line:' + id + ':' + lineId);
        return storage.update(s => {
          const cart = findCart(s, id, own);
          return act(s, cart, own, payload, () => {
            const line = selectedLine(cart, lineId);
            if (!line) fail('REGISTER_LINE_NOT_FOUND', 'This sale item was not found.', 404);
            if (line.sourceType && payload.quantity !== 0)
              fail(
                'REGISTER_SOURCE_LINE_LOCKED',
                'A service charge has one fixed quantity. Remove it and choose its current charge instead.',
                409
              );
            if (line.shipping)
              fail(
                'REGISTER_SHIPPING_LINE_LOCKED',
                'Remove or review this shipment as a whole, including its packing.',
                409
              );
            const q = quantity(payload.quantity, true);
            if (q) line.quantity = q;
            else cart.lines = cart.lines.filter(l => l !== line);
          });
        });
      });
    },

    async discountLine(id, lineId, payload, session) {
      const permission = 'discounts';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        const own = attempt(payload, 'discount:' + id + ':' + lineId);
        return storage.update(async s => {
          const audit = await permissionAudit(scopedSession, permission),
            cart = findCart(s, id, own);
          return act(s, cart, own, payload, () => {
            const line = selectedLine(cart, lineId);
            if (!line) fail('REGISTER_LINE_NOT_FOUND', 'This sale item was not found.', 404);
            if (line.shipping || line.sourceType || line.category === 'postage')
              fail(
                'REGISTER_DISCOUNT_NOT_ALLOWED',
                'Shipping, its packing and linked service charges keep their exact required payment. A manager can discount a separate product or service.',
                409
              );
            const item = line.itemId ? findItem(s, line.itemId) : null,
              price = item ? item.unitPriceCents : line.unitPriceCents;
            if (item?.category === 'postage')
              fail(
                'REGISTER_DISCOUNT_NOT_ALLOWED',
                'Postage keeps its required payment. Choose a separate product or service.',
                409
              );
            const snapshotKeys = [
                'expectedOriginalUnitPriceCents',
                'expectedCatalogRevision',
                'expectedTaxRevision',
              ],
              reviewed =
                payload.percentBasisPoints !== undefined ||
                snapshotKeys.some(key => payload[key] !== undefined);
            if (
              reviewed &&
              (snapshotKeys.some(key => !Number.isSafeInteger(payload[key])) ||
                payload.expectedOriginalUnitPriceCents !== price ||
                payload.expectedCatalogRevision !== s.catalog.revision ||
                payload.expectedTaxRevision !== s.settings.revision ||
                cart.catalogRevision !== s.catalog.revision ||
                cart.taxRevision !== s.settings.revision)
            )
              fail(
                'REGISTER_DISCOUNT_REVIEW_REQUIRED',
                'Item prices or tax changed. Review the latest sale before applying this discount.',
                409
              );
            let amount;
            try {
              amount = calculateUnitDiscount({
                originalUnitPriceCents: price,
                unitDiscountCents: payload.unitDiscountCents,
                percentBasisPoints: payload.percentBasisPoints,
              });
            } catch (error) {
              if (error?.name === 'RegisterDiscountError') fail(error.code, error.message);
              throw error;
            }
            const approval = consumeApproval(
              s,
              { action: 'discount', sourceId: id, lineId, actionPayload: payload },
              scopedSession,
              { resultId: cart.id }
            );
            const reason = text(payload.reason, 'discount reason', 300, true);
            if (amount)
              line.discount = {
                unitDiscountCents: amount,
                reason,
                approvedAt: now(),
                authorization: approval
                  ? 'named_approval'
                  : scopedSession?.businessPolicyNow?.()
                    ? 'employee_permission'
                    : 'manager',
                ...(approval ? { approvalId: approval.id, approver: copy(approval.approver) } : {}),
                ...audit,
              };
            else delete line.discount;
          });
        });
      });
    },

    async addService(id, payload, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, () => {
        const own = attempt(payload, 'service:' + id);
        return storage.update(s => {
          const cart = findCart(s, id, own);
          return act(s, cart, own, payload, () => {
            if (payload.taxCategory !== undefined && payload.taxCategory !== 'services')
              fail(
                'REGISTER_INVALID_CATEGORY',
                'Manual service charges use the manager’s service tax setting.'
              );
            cart.lines.push({
              id: randomUUID(),
              name: text(payload.name, 'service description', 100, true),
              category: 'services',
              unitPriceCents: money(payload.amountCents, 'service charge'),
              quantity: 1,
            });
          });
        });
      });
    },

    async reviewCart(id, payload, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, () => {
        const own = attempt(payload, 'review:' + id);
        return storage.update(s => {
          const cart = findCart(s, id, own);
          return act(s, cart, own, payload, () => {});
        });
      });
    },

    async cancelCart(id, payload, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, () => {
        const own = attempt(payload, 'cancel:' + id);
        return storage.update(s => {
          const cart = findCart(s, id, own);
          return act(s, cart, own, payload, () => {
            if (cart.handoffPending) cart.handoffPending = false;
            cart.status = 'cancelled';
          });
        });
      });
    },

    async addShipping(id, payload, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, scopedSession => {
        const own = attempt(payload, 'shipping:' + id);

        return storage.update(async s => {
          const cart = findCart(s, id, own),
            previous = (cart.requests || []).find(r => r.requestId === own.requestId);

          if (previous) {
            sameAttempt(previous, own);
            return pricedCart(s, cart);
          }

          editable(cart);
          revision(cart.revision, payload.expectedRevision);

          const q = await verifyQuote(payload, scopedSession),
            job = await verifyShipment(uuid(payload.shipmentId, 'shipment ID'));

          if (
            !job ||
            job.status !== 'prepared' ||
            job.quoteId !== q.quote.id ||
            job.customerTotalCents !== q.totalCents
          )
            fail(
              'REGISTER_SHIPPING_NOT_PREPARED',
              'Check this exact shipment before adding it to the sale.',
              409
            );

          if ((job.stationId || PRIMARY_STATION_ID) !== currentStation().stationId)
            fail(
              'REGISTER_CART_SHIPPING_OTHER_STATION',
              'This shipment was prepared at another register. Finish its payment and labels there.',
              409
            );

          if (Object.values(s.fulfillments).some(f => f.quoteId === q.quote.id))
            fail(
              'REGISTER_SHIPPING_ALREADY_PAID',
              'This shipping quote already belongs to a saved payment. Open that receipt.',
              409
            );

          return act(s, cart, own, payload, () => {
            const keepOthers = payload.keepOtherShipments === true;
            if (keepOthers) {
              cart.lines = cart.lines.filter(line => line.shipping?.shipmentId !== job.id);
              const existingIds = new Set(
                cart.lines.filter(line => line.shipping).map(line => line.shipping.shipmentId)
              );
              if (existingIds.size >= MAX_CART_SHIPMENTS)
                fail(
                  'REGISTER_CART_SHIPPING_LIMIT',
                  `A single sale can hold up to ${MAX_CART_SHIPMENTS} shipments. Complete payment on this sale before adding more.`,
                  409
                );
            } else {
              cart.lines = cart.lines.filter(line => !line.shipping);
            }

            const shipping = {
              quoteId: q.quote.id,
              shipmentId: job.id,
              shipmentFingerprint: shippingFingerprint(job.shipment),
              packingFingerprint: packingFingerprint(q.packing.lines),
              customerTotalCents: q.totalCents,
              expiresAt: q.expiresAt,
              packingLines: q.packing.lines.map(({ itemId, quantity }) => ({ itemId, quantity })),
              packingCatalogRevision: q.packing.catalogRevision,
            };

            cart.lines.push({
              id: randomUUID(),
              name: `${q.quote.carrier.toUpperCase()} ${q.quote.serviceName}`,
              category: 'postage',
              unitPriceCents: q.quote.totalCents,
              quantity: 1,
              shipping,
              shippingPart: 'postage',
            });

            for (const line of q.packing.lines)
              cart.lines.push({
                id: randomUUID(),
                name: line.name,
                category: 'packing',
                unitPriceCents: line.unitPriceCents,
                quantity: line.quantity,
                shipping,
                shippingPart: 'packing',
                packingItemId: line.itemId,
                ...(line.inventoryItemId
                  ? { packingStockItemId: uuid(line.inventoryItemId, 'packing stock item ID') }
                  : {}),
              });
          });
        });
      });
    },

    async addManualShipping(id, payload, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, () => {
        const own = attempt(payload, 'manual-shipping:' + id);

        return storage.update(async s => {
          const cart = findCart(s, id, own);
          assertManualCart(cart);
          const previous = (cart.requests || []).find(r => r.requestId === own.requestId);
          if (previous) {
            sameAttempt(previous, own);
            return pricedCart(s, cart);
          }

          editable(cart);
          revision(cart.revision, payload.expectedRevision);
          const q = await manualQuote(payload),
            manualId =
              payload.manualId === undefined ? randomUUID() : uuid(payload.manualId, 'manual shipment ID');
          if (
            s.fulfillments[manualId] ||
            paidManualMatches(s, undefined, { shipmentFingerprint: q.shipmentFingerprint }).length
          )
            fail(
              'REGISTER_MANUAL_SHIPPING_ALREADY_PAID',
              'Payment for this unfinished carrier website shipment is already saved. Open its register receipt and ask a manager to reconcile or refund it before collecting payment again.',
              409
            );

          return act(s, cart, own, payload, () => {
            const keepOthers = payload.keepOtherShipments === true;
            if (keepOthers) {
              cart.lines = cart.lines.filter(line => line.shipping?.shipmentId !== manualId);
              const existingIds = new Set(
                cart.lines.filter(line => line.shipping).map(line => line.shipping.shipmentId)
              );
              if (existingIds.size >= MAX_CART_SHIPMENTS)
                fail(
                  'REGISTER_CART_SHIPPING_LIMIT',
                  `A single sale can hold up to ${MAX_CART_SHIPMENTS} shipments. Complete payment on this sale before adding more.`,
                  409
                );
            } else {
              cart.lines = cart.lines.filter(line => !line.shipping);
            }

            const shipping = {
              manual: true,
              manualId,
              shipmentId: manualId,
              quoteId: manualId,
              carrier: q.carrier,
              serviceName: q.serviceName,
              carrierCostCents: q.carrierCostCents,
              shipmentFingerprint: q.shipmentFingerprint,
              packingFingerprint: packingFingerprint(q.packing.lines),
              customerTotalCents: q.totalCents,
              canonicalFingerprint: q.canonicalFingerprint,
              rawShipment: q.rawShipment,
              packingLines: q.packing.lines.map(({ itemId, quantity }) => ({ itemId, quantity })),
              packingCatalogRevision: q.packing.catalogRevision,
            };

            cart.lines.push({
              id: randomUUID(),
              name: `${q.carrier.toUpperCase()} ${q.serviceName} · carrier website`,
              category: 'postage',
              unitPriceCents: q.shippingCustomerTotalCents,
              quantity: 1,
              shipping,
              shippingPart: 'postage',
              sourceVerification: 'staff_carrier_website',
            });

            for (const line of q.packing.lines)
              cart.lines.push({
                id: randomUUID(),
                name: line.name,
                category: 'packing',
                unitPriceCents: line.unitPriceCents,
                quantity: line.quantity,
                shipping,
                shippingPart: 'packing',
                packingItemId: line.itemId,
                sourceVerification: 'staff_carrier_website',
                ...(line.inventoryItemId
                  ? { packingStockItemId: uuid(line.inventoryItemId, 'packing stock item ID') }
                  : {}),
              });
          });
        });
      });
    },

    async verifyPaidManualShipment(payload) {
      if (!UUID.test(payload.saleId || ''))
        fail(
          'REGISTER_PAID_SALE_REQUIRED',
          'Complete payment for this carrier website shipment in the ShipSimple register first.',
          409
        );

      const s = storage.read(),
        sale = findSale(s, payload.saleId),
        q = await manualQuote({ ...payload, allBoxesConfirmed: true }),
        groups = [
          ...new Map(
            sale.lines
              .filter(line => line.shipping?.manual)
              .map(line => [line.shipping.manualId, line.shipping])
          ).values(),
        ],
        matches = groups.filter(group => group.canonicalFingerprint === q.canonicalFingerprint);

      if (matches.length !== 1)
        fail(
          'REGISTER_PAID_SALE_REQUIRED',
          'Complete payment for this exact carrier website shipment in the ShipSimple register first.',
          409
        );

      const group = matches[0],
        lines = sale.lines.filter(line => line.shipping?.manualId === group.manualId),
        refunds = Object.values(s.refunds)
          .filter(r => r.saleId === sale.id)
          .flatMap(r => r.lines);

      if (
        lines.reduce((n, line) => n + line.subtotalCents, 0) !== q.totalCents ||
        refunds.some(line => lines.some(original => original.id === line.lineId))
      )
        fail(
          'REGISTER_SHIPPING_PAYMENT_REFUNDED',
          'This carrier website shipping payment was refunded or changed.',
          409
        );

      return {
        saleId: sale.id,
        receiptNumber: sale.receiptNumber,
        manualId: group.manualId,
        shippingSubtotalCents: q.totalCents,
        paymentSource: 'shipsimple_register',
      };
    },

    async findManualShippingPayment(payload) {
      const q = await manualQuote(payload),
        s = storage.read(),
        matches = paidManualMatches(s, q.canonicalFingerprint);
      if (matches.length > 1)
        fail(
          'REGISTER_MANUAL_PAYMENT_REVIEW_REQUIRED',
          'More than one saved payment matches this unfinished website shipment. A manager must check Saved sales. Do not collect payment again.',
          409
        );
      if (matches[0]) return matches[0];
      const pending = paidManualMatches(s, undefined, { shipmentFingerprint: q.shipmentFingerprint });
      if (pending.length > 1)
        fail(
          'REGISTER_MANUAL_PAYMENT_REVIEW_REQUIRED',
          'More than one saved payment matches this unfinished website shipment. A manager must check Saved sales. Do not collect payment again.',
          409
        );
      return pending[0] ? { ...pending[0], paid: false, requiresReview: true } : { paid: false };
    },
    manualShippingPayment(manualId) {
      const s = storage.read(),
        f = s.fulfillments[uuid(manualId, 'manual shipping ID')];
      if (!f?.manual) return { paid: false };
      const sale = s.sales[f.saleId];
      assertManualCart(sale || {});
      const lines = sale?.lines.filter(l => l.shipping?.manualId === manualId) || [],
        refunded = Object.values(s.refunds)
          .filter(r => r.saleId === f.saleId)
          .flatMap(r => r.lines);
      return {
        paid:
          !!sale &&
          lines.length > 0 &&
          !refunded.some(line => lines.some(original => original.id === line.lineId)),
        saleId: f.saleId,
        receiptNumber: sale?.receiptNumber || '',
        manualId,
        shippingSubtotalCents: f.customerTotalCents,
        fulfillmentStatus: f.status,
      };
    },

    paidManualContinuation(saleId, manualId, session) {
      return runRegisterOperation(session, { write: false }, () => {
        return paidManualContinuation(storage.read(), saleId, manualId);
      });
    },
    async reserveManualContinuation(saleId, manualId, session) {
      const permission = 'counter';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        return storage.update(async state => {
          await permissionAudit(scopedSession, permission);
          const proof = paidManualContinuation(state, saleId, manualId),
            fulfillment = state.fulfillments[proof.manualId];
          if (activeCardRefund(state.carts[state.sales[proof.saleId]?.cartId]))
            fail(
              'REGISTER_SQUARE_REFUND_ACTIVE',
              'Check the pending card refund before finishing this carrier label.',
              409
            );
          if (fulfillment.status === 'reserved' && fulfillment.fulfilledJobId === proof.manualId)
            return proof;
          if (fulfillment.status !== 'completed') fulfillment.status = 'reserved';
          fulfillment.fulfilledJobId = proof.manualId;
          fulfillment.updatedAt = now();
          return proof;
        });
      });
    },
    async finishManualContinuation(saleId, manualId, session, options = {}) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, scopedSession => {
        const { cancelled = false } = options;
        return storage.update(async state => {
          await permissionAudit(scopedSession, cancelled ? 'cash_management' : 'counter');
          const proof = paidManualContinuation(state, saleId, manualId),
            fulfillment = state.fulfillments[proof.manualId];
          if (activeCardRefund(state.carts[state.sales[proof.saleId]?.cartId]))
            fail(
              'REGISTER_SQUARE_REFUND_ACTIVE',
              'Check the pending card refund before finishing this carrier label.',
              409
            );
          if (fulfillment.fulfilledJobId !== proof.manualId)
            fail(
              'REGISTER_PAID_SALE_REQUIRED',
              'This guided shipment needs its original payment reservation.',
              409
            );
          const target = cancelled ? 'paid' : 'completed';
          if (fulfillment.status === target) return proof;
          fulfillment.status = target;
          fulfillment.updatedAt = now();
          return proof;
        });
      });
    },

    async reservePaidManualShipment(recordId, proof) {
      return storage.update(s => {
        const f = s.fulfillments[proof.manualId];
        if (activeCardRefund(s.carts[s.sales[proof.saleId]?.cartId]))
          fail(
            'REGISTER_SQUARE_REFUND_ACTIVE',
            'Check the pending card refund before finishing this carrier label.',
            409
          );
        if (
          !f ||
          f.saleId !== proof.saleId ||
          !f.manual ||
          !['paid', 'reserved', 'completed'].includes(f.status) ||
          (f.fulfilledJobId && f.fulfilledJobId !== recordId)
        )
          fail(
            'REGISTER_MANUAL_SHIPPING_ALREADY_USED',
            'This paid website shipment is already linked to another completed record.',
            409
          );
        f.status = f.status === 'completed' ? 'completed' : 'reserved';
        f.fulfilledJobId = uuid(recordId, 'shipment record ID');
        f.updatedAt = now();
        return copy(f);
      });
    },

    async completePaidManualShipment(recordId, proof) {
      return storage.update(s => {
        const f = s.fulfillments[proof.manualId];
        if (!f || f.fulfilledJobId !== recordId || f.saleId !== proof.saleId)
          fail(
            'REGISTER_PAID_SALE_REQUIRED',
            'This completed shipment is not linked to its saved register payment.',
            409
          );
        f.status = 'completed';
        f.updatedAt = now();
        return copy(f);
      });
    },

    async addSource(id, payload, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, scopedSession => {
        const own = attempt(payload, 'source:' + id);

        return storage.update(async s => {
          const cart = findCart(s, id, own),
            previous = (cart.requests || []).find(r => r.requestId === own.requestId);

          if (previous) {
            sameAttempt(previous, own);
            return pricedCart(s, cart);
          }

          editable(cart);
          revision(cart.revision, payload.expectedRevision);
          scopedSession?.mailSourceCartCheckNow?.(cart);

          const source = await resolveSource({ sourceType: payload.sourceType, sourceId: payload.sourceId });

          if (
            !source ||
            !REGISTER_SOURCE_TYPES.includes(source.sourceType) ||
            source.sourceType !== payload.sourceType ||
            source.sourceId !== payload.sourceId ||
            !UUID.test(source.sourceId) ||
            source.taxCategory !== 'services'
          )
            fail('REGISTER_INVALID_SOURCE', 'This service charge could not be confirmed.');

          money(source.amountCents, 'service charge');
          const sourceTax = sourceTaxSnapshot(source),
            sourceInvoiceId =
              source.invoiceId === undefined ? undefined : uuid(source.invoiceId, 'invoice ID');
          if (sourceInvoiceId && source.sourceType !== 'customer-accounts')
            fail('REGISTER_INVALID_SOURCE', 'This service charge has an unsupported invoice group.');
          if (
            source.invoiceFingerprint !== undefined &&
            (!sourceInvoiceId || !/^[a-f0-9]{64}$/.test(source.invoiceFingerprint))
          )
            fail(
              'REGISTER_INVALID_SOURCE',
              'This invoice charge has an invalid stock reservation reference.'
            );
          assertInvoiceReservation(s, source);

          if (
            Object.values(s.sales).some(sale =>
              sale.lines.some(
                line => line.sourceType === source.sourceType && line.sourceId === source.sourceId
              )
            )
          )
            fail(
              'REGISTER_SOURCE_ALREADY_PAID',
              'This service charge already has a saved receipt. Open that receipt.',
              409
            );

          return act(s, cart, own, payload, () => {
            cart.lines = cart.lines.filter(
              line =>
                !(
                  line.sourceType === source.sourceType &&
                  (line.sourceId === source.sourceId ||
                    (sourceInvoiceId && line.sourceInvoiceId === sourceInvoiceId))
                )
            );

            cart.lines.push({
              id: randomUUID(),
              name: text(source.name, 'service charge description', 100, true),
              category: 'services',
              unitPriceCents: source.amountCents,
              quantity: 1,
              sourceType: source.sourceType,
              sourceId: source.sourceId,
              sourceRevision: source.revision,
              ...(sourceTax ? { sourceTax } : {}),
              ...(sourceInvoiceId ? { sourceInvoiceId } : {}),
              ...(source.invoiceFingerprint ? { sourceInvoiceFingerprint: source.invoiceFingerprint } : {}),
            });
          });
        });
      });
    },

    verifyPaidSource(payload) {
      return paidSourceFromSnapshot(storage.read(), payload);
    },
    verifyPaidSources(payloads) {
      if (!Array.isArray(payloads) || payloads.length > 10000)
        fail('REGISTER_INVALID_SOURCE', 'Choose up to 10,000 saved service sources.');
      const snapshot = storage.read();
      return payloads.map(payload => {
        try {
          return paidSourceFromSnapshot(snapshot, payload);
        } catch (error) {
          if (error instanceof RegisterError) return null;
          throw error;
        }
      });
    },

    sourcePayment({ sourceType, sourceId }) {
      if (!REGISTER_SOURCE_TYPES.includes(sourceType))
        fail('REGISTER_INVALID_SOURCE', 'Choose a supported local service charge.');
      sourceId = uuid(sourceId, 'service charge ID');
      const s = storage.read(),
        matches = [];
      for (const sale of Object.values(s.sales)) {
        const lines = sale.lines.filter(line => line.sourceType === sourceType && line.sourceId === sourceId);
        if (sale.status !== 'paid' || !lines.length) continue;
        if (lines.length !== 1)
          fail(
            'REGISTER_SOURCE_PAYMENT_REVIEW_REQUIRED',
            'This service charge has an unclear saved payment. A manager must review Saved sales before collecting payment again.',
            409
          );
        const refunded = Object.values(s.refunds)
          .filter(refund => refund.saleId === sale.id)
          .flatMap(refund => refund.lines)
          .some(line => line.lineId === lines[0].id);
        matches.push({
          paid: !refunded,
          ...(refunded ? { requiresReview: true } : {}),
          saleId: sale.id,
          receiptNumber: sale.receiptNumber,
        });
      }
      if (matches.length > 1)
        fail(
          'REGISTER_SOURCE_PAYMENT_REVIEW_REQUIRED',
          'This service charge has more than one saved payment. A manager must review Saved sales before collecting payment again.',
          409
        );
      return matches[0] || { paid: false };
    },

    shippingPayment(job) {
      const s = storage.read(),
        f = s.fulfillments[job.id];
      if (!f) return { paid: false };
      try {
        const { sale } = evidence(s, job, f.saleId);
        return {
          paid: true,
          saleId: sale.id,
          receiptNumber: sale.receiptNumber,
          shippingSubtotalCents: job.customerTotalCents,
          paymentSource: 'shipsimple_register',
          fulfillmentStatus: f.status,
        };
      } catch {
        return { paid: false, saleId: f.saleId, fulfillmentStatus: f.status };
      }
    },

    async removeShipping(id, payload, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, () => {
        const own = attempt(payload, 'remove-shipping:' + id);
        return storage.update(s => {
          const cart = findCart(s, id, own);
          return act(s, cart, own, payload, () => {
            const shipmentId = uuid(payload.shipmentId, 'shipment ID');
            cart.lines = cart.lines.filter(l => l.shipping?.shipmentId !== shipmentId);
          });
        });
      });
    },

    lookupInvoiceStock({ invoiceId }) {
      return invoiceStockProof(storage.read(), uuid(invoiceId, 'invoice ID'));
    },

    lookupInventoryReceipt({ receiptId }) {
      const record = storage.read().inventoryReceipts?.[uuid(receiptId, 'delivery ID')];
      return record ? copy(record) : null;
    },
    async receiveInventory(payload, session) {
      const permission = 'inventory_receive';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        const binding = normalizeInventoryReceipt(payload),
          own = attempt({ requestId: payload.requestId, ...binding }, 'inventory-receive');
        return storage.update(async s => {
          await permissionAudit(scopedSession, permission);
          inventoryAuthorizationNow(scopedSession);
          const prior = priorFinancial(s, own),
            known = s.inventoryReceipts?.[binding.receiptId];
          if (prior || known) {
            if (!known || !inventoryBindingMatches(known, binding))
              fail(
                'REGISTER_INVENTORY_RECEIPT_CHANGED',
                'This delivery ID already has different counted quantities or costs. Open its saved delivery before trying again.',
                409
              );
            return copy(known);
          }
          for (const line of binding.items) {
            const item = s.catalog.items.find(row => row.id === line.itemId);
            if (!item?.trackStock || !['products', 'packing'].includes(item.category))
              fail(
                'REGISTER_INVENTORY_ITEM_CHANGED',
                'A counted product is no longer tracked stock. Keep this pending delivery and ask the owner to review the catalog.',
                409
              );
            if (item.stockQuantity + line.quantity > 1000000)
              fail(
                'REGISTER_INVALID_QUANTITY',
                'The counted delivery exceeds the maximum saved stock quantity. Ask the owner to review it.',
                409
              );
          }
          const at = now(),
            stockAdjustmentIds = [];
          for (const line of binding.items)
            if (line.quantity)
              stockAdjustmentIds.push(
                stock(s, line.itemId, line.quantity, 'purchase_receipt', binding.receiptId, at)
              );
          if (stockAdjustmentIds.length) s.catalog.revision++;
          const record = {
            id: binding.receiptId,
            ...binding,
            status: 'posted',
            createdAt: at,
            stockAdjustmentIds,
            totalAcceptedCostCents: binding.items.reduce(
              (n, line) => add(n, mul(line.quantity, line.unitCostCents)),
              0
            ),
            ...withActor(scopedSession),
            ...own,
          };
          s.inventoryReceipts ??= {};
          s.inventoryReceipts[record.id] = record;
          return copy(record);
        });
      });
    },
    async cancelInventoryReceipt(payload, session) {
      const permission = 'inventory_receive';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        const binding = normalizeInventoryReceipt(payload),
          reason = text(payload.reason, 'delivery cancellation reason', 300, true),
          own = attempt({ requestId: payload.requestId, ...binding, reason }, 'inventory-receive-cancel');
        return storage.update(async s => {
          await permissionAudit(scopedSession, permission);
          inventoryAuthorizationNow(scopedSession);
          const prior = priorFinancial(s, own),
            known = s.inventoryReceipts?.[binding.receiptId];
          if (prior || known) {
            if (!known || !inventoryBindingMatches(known, binding))
              fail(
                'REGISTER_INVENTORY_RECEIPT_CHANGED',
                'This pending delivery does not match its original counted quantities.',
                409
              );
            return copy(known);
          }
          const record = {
            id: binding.receiptId,
            ...binding,
            status: 'cancelled',
            createdAt: now(),
            stockAdjustmentIds: [],
            totalAcceptedCostCents: 0,
            reason,
            ...withActor(scopedSession),
            ...own,
          };
          s.inventoryReceipts ??= {};
          s.inventoryReceipts[record.id] = record;
          return copy(record);
        });
      });
    },
    async reserveInvoiceStock(payload, session) {
      const binding = invoiceStockInput(payload);
      if (!Number.isSafeInteger(payload.expectedCatalogRevision) || payload.expectedCatalogRevision < 0)
        fail('REGISTER_INVALID_INVOICE_STOCK', 'This invoice needs its original catalog revision.');
      const own = attempt(
        {
          requestId: payload.requestId,
          ...binding,
          expectedCatalogRevision: payload.expectedCatalogRevision,
        },
        'invoice-stock-reserve'
      );
      return storage.update(async s => {
        const prior = priorFinancial(s, own),
          reserved = s.invoiceStockReservations?.[binding.invoiceId],
          released = s.invoiceStockReleases?.[binding.invoiceId];
        if (prior || reserved || released) {
          const known = reserved || released;
          if (!known || !sameStockBinding(known, binding))
            fail(
              'REGISTER_INVOICE_STOCK_CHANGED',
              'This invoice ID already has different saved stock details. Keep its original record and ask a manager to review it.',
              409
            );
          return invoiceStockProof(s, binding.invoiceId);
        }
        if (binding.items.length && s.catalog.revision !== payload.expectedCatalogRevision)
          fail(
            'REGISTER_INVOICE_CATALOG_CHANGED',
            'Catalog details changed before this invoice’s stock was reserved. Reopen the invoice and review its recovery options.',
            409
          );
        for (const line of binding.items) {
          const item = findItem(s, line.itemId);
          if (item.unitPriceCents !== line.unitPriceCents || item.trackStock !== line.trackStock)
            fail(
              'REGISTER_INVOICE_CATALOG_CHANGED',
              'An invoice item’s original price or stock setting changed. Review the invoice before reserving stock.',
              409
            );
          if (line.trackStock && item.stockQuantity < line.quantity)
            fail(
              'REGISTER_INSUFFICIENT_STOCK',
              `There is not enough stock of ${item.name} for this invoice. Nothing was reserved.`,
              409
            );
        }
        const audit = await permissionAudit(session, 'counter'),
          at = now(),
          stockAdjustmentIds = [];
        for (const line of binding.items)
          if (line.trackStock) {
            const id = stock(s, line.itemId, -line.quantity, 'invoice_issue', binding.invoiceId, at);
            if (!id)
              fail(
                'REGISTER_INVOICE_STOCK_CHANGED',
                'This invoice’s tracked stock needs manager review.',
                409
              );
            stockAdjustmentIds.push(id);
          }
        s.invoiceStockReservations ??= {};
        s.invoiceStockReservations[binding.invoiceId] = {
          id: binding.invoiceId,
          ...binding,
          expectedCatalogRevision: payload.expectedCatalogRevision,
          createdAt: at,
          stockAdjustmentIds,
          staff: text(payload.staff, 'invoice staff reference', 100),
          ...audit,
          ...own,
        };
        return invoiceStockProof(s, binding.invoiceId);
      });
    },

    async releaseInvoiceStock(payload, session) {
      const binding = invoiceStockInput(payload),
        reason = text(payload.reason, 'invoice cancellation reason', 300, true),
        own = attempt({ requestId: payload.requestId, ...binding, reason }, 'invoice-stock-release');
      return storage.update(async s => {
        const prior = priorFinancial(s, own),
          reserved = s.invoiceStockReservations?.[binding.invoiceId],
          released = s.invoiceStockReleases?.[binding.invoiceId];
        if (prior || released) {
          const known = reserved || released;
          if (!known || !sameStockBinding(known, binding))
            fail(
              'REGISTER_INVOICE_STOCK_CHANGED',
              'This invoice cancellation does not match its original stock details.',
              409
            );
          return invoiceStockProof(s, binding.invoiceId);
        }
        if (reserved && !sameStockBinding(reserved, binding))
          fail(
            'REGISTER_INVOICE_STOCK_CHANGED',
            'This invoice cancellation does not match its original stock details.',
            409
          );
        if (
          Object.values(s.carts).some(cart =>
            activeCardAttempt(cart)?.frozen.lines.some(line => line.sourceInvoiceId === binding.invoiceId)
          )
        )
          fail(
            'REGISTER_SOURCE_PAYMENT_PENDING',
            'Check the original card payment before cancelling this invoice.',
            409
          );
        if (invoiceUnrefundedCents(s, binding.invoiceId) > 0)
          fail(
            'REGISTER_INVOICE_ALREADY_PAID',
            'This invoice has a saved payment that has not been fully refunded. Review its receipt before cancelling or restoring stock.',
            409
          );
        const audit = await permissionAudit(session, 'catalog'),
          at = now(),
          stockAdjustmentIds = [];
        if (reserved)
          for (const line of reserved.items)
            if (line.trackStock) {
              if (!catalogItemById(s, line.itemId))
                fail(
                  'REGISTER_INVOICE_STOCK_CHANGED',
                  'An original invoice item is missing. Ask a manager to review stock before cancelling.',
                  409
                );
              const id = stock(s, line.itemId, line.quantity, 'invoice_void', binding.invoiceId, at, true);
              if (!id)
                fail(
                  'REGISTER_INVOICE_STOCK_CHANGED',
                  'The original invoice stock could not be restored.',
                  409
                );
              stockAdjustmentIds.push(id);
            }
        s.invoiceStockReleases ??= {};
        s.invoiceStockReleases[binding.invoiceId] = {
          id: binding.invoiceId,
          ...binding,
          createdAt: at,
          stockReserved: !!reserved,
          stockAdjustmentIds,
          reason,
          staff: text(payload.staff, 'invoice staff reference', 100),
          ...audit,
          ...own,
        };
        return invoiceStockProof(s, binding.invoiceId);
      });
    },

    till(filter = {}, session) {
      return runRegisterOperation(session, { write: false }, () => {
        const { shiftId, stationId = 'current' } = filter;
        const s = storage.read(),
          stationFilter = stationSelection(stationId),
          totals = tillTotals(s),
          allowed = shift =>
            stationMatches(shift, stationFilter) || (stationId === 'current' && sameStation(shift)),
          selected = shiftId ? tillProjection(s, shiftId, totals) : tillProjection(s, undefined, totals);
        if (shiftId && (!selected || !allowed(selected)))
          fail('REGISTER_TILL_NOT_FOUND', 'This till shift is not available for the selected register.', 404);
        return {
          stationFilter,
          stations: registerStations(s),
          open: !!activeTill(s),
          current: selected,
          shifts: Object.values(s.tillShifts)
            .filter(allowed)
            .sort((a, b) => b.createdAt - a.createdAt)
            .slice(0, 100)
            .map(shift => {
              const view = tillProjection(s, shift.id, totals);
              return {
                id: view.id,
                ...(view.stationId ? { stationId: view.stationId, stationName: view.stationName } : {}),
                createdAt: view.createdAt,
                status: view.status,
                openingCashCents: view.openingCashCents,
                expectedCashCents: view.expectedCashCents,
                closure: view.closure,
              };
            }),
        };
      });
    },

    async openTill(payload, session) {
      const permission = 'cash_management';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        const own = attempt(payload, 'till-open');
        return storage.update(async s => {
          const previous = priorFinancial(s, own);
          if (previous) return copy(previous);
          requireConfigured(s);
          if (
            currentStation().sharedStore &&
            Object.values(s.tillShifts).some(
              shift =>
                shift.stationId === undefined &&
                !Object.values(s.tillClosures).some(close => close.shiftId === shift.id)
            )
          )
            fail(
              'REGISTER_LEGACY_TILL_OPEN',
              'Close and reconcile the old unassigned till before opening shared register drawers.',
              409
            );
          if (activeTill(s))
            fail(
              'REGISTER_TILL_ALREADY_OPEN',
              'The till is already open. Count and close that shift before opening another.',
              409
            );
          const audit = await permissionAudit(scopedSession, permission),
            id = randomUUID(),
            record = {
              id,
              ...stationFields(),
              createdAt: now(),
              openingCashCents: money(payload.openingCashCents, 'counted starting cash'),
              note: text(payload.note, 'opening cash note', 500),
              ...audit,
              ...own,
            };
          s.tillShifts[id] = record;
          return copy(record);
        });
      });
    },

    async moveCash(payload, session) {
      const permission = 'cash_management';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        const request = attempt(payload, 'till-movement');
        return storage.update(async state => {
          const previous = priorFinancial(state, request);
          if (previous) return copy(previous);

          const shift = activeTill(state);
          if (!shift || shift.id !== uuid(payload.shiftId, 'till shift ID')) {
            fail(
              'REGISTER_TILL_CHANGED',
              'The open till changed. Review the current till before moving cash.',
              409
            );
          }
          if (!['in', 'out'].includes(payload.direction)) {
            fail('REGISTER_INVALID_CASH_MOVEMENT', 'Choose cash added or cash removed.');
          }
          const amountCents = money(payload.amountCents, 'cash amount');
          if (!amountCents) fail('REGISTER_INVALID_CASH_MOVEMENT', 'Enter a cash amount greater than zero.');
          if (
            payload.direction === 'out' &&
            amountCents > tillProjection(state, shift.id).expectedCashCents
          ) {
            fail(
              'REGISTER_TILL_CASH_SHORT',
              'The cash removal exceeds the recorded cash in this till. Count and reconcile the till first.',
              409
            );
          }

          const audit = await permissionAudit(scopedSession, permission);
          const movement = {
            id: randomUUID(),
            ...stationFields(),
            shiftId: shift.id,
            direction: payload.direction,
            amountCents,
            reason: text(payload.reason, 'cash movement reason', 300, true),
            createdAt: now(),
            ...audit,
            ...request,
          };
          state.cashMovements[movement.id] = movement;
          return copy(movement);
        });
      });
    },

    async closeTill(payload, session) {
      const permission = 'cash_management';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        const own = attempt(payload, 'till-close');
        return storage.update(async s => {
          const previous = priorFinancial(s, own);
          if (previous) return copy(previous);
          const shift = activeTill(s);
          if (!shift || shift.id !== uuid(payload.shiftId, 'till shift ID'))
            fail(
              'REGISTER_TILL_CHANGED',
              'The open till changed. Review it before saving the closing count.',
              409
            );
          const audit = await permissionAudit(scopedSession, permission),
            view = tillProjection(s, shift.id),
            countedCashCents = money(payload.countedCashCents, 'closing cash count'),
            id = randomUUID(),
            record = {
              id,
              ...stationFields(),
              shiftId: shift.id,
              createdAt: now(),
              countedCashCents,
              expectedCashCents: view.expectedCashCents,
              differenceCents: countedCashCents - view.expectedCashCents,
              note: text(payload.note, 'closing count note', 500),
              totals: view.totals,
              ...audit,
              ...own,
            };
          s.tillClosures[id] = record;
          return copy(record);
        });
      });
    },

    async pay(id, payload, session) {
      const permission = 'counter';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        const own = attempt(payload, 'pay:' + id);
        return storage.update(async s => {
          const previous = priorFinancial(s, own);
          if (previous) return receipt(s)(previous);
          const cart = findCart(s, id, own);
          editable(cart);
          const { c, groups } = await checkPaymentCart(s, cart, payload, scopedSession);
          const raw = payload.tenders ?? [
              { method: payload.tenderType || 'cash', amountCents: payload.tenderedCents },
            ],
            tenders = [];
          if (!Array.isArray(raw) || !raw.length || raw.length > 10)
            fail('REGISTER_INVALID_TENDER', 'Choose cash or an enabled check payment.');
          let tenderedCents = 0,
            cashTender = 0,
            checkTender = 0;
          for (const entry of raw) {
            if (!object(entry) || !['cash', 'check'].includes(entry.method))
              fail(
                'REGISTER_CARD_NOT_CONNECTED',
                'Card payments are not connected. Use cash, or an enabled check payment.'
              );
            if (entry.method === 'check' && !s.settings.acceptChecks)
              fail('REGISTER_CHECKS_DISABLED', 'Check payments need manager setup first.');
            const amountCents = money(entry.amountCents, 'payment amount'),
              reference = text(entry.reference, 'check number', 80, entry.method === 'check');
            if (!amountCents) fail('REGISTER_INVALID_TENDER', 'Each payment amount must be more than zero.');
            tenders.push({ method: entry.method, amountCents, ...(reference ? { reference } : {}) });
            tenderedCents = add(tenderedCents, amountCents);
            if (entry.method === 'cash') cashTender = add(cashTender, amountCents);
            else checkTender = add(checkTender, amountCents);
          }
          if (tenderedCents < c.totalCents)
            fail('REGISTER_PAYMENT_SHORT', 'The payment is less than the sale total.');
          const changeCents = tenderedCents - c.totalCents;
          if (changeCents > cashTender || checkTender > c.totalCents)
            fail(
              'REGISTER_CHECK_OVERPAYMENT',
              'Checks cannot be exchanged for cash change. Reduce the check amount.'
            );

          const audit = await permissionAudit(scopedSession, permission);
          if (scopedSession?.counterPaymentCheckNow !== undefined) {
            if (typeof scopedSession.counterPaymentCheckNow !== 'function')
              fail('REGISTER_PAYMENT_CHECK_REQUIRED', 'The final cash checkout check is unavailable.', 409);
            const checked = scopedSession.counterPaymentCheckNow();
            if (checked && typeof checked.then === 'function') {
              Promise.resolve(checked).catch(() => {});
              fail(
                'REGISTER_PAYMENT_CHECK_REQUIRED',
                'The final cash checkout check must finish before payment is saved.',
                409
              );
            }
          }
          return savePayment(
            s,
            cart,
            c,
            groups,
            { tenders, tenderedCents, changeCents, cashTender, checkTender },
            audit,
            own
          );
        });
      });
    },

    stripePending() {
      return Object.values(readState().carts).some(
        cart => activeStripeAttempt(cart) || activeStripeRefund(cart)
      );
    },

    stripeInvoicePending(invoiceId) {
      return Object.values(readState().carts).some(cart =>
        activeStripeAttempt(cart)?.frozen.lines.some(line => line.sourceInvoiceId === invoiceId)
      );
    },

    readStripe(id, session) {
      return runRegisterOperation(session, { write: false }, () => {
        const cart = findCart(storage.read(), id);
        if (!sameStation(cart)) otherCart(cart);
        return cart.stripeAttempt ? copy(cart.stripeAttempt) : null;
      });
    },

    readStripeForRecovery(id, session) {
      return runRegisterOperation(session, { write: false }, async () => {
        await permissionAudit(session, 'owner');
        const row = selectedCart(storage.read(), id).stripeAttempt;
        return row ? copy(row) : null;
      });
    },

    async reserveStripe(id, payload, session, preparation) {
      const permission = 'counter';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        const { binding, checkPrepared } = preparation;
        const requestId = uuid(payload.requestId);
        return storage.update(async state => {
          const cart = findCart(state, id);
          const reservationFingerprint = hash({ scope: 'stripe-reserve:' + cart.id, ...payload, requestId });
          if (cart.stripeAttempt?.requestId === requestId) {
            if (cart.stripeAttempt.reservationFingerprint !== reservationFingerprint)
              fail(
                'REGISTER_REQUEST_CONFLICT',
                'This request already belongs to a different Stripe payment.',
                409
              );
            return copy(cart.stripeAttempt);
          }
          editable(cart);
          if (
            !binding ||
            !stripeReaderId(binding.deviceId) ||
            !stripeLocationId(binding.locationId) ||
            !squareUuid(binding.connectionId)
          )
            fail(
              'REGISTER_STRIPE_NOT_PAIRED',
              'Ask the owner to connect this register’s Stripe reader.',
              409
            );
          if (
            Object.values(state.carts).some(
              other =>
                activeStripeAttempt(other)?.deviceId === binding.deviceId ||
                (activeCardAttempt(other) && other.stationId === currentStation().stationId)
            )
          )
            fail(
              'REGISTER_STRIPE_TERMINAL_BUSY',
              'Check the existing card payment before using this reader.',
              409
            );
          const { c, groups } = await checkPaymentCart(state, cart, payload, scopedSession, checkPrepared);
          if (payload.expectedTotalCents !== c.totalCents)
            fail(
              'REGISTER_CHANGED',
              'The sale total changed. Review it before taking a Stripe payment.',
              409
            );
          if (c.totalCents < 50 || c.totalCents > 99_999_999)
            fail(
              'REGISTER_STRIPE_AMOUNT',
              'Stripe accepts card payments from $0.50 through $999,999.99.',
              400
            );
          const audit = await permissionAudit(scopedSession, permission);
          if (cart.stationId === undefined) Object.assign(cart, stationFields());
          const row = {
            id: randomUUID(),
            requestId,
            reservationFingerprint,
            status: 'starting',
            effects: { create: 0, process: 0, cancel: 0 },
            amountCents: c.totalCents,
            startedAt: now(),
            ...binding,
            audit,
            frozen: {
              lines: c.lines,
              subtotalCents: c.subtotalCents,
              taxCents: c.taxCents,
              totalCents: c.totalCents,
              groups,
            },
          };
          cart.stripeAttempt = row;
          cart.revision++;
          cart.updatedAt = now();
          return copy(row);
        });
      });
    },

    async claimStripeEffect(id, attemptId, effect, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, () => {
        return storage.update(state => {
          const row = activeStripeAttempt(findCart(state, id));
          if (
            !row ||
            row.id !== attemptId ||
            !Object.hasOwn(row.effects, effect) ||
            row.effects[effect] >= (effect === 'cancel' ? Number.MAX_SAFE_INTEGER : 2) ||
            (effect === 'create' ? !!row.intentId : !row.intentId) ||
            (effect === 'process' && row.effects.cancel)
          )
            fail(
              'REGISTER_STRIPE_ATTEMPT_CHANGED',
              'Check the original Stripe payment before continuing.',
              409
            );
          row.effects[effect]++;
          return copy(row);
        });
      });
    },

    async saveStripeIntent(id, attemptId, intentId, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, () => {
        return storage.update(state => {
          const row = activeStripeAttempt(findCart(state, id));
          if (
            !row ||
            row.id !== attemptId ||
            !row.effects.create ||
            !stripeIntentId(intentId) ||
            (row.intentId && row.intentId !== intentId)
          )
            fail(
              'REGISTER_STRIPE_ATTEMPT_CHANGED',
              'Check the original Stripe payment before continuing.',
              409
            );
          row.intentId = intentId;
          return copy(row);
        });
      });
    },

    async reconcileStripe(id, attemptId, outcome, session, { recover = false } = {}) {
      const permission = recover ? 'owner' : 'counter';
      return runRegisterOperation(session, { write: true, permission }, () => {
        const { status, payment, reviewReason } = outcome;
        return storage.update(state => {
          const cart = recover ? selectedCart(state, id) : findCart(state, id),
            row = cart.stripeAttempt;
          if (!row || row.id !== uuid(attemptId))
            fail('REGISTER_STRIPE_ATTEMPT_CHANGED', 'Open the original Stripe payment again.', 409);
          let saved = row.status === 'paid' ? receipt(state)(state.sales[cart.saleId]) : null;
          if (activeStripeAttempt(cart)) {
            if (status === 'paid') {
              if (
                !row.effects.process ||
                !payment ||
                payment.id !== row.intentId ||
                payment.status !== 'succeeded' ||
                payment.amountCents !== row.amountCents ||
                payment.referenceId !== row.id ||
                payment.locationId !== row.locationId ||
                payment.deviceId !== row.deviceId ||
                Object.values(state.sales).some(
                  sale => sale.payment?.provider === 'stripe' && sale.payment.paymentId === payment.id
                )
              )
                fail('REGISTER_STRIPE_REVIEW', 'Stripe could not confirm this exact sale was paid.', 409);
              const frozen = row.frozen;
              row.status = 'paid';
              delete row.frozen;
              delete row.reviewReason;
              const own = attempt(
                { requestId: row.id, cartId: cart.id, stripePayment: payment.id },
                'stripe-payment'
              );
              const original = {
                ...currentStation(),
                stationId: cart.stationId,
                stationName: cart.stationName,
              };
              saved = runWithStation(original, () =>
                savePayment(
                  state,
                  cart,
                  frozen,
                  frozen.groups,
                  {
                    tenders: [{ method: 'card', amountCents: row.amountCents }],
                    tenderedCents: row.amountCents,
                    changeCents: 0,
                    cashTender: 0,
                    checkTender: 0,
                    card: { ...payment, provider: 'stripe', connectionId: row.connectionId },
                  },
                  row.audit,
                  own
                )
              );
            } else {
              if (!['pending', 'in_progress', 'cancel_requested', 'review', 'canceled'].includes(status))
                fail('REGISTER_STRIPE_REVIEW', 'Check the original Stripe payment before continuing.', 409);
              if (
                status === 'canceled' &&
                row.intentId &&
                (!payment ||
                  payment.status !== 'canceled' ||
                  payment.id !== row.intentId ||
                  payment.referenceId !== row.id ||
                  payment.amountCents !== row.amountCents ||
                  payment.deviceId !== row.deviceId ||
                  payment.locationId !== row.locationId)
              )
                fail(
                  'REGISTER_STRIPE_REVIEW',
                  'Stripe could not confirm that the original payment was canceled.',
                  409
                );
              if (reviewReason !== undefined && (status !== 'review' || !stripeReviewReason(reviewReason)))
                fail('REGISTER_STRIPE_REVIEW', 'Check the original Stripe payment before continuing.', 409);
              if (status !== row.status || row.reviewReason !== reviewReason) {
                row.status = status;
                if (reviewReason) row.reviewReason = reviewReason;
                else delete row.reviewReason;
                cart.revision++;
                cart.updatedAt = now();
              }
              if (status === 'canceled') delete row.frozen;
            }
          }
          return {
            cart: saved ? paidCart(cart, saved) : pricedCart(state, cart),
            stripePayment: publicStripePayment(row),
            ...(saved ? { receipt: saved } : {}),
          };
        });
      });
    },

    squarePending() {
      return Object.values(readState().carts).some(
        cart => activeSquareAttempt(cart) || activeSquareRefund(cart)
      );
    },

    readSquare(id, session) {
      return runRegisterOperation(session, { write: false }, () => {
        const cart = findCart(storage.read(), id);
        if (!sameStation(cart)) otherCart(cart);
        return cart.squareAttempt ? copy(cart.squareAttempt) : null;
      });
    },

    readSquareForRecovery(id, session) {
      return runRegisterOperation(session, { write: false }, async () => {
        await permissionAudit(session, 'owner');
        const row = selectedCart(storage.read(), id).squareAttempt;
        return row ? copy(row) : null;
      });
    },

    async reserveSquare(id, payload, session, preparation) {
      const permission = 'counter';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        const { binding, checkPrepared } = preparation;
        const requestId = uuid(payload.requestId);
        return storage.update(async s => {
          const cart = findCart(s, id);
          if (cart.squareAttempt?.requestId === requestId) return copy(cart.squareAttempt);
          editable(cart);
          if (
            !binding ||
            !squareId(binding.deviceId) ||
            !squareId(binding.locationId) ||
            !squareUuid(binding.connectionId)
          )
            fail(
              'REGISTER_SQUARE_NOT_PAIRED',
              'Ask the owner to connect this register’s Square Terminal.',
              409
            );
          if (
            Object.values(s.carts).some(other => {
              const row = activeSquareAttempt(other);
              return (
                row?.deviceId === binding.deviceId ||
                (activeCardAttempt(other) && other.stationId === currentStation().stationId)
              );
            })
          )
            fail(
              'REGISTER_SQUARE_TERMINAL_BUSY',
              'Check the existing Square payment on this terminal before starting another one.',
              409
            );
          const { c, groups } = await checkPaymentCart(s, cart, payload, scopedSession, checkPrepared);
          if (payload.expectedTotalCents !== undefined && payload.expectedTotalCents !== c.totalCents)
            fail(
              'REGISTER_CHANGED',
              'The sale total changed. Review it before taking a Square payment.',
              409
            );
          const audit = await permissionAudit(scopedSession, permission);
          if (cart.stationId === undefined) Object.assign(cart, stationFields());
          const row = {
            id: randomUUID(),
            requestId,
            reservationFingerprint: hash({ scope: 'square-reserve:' + cart.id, ...payload, requestId }),
            status: 'starting',
            dispatchCount: 0,
            amountCents: c.totalCents,
            startedAt: now(),
            ...binding,
            audit,
            frozen: {
              lines: c.lines,
              subtotalCents: c.subtotalCents,
              taxCents: c.taxCents,
              totalCents: c.totalCents,
              groups,
            },
          };
          cart.squareAttempt = row;
          cart.revision++;
          cart.updatedAt = now();
          return copy(row);
        });
      });
    },

    async claimSquareDispatch(id, attemptId, session) {
      return runRegisterOperation(session, { write: true, permission: 'counter' }, () => {
        return storage.update(s => {
          const cart = findCart(s, id),
            row = activeSquareAttempt(cart);
          if (!row || row.id !== attemptId || row.checkoutId || row.dispatchCount >= 2)
            fail(
              'REGISTER_SQUARE_ATTEMPT_CHANGED',
              'Check the original Square payment before sending again.',
              409
            );
          row.dispatchCount++;
          return copy(row);
        });
      });
    },

    async reconcileSquare(id, attemptId, outcome, session, { recover = false } = {}) {
      const permission = recover ? 'owner' : 'counter';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        return storage.update(s => {
          const cart = recover ? selectedCart(s, id) : findCart(s, id),
            row = cart.squareAttempt;
          if (!row || row.id !== uuid(attemptId))
            fail('REGISTER_SQUARE_ATTEMPT_CHANGED', 'Open the original Square payment again.', 409);
          if (!activeSquareAttempt(cart)) {
            const saved = row.status === 'paid' ? receipt(s)(s.sales[cart.saleId]) : null;
            return {
              cart: saved ? paidCart(cart, saved) : pricedCart(s, cart),
              squarePayment: publicSquarePayment(row),
              ...(saved ? { receipt: saved } : {}),
            };
          }
          const { status, checkoutId, payment, recoveryProof } = outcome;
          if (
            checkoutId !== undefined &&
            (!squareId(checkoutId) || (row.checkoutId && row.checkoutId !== checkoutId))
          )
            fail(
              'REGISTER_SQUARE_REVIEW',
              'Square returned a different checkout. Check the original payment before continuing.',
              409
            );
          if (checkoutId) row.checkoutId = checkoutId;
          if (recoveryProof !== undefined) {
            const proof = recoveryProof,
              providerStatus = proof?.providerStatus;
            if (
              !recover ||
              !squareId(proof?.paymentId) ||
              !row.checkoutId ||
              proof.checkoutId !== row.checkoutId ||
              proof.referenceId !== row.id ||
              proof.locationId !== row.locationId ||
              proof.amountCents !== row.amountCents ||
              !(
                (status === 'paid' && providerStatus === 'COMPLETED' && payment?.id === proof.paymentId) ||
                (status === 'canceled' && ['CANCELED', 'FAILED'].includes(providerStatus))
              )
            )
              fail(
                'REGISTER_SQUARE_REVIEW',
                'Square did not confirm the exact original checkout for this review.',
                409
              );
            const history = (cart.squareRecoveryHistory ??= []);
            if (history.length >= 100 || history.some(entry => entry.attemptId === row.id))
              fail(
                'REGISTER_SQUARE_REVIEW',
                'Keep the original sale and review its payment history with the owner.',
                409
              );
            const operator = scopedSession?.ownerCredentialStaffNow?.();
            const actor = operator
              ? actorSnapshot({
                  counterActor: {
                    kind: 'staff',
                    staffId: operator.id,
                    name: operator.name,
                    role: operator.role,
                  },
                })
              : { kind: 'owner' };
            history.push({
              attemptId: row.id,
              checkoutId: row.checkoutId,
              paymentId: proof.paymentId,
              locationId: row.locationId,
              providerStatus,
              amountCents: row.amountCents,
              checkedAt: now(),
              ...stationFields(),
              actor,
            });
          }
          let saved;
          if (status === 'paid') {
            if (
              !row.checkoutId ||
              !payment ||
              !squareId(payment.id) ||
              payment.status !== 'COMPLETED' ||
              payment.amountCents !== row.amountCents ||
              payment.locationId !== row.locationId ||
              Object.values(s.sales).some(sale => sale.payment?.paymentId === payment.id)
            )
              fail(
                'REGISTER_SQUARE_REVIEW',
                'The Square payment could not be matched to this exact sale.',
                409
              );
            const frozen = row.frozen;
            row.status = 'paid';
            row.paymentId = payment.id;
            delete row.frozen;
            const own = attempt(
              { requestId: row.id, cartId: cart.id, squarePayment: payment.id },
              'square-payment'
            );
            const original = {
              ...currentStation(),
              stationId: cart.stationId,
              stationName: cart.stationName,
            };
            saved = runWithStation(original, () =>
              savePayment(
                s,
                cart,
                frozen,
                frozen.groups,
                {
                  tenders: [{ method: 'card', amountCents: row.amountCents }],
                  tenderedCents: row.amountCents,
                  changeCents: 0,
                  cashTender: 0,
                  checkTender: 0,
                  card: { ...payment, deviceId: row.deviceId, checkoutId: row.checkoutId },
                },
                row.audit,
                own
              )
            );
          } else {
            if (!['pending', 'in_progress', 'cancel_requested', 'review', 'canceled'].includes(status))
              fail('REGISTER_SQUARE_REVIEW', 'Check the original Square payment before continuing.', 409);
            if (status !== row.status) {
              row.status = status;
              cart.revision++;
              cart.updatedAt = now();
            }
            if (status === 'canceled') delete row.frozen;
          }
          return {
            cart: saved ? paidCart(cart, saved) : pricedCart(s, cart),
            squarePayment: publicSquarePayment(row),
            ...(saved ? { receipt: saved } : {}),
          };
        });
      });
    },

    sale(id, session) {
      return runRegisterOperation(session, { write: false }, () => {
        const s = storage.read();
        return receipt(s)(findSale(s, id));
      });
    },

    readCardRefund(saleId, session, provider) {
      return runRegisterOperation(session, { write: false }, () => {
        const s = storage.read(),
          { sale, cart } = cardRefundSource(s, saleId, provider);
        return cardRefundResult(s, sale, cart, cardRefundFields[provider]);
      });
    },

    squareInvoicePending(invoiceId) {
      return Object.values(storage.read().carts).some(cart =>
        activeSquareAttempt(cart)?.frozen.lines.some(line => line.sourceInvoiceId === invoiceId)
      );
    },

    async reserveCardRefund(saleId, payload, session, provider) {
      const permission = 'refunds';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        const own = attempt(payload, provider + '-refund:' + saleId),
          fields = cardRefundFields[provider];
        return storage.update(async s => {
          const { sale, cart } = cardRefundSource(s, saleId, provider);
          const previous = priorFinancial(s, own);
          if (previous) return { refund: copy(previous) };
          const pending = cart[fields.current];
          if (pending?.record.requestId === own.requestId) {
            sameAttempt(pending.record, own);
            return cardRefundResult(s, sale, cart, fields);
          }
          const earlier = cart[fields.failed]?.find(row => row.requestId === own.requestId);
          if (earlier) {
            sameAttempt(earlier, own);
            return { failed: true };
          }
          if (activeCardRefund(cart))
            fail(
              'REGISTER_' + provider.toUpperCase() + '_REFUND_ACTIVE',
              'Check the earlier card refund before starting another one.',
              409
            );
          if ((cart[fields.failed]?.length || 0) >= 20)
            fail(
              'REGISTER_CARD_REFUND_CHANGED',
              'Ask the owner to review the payment provider’s refund history.',
              409
            );
          if (
            Object.values(s.fulfillments).some(
              row => row.saleId === sale.id && ['reserved', 'unknown'].includes(row.status)
            )
          )
            fail(
              'REGISTER_SHIPPING_CHECK_REQUIRED',
              'Check the postage purchase before refunding this card payment.',
              409
            );
          const { lines, subtotalCents, taxCents, totalCents } = planRefund(s, sale, payload);
          if (!totalCents)
            fail('REGISTER_INVALID_REFUND', 'Choose a positive amount to refund to the original card.');
          const reason = text(payload.reason, 'refund reason', 300, true),
            audit = await permissionAudit(scopedSession, permission);
          const id = randomUUID(),
            approval = consumeApproval(
              s,
              { action: 'refund', sourceId: saleId, lineId: null, actionPayload: payload },
              scopedSession,
              { resultId: id, reserve: true }
            );
          const record = {
            id,
            ...stationFields(),
            saleId: sale.id,
            receiptNumber: sale.receiptNumber,
            createdAt: now(),
            lines,
            subtotalCents,
            taxCents,
            totalCents,
            method: 'card',
            reference: '',
            reason,
            ...audit,
            ...own,
            ...(approval ? { approvalId: approval.id, approver: copy(approval.approver) } : {}),
          };
          cart[fields.current] = { status: 'pending', dispatches: 0, record };
          return cardRefundResult(s, sale, cart, fields);
        });
      });
    },

    async claimCardRefund(saleId, id, proof, session, provider) {
      return runRegisterOperation(session, { write: true, permission: 'refunds' }, () => {
        return storage.update(s => {
          const { cart } = cardRefundSource(s, saleId, provider),
            row = activeCardRefund(cart);
          if (!row || row.record.id !== id || row.refundId || row.dispatches >= 2)
            fail('REGISTER_CARD_REFUND_CHANGED', 'Open the original card refund again.', 409);
          if (provider === 'stripe') {
            if (!stripeChargeId(proof.chargeId) || (row.chargeId && row.chargeId !== proof.chargeId))
              fail('REGISTER_CARD_REFUND_CHANGED', 'The provider returned a different original charge.', 409);
            row.chargeId = proof.chargeId;
          } else if (!row.dispatches) row.version = proof.version;
          row.dispatches++;
          return copy(row);
        });
      });
    },

    async settleCardRefund(saleId, id, outcome, session, provider) {
      return runRegisterOperation(session, { write: true, permission: 'refunds' }, () => {
        const fields = cardRefundFields[provider];
        return storage.update(s => {
          const { sale, cart } = cardRefundSource(s, saleId, provider),
            row = activeCardRefund(cart);
          if (s.refunds[id]?.saleId === sale.id) return { status: 'completed', refund: copy(s.refunds[id]) };
          if (!row || row.record.id !== id)
            fail('REGISTER_CARD_REFUND_CHANGED', 'Open the original card refund again.', 409);
          if (outcome.id !== undefined) {
            if (
              !fields.validId(outcome.id) ||
              (row.refundId && row.refundId !== outcome.id) ||
              (provider === 'stripe' && row.chargeId !== outcome.chargeId)
            )
              fail('REGISTER_CARD_REFUND_CHANGED', 'The provider returned a different refund.', 409);
            row.refundId = outcome.id;
          }
          if (outcome.status === 'PENDING' || outcome.status === 'review') {
            if (outcome.status === 'review') row.review = true;
            else delete row.review;
            return { status: row.review ? 'review' : 'pending', amountCents: row.record.totalCents };
          }
          if (['REJECTED', 'FAILED', 'not_sent'].includes(outcome.status)) {
            row.status = 'failed';
            cart[fields.failed] ??= [];
            const { requestId, requestFingerprint } = row.record;
            cart[fields.failed].push({
              requestId,
              requestFingerprint,
              ...(row.refundId ? { refundId: row.refundId } : {}),
            });
            return { status: 'failed', amountCents: row.record.totalCents };
          }
          if (
            outcome.status !== 'COMPLETED' ||
            !row.refundId ||
            Object.values(s.refunds).some(refund => refund[fields.saved] === row.refundId)
          )
            fail('REGISTER_CARD_REFUND_CHANGED', 'The provider did not confirm this exact card refund.', 409);
          const refund = { ...copy(row.record), createdAt: now(), [fields.saved]: row.refundId };
          if (refund.approvalId) {
            if (!s.actionApprovalGrants?.[refund.approvalId] || s.actionApprovalUses?.[refund.approvalId])
              fail('REGISTER_APPROVAL_CHANGED', 'The original refund approval needs owner review.', 409);
            s.actionApprovalUses ??= {};
            s.actionApprovalUses[refund.approvalId] = {
              id: refund.approvalId,
              requestId: refund.requestId,
              resultId: refund.id,
              action: 'refund',
              at: row.record.createdAt,
            };
          }
          for (const line of refund.lines) {
            const original = sale.lines.find(value => value.id === line.lineId),
              itemId = original.itemId || original.packingStockItemId;
            if (line.restocked) {
              const target = catalogStockTarget(s, itemId);
              line.restocked =
                !!target &&
                target.stockQuantity + line.quantity <= 1000000 &&
                !!stock(s, itemId, line.quantity, 'refund', refund.id, refund.createdAt, true);
            }
            const f = original.shipping ? s.fulfillments[original.shipping.shipmentId] : null;
            if (f?.status === 'paid') {
              f.status = 'refunded';
              f.updatedAt = refund.createdAt;
            }
          }
          s.refunds[id] = refund;
          delete cart[fields.current];
          return { status: 'completed', refund: copy(refund) };
        });
      });
    },

    sales(filter = {}, session) {
      return runRegisterOperation(session, { write: false }, () => {
        let { query = '', limit = 100, stationId = 'all' } = filter;
        const stationFilter = stationSelection(stationId);
        query = text(query, 'receipt search', 100).toLowerCase();
        if (!Number.isInteger(limit) || limit < 1 || limit > 500)
          fail('REGISTER_INVALID', 'Choose a receipt list limit up to 500.');
        const s = storage.read();
        return {
          stationFilter,
          stations: registerStations(s),
          sales: Object.values(s.sales)
            .filter(
              sale =>
                stationMatches(sale, stationFilter) &&
                (!query || [sale.id, sale.receiptNumber].join(' ').toLowerCase().includes(query))
            )
            .sort((a, b) => b.createdAt - a.createdAt)
            .slice(0, limit)
            .map(sale => receipt(s)(sale)),
        };
      });
    },

    async refund(saleId, payload, session) {
      const permission = 'refunds';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        const own = attempt(payload, 'refund:' + saleId);
        return storage.update(async s => {
          const previous = priorFinancial(s, own);
          if (previous) return copy(previous);
          const sale = findSale(s, saleId);
          if (sale.payment.provider === 'stripe')
            fail(
              'REGISTER_STRIPE_REFUND_REQUIRED',
              'Refund this card payment to the original card from the saved receipt using Stripe Terminal, or review it in the Stripe Dashboard. It cannot be refunded as cash or check.',
              409
            );
          if (sale.payment.provider === 'square')
            fail(
              'REGISTER_SQUARE_REFUND_REQUIRED',
              'Refund this card payment to the original card from the saved receipt using Square Terminal, or review it in the Square Dashboard. It cannot be refunded as cash or check.',
              409
            );
          const { original, lines, subtotalCents, taxCents, totalCents } = planRefund(s, sale, payload);
          const method = payload.method || 'cash';
          if (!['cash', 'check'].includes(method) || (method === 'check' && !s.settings.acceptChecks))
            fail('REGISTER_INVALID_TENDER', 'Choose cash or enabled check for the recorded refund.');
          const shift = activeTill(s);
          if (method === 'cash' && (s.settings.requireOpenTill || currentStation().sharedStore) && !shift)
            fail(
              'REGISTER_TILL_REQUIRED',
              'A manager must open the till before recording a cash refund.',
              409
            );
          if (method === 'cash' && shift && totalCents > tillProjection(s, shift.id).expectedCashCents)
            fail(
              'REGISTER_TILL_CASH_SHORT',
              'There is not enough recorded cash in this till for the refund. A manager must count and record any added cash first.',
              409
            );
          const audit = await permissionAudit(scopedSession, permission),
            reference = text(payload.reference, 'refund check number', 80, method === 'check'),
            reason = text(payload.reason, 'refund reason', 300, true),
            id = randomUUID(),
            at = now();
          for (const line of lines)
            if (line.restocked) {
              const originalLine = original.find(l => l.id === line.lineId);
              line.restocked = !!stock(
                s,
                originalLine.itemId || originalLine.packingStockItemId,
                line.quantity,
                'refund',
                id,
                at,
                true
              );
            }
          const approval = consumeApproval(
            s,
            { action: 'refund', sourceId: saleId, lineId: null, actionPayload: payload },
            scopedSession,
            { resultId: id }
          );
          const refund = {
            id,
            ...stationFields(),
            ...(approval ? { approvalId: approval.id, approver: copy(approval.approver) } : {}),
            saleId: sale.id,
            receiptNumber: sale.receiptNumber,
            createdAt: at,
            lines,
            subtotalCents,
            taxCents,
            totalCents,
            method,
            reference,
            reason,
            ...(shift ? { shiftId: shift.id } : {}),
            ...audit,
            ...own,
          };
          s.refunds[id] = refund;
          for (const line of lines) {
            const source = original.find(l => l.id === line.lineId),
              f = source.shipping ? s.fulfillments[source.shipping.shipmentId] : null;
            if (f && f.status === 'paid') {
              f.status = 'refunded';
              f.updatedAt = at;
            }
          }
          return copy(refund);
        });
      });
    },

    verifyPaidShipment(job, saleId) {
      return paidShipmentFromSnapshot(storage.read(), job, saleId);
    },

    async reservePaidShipment(job, saleId) {
      return storage.update(s => {
        const { sale, fulfillment: f } = evidence(s, job, saleId);
        if (activeCardRefund(s.carts[sale.cartId]))
          fail('REGISTER_SQUARE_REFUND_ACTIVE', 'Check the pending card refund before buying postage.', 409);
        if (f.status === 'reserved' && job.status === 'prepared')
          return {
            saleId: sale.id,
            receiptNumber: sale.receiptNumber,
            customerTotalCents: job.customerTotalCents,
          };
        if (f.status !== 'paid')
          fail(
            'REGISTER_SHIPPING_ALREADY_RESERVED',
            'This paid shipment already started a label purchase. Check its saved status before continuing.',
            409
          );
        f.status = 'reserved';
        f.updatedAt = now();
        return {
          saleId: sale.id,
          receiptNumber: sale.receiptNumber,
          customerTotalCents: job.customerTotalCents,
        };
      });
    },

    async fulfillmentResult(job, status) {
      if (!['purchased', 'unknown', 'rejected', 'completed'].includes(status))
        fail('REGISTER_INVALID', 'Choose a valid fulfillment result.');
      return storage.update(s => {
        const f = s.fulfillments[job.id];
        if (!f) return null;
        if (f.status === 'purchased' && status !== 'purchased') return copy(f);
        f.status = status;
        f.updatedAt = now();
        return copy(f);
      });
    },

    report(filter = {}, session) {
      return runRegisterOperation(session, { write: false }, () => {
        const {
          from = '',
          to = '',
          shiftId = '',
          stationId = 'all',
          includeUnassigned = false,
          timeZone = business().origin?.timeZone || 'America/Los_Angeles',
        } = filter;
        const state = storage.read();
        if (shiftId && !state.tillShifts[uuid(shiftId, 'till shift ID')]) {
          fail('REGISTER_TILL_NOT_FOUND', 'This saved till shift was not found.', 404);
        }
        validateReportDateOrder(reportDate(from), reportDate(to));
        const formatter = reportDateFormatter(timeZone);
        const stationFilter = stationSelection(stationId);
        const includes = reportRecordFilter({
          from,
          to,
          shiftId,
          stationFilter,
          station: currentStation(),
          includeUnassigned,
          formatter,
        });
        const sales = Object.values(state.sales).filter(includes);
        const refunds = Object.values(state.refunds).filter(includes);
        const cashMovements = Object.values(state.cashMovements).filter(includes);
        const totals = emptyReportTotals();
        for (const sale of sales) addReportSale(totals, sale, add);
        for (const refund of refunds) addReportRefund(totals, refund, add);
        for (const movement of cashMovements) {
          if (movement.direction === 'in') totals.cashInCents += movement.amountCents;
          if (movement.direction === 'out') totals.cashOutCents += movement.amountCents;
        }
        finishReportTotals(totals);
        return {
          from,
          to,
          shiftId: shiftId || null,
          stationFilter,
          stations: registerStations(state),
          timeZone,
          totals,
          cashMovements: cashMovements.map(copy),
          sales: sales.map(reportSaleSummary),
          refunds: refunds.map(copy),
          unfulfilledShipping: Object.values(state.fulfillments)
            .filter(
              row =>
                needsShippingFulfillment(row) && stationMatches(state.sales[row.saleId] || {}, stationFilter)
            )
            .map(copy),
          lowStock: reportLowStock(state.catalog),
        };
      });
    },

    async settle(payload, session) {
      const permission = 'cash_management';
      return runRegisterOperation(session, { write: true, permission }, scopedSession => {
        const own = attempt(payload, 'settlement');
        return storage.update(async s => {
          const previous = priorFinancial(s, own);
          if (previous) return copy(previous);
          const audit = await permissionAudit(scopedSession, permission),
            report = service.report({ ...payload, stationId: 'current', includeUnassigned: true });
          const openingCashCents = money(payload.openingCashCents ?? 0, 'opening cash'),
            countedCashCents = money(payload.countedCashCents, 'counted cash'),
            expectedCashCents = openingCashCents + report.totals.expectedCashCents,
            id = randomUUID(),
            record = {
              id,
              ...stationFields(),
              createdAt: now(),
              from: report.from,
              to: report.to,
              openingCashCents,
              countedCashCents,
              expectedCashCents,
              differenceCents: countedCashCents - expectedCashCents,
              note: text(payload.note, 'cash count note', 500),
              totals: report.totals,
              ...audit,
              ...own,
            };
          s.settlements[id] = record;
          return copy(record);
        });
      });
    },

    readSquareRefund(saleId, session) {
      return service.readCardRefund(saleId, session, 'square');
    },
    reserveSquareRefund(saleId, payload, session) {
      return service.reserveCardRefund(saleId, payload, session, 'square');
    },
    claimSquareRefund(saleId, id, version, session) {
      return service.claimCardRefund(saleId, id, { version }, session, 'square');
    },
    settleSquareRefund(saleId, id, outcome, session) {
      return service.settleCardRefund(saleId, id, outcome, session, 'square');
    },
  };
  return service;
}

export function shippingFingerprint(shipment) {
  const s = copy(shipment);
  delete s.carrierOptions;
  delete s.reference;
  delete s.label;
  return hash(s);
}

export function packingFingerprint(lines) {
  return hash(
    lines.map(line => ({
      itemId: line.itemId,
      name: line.name,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
      lineTotalCents: line.lineTotalCents,
      ...(line.inventoryItemId ? { inventoryItemId: line.inventoryItemId } : {}),
    }))
  );
}
