import { storeDate } from './store-date.mjs';
import { requireTestStorageScope } from './test-storage-scope.mjs';
import { createTrackingService } from './tracking-service.mjs';
import { createTrackingScheduler } from './tracking-scheduler.mjs';
import { currentContinuityOperation } from './continuity-context.mjs';
import { createCounterWorkspaceLayouts, publicCounterWorkspaceLayout } from './counter-workspace-layouts.mjs';
import { createPracticeLaunchAuthorization, isPracticeLaunchPath } from './practice-launch.mjs';
import { contentsReviewEntry } from './contents-reviews-access.mjs';
import { carrierCapabilityEntry } from './carrier-capabilities-access.mjs';
import { createMailSourceAdmission } from './mail-source-gate.mjs';
import {
  capturePaymentAccess,
  runWithPaymentAccess,
  paymentRequestSession,
} from './payment-access-context.mjs';
import {
  readPaidShipmentGuard,
  readShippingPayment,
  readPaidManualContinuationGuard,
  readPaidManualShipmentGuard,
  readPaidSourceGuard,
  readPaidSourcesGuard,
  findPaidManualShipping,
} from './financial-payment-guards.mjs';
import { createSupportHealthAccess } from './support-health-access.mjs';
import { staffOwnerReadScope, staffPrivateReadScope } from './staff-owner-read-scope.mjs';
import { createRegisterRequestAccess } from './register-request-access.mjs';
import { resolveCatalogIdentifier } from '../dist/catalog-identifiers-core.mjs';
import { retailTagRequestSession } from './retail-tag-batches-access.mjs';
import { employeeRequestScope } from './employee-request-scope.mjs';
import { createInventoryMigrationMappings } from './inventory-migration-mappings.mjs';
import { createIdentifierRequestAccess } from './catalog-identifiers-access.mjs';
import { createClusterUpdateApi } from './cluster-update-api.mjs';
import { createCommissioningAccess } from './commissioning-access.mjs';
import { createOwnerSecurityApi, ownerSecurityRequestSession } from './owner-security-api.mjs';
import { publicOwnerCredentialEpoch } from './owner-security-format.mjs';
import { withOwnerAuthorization, bindOwnerAuthorization } from './owner-authorization.mjs';
import { assertAutomaticContents } from '../dist/contents-safety-core.mjs';
import { APP_VERSION } from './app-version.mjs';
import { stocktakeRequestAccess } from './stocktake-api.mjs';
import { workDraftRequestSession } from './work-draft-context.mjs';
import { prepareWorkDraftResultProof } from './work-draft-results.mjs';
import { createRescueRequestAccess } from './rescue-request-access.mjs';
import { SecurityError, MANAGER_IDLE_MINUTES } from './security.mjs';
import { createStoreAppearanceApi, publicStoreBranding } from './store-appearance.mjs';
import { createPostageReferenceService } from './postage-reference.mjs';
import path from 'node:path';
import { readdirSync, lstatSync, realpathSync } from './storage-fs-sync.mjs';
import { DEFAULT_SETTINGS } from './store.mjs';
import { createReceiptBrandingApi, normalizeReceiptLogo, ReceiptBrandingError } from './receipt-branding.mjs';
import { createSetupGuideApi } from './setup-guide-api.mjs';
import { createReturnChargesApi } from './return-charges-api.mjs';
import { PRIMARY_STATION_ID, runWithStation, stationFromSession } from './station-context.mjs';
import { randomUUID, createHash } from 'node:crypto';
import { calculateQuote, parseMoneyToCents, formatMoney } from '../dist/quote-core.mjs';
import { validateSettings, normalizeShipment, ValidationError } from './shipment.mjs';
import { getRates as fedex } from './carriers/fedex.mjs';
import { getRates as ups } from './carriers/ups.mjs';
import { getRates as dhl } from './carriers/dhl.mjs';
import { getRates as usps } from './carriers/usps.mjs';
import { createShippingService, ShippingError } from './shipping.mjs';
import { createCounterApi } from './counter-api.mjs';
import { createStoreReportsApi } from './store-reports-api.mjs';
import { getShipmentPackages } from './packages.mjs';
import {
  getPackingCatalog,
  savePackingCatalog,
  calculatePackingTotals,
  publicPackingLines,
} from './packing.mjs';
import { createOperationsApi } from './operations-api.mjs';
import { createBackupService } from './backups.mjs';
import { createBackupApi, backupRequestSession } from './backup-api.mjs';
import { createWebsiteWorkflow } from './website-workflow.mjs';
import {
  EASYPOST_CARRIERS,
  safeEasyPostConfig,
  easyPostPublicState,
  easyPostCredentials,
  listEasyPostAccounts,
  verifyEasyPostAccounts,
  getEasyPostRates,
} from './easypost.mjs';
import { createEasyPostTestApi, EASYPOST_TEST_PATH } from './easypost-test-api.mjs';
import { createSquareTerminalApi, SQUARE_SETUP_ROOT, SQUARE_CART_ROUTE } from './square-terminal-api.mjs';
import { createStripeTerminalSetup, STRIPE_SETUP_ROOT } from './stripe-terminal-setup.mjs';
import { createStripeRegisterApi, STRIPE_CART_ROUTE } from './stripe-register-api.mjs';
import { createRegisterApi } from './register-api.mjs';
import {
  RegisterError,
  shippingFingerprint,
  packingFingerprint,
  REGISTER_MAPS,
  initialRegisterState,
} from './register.mjs';
import { calculateShippingPrice } from '../dist/shipping-pricing-core.mjs';
import { publicShippingPricing, saveShippingPricing } from './shipping-pricing.mjs';
import { StaffError, STAFF_PERMISSIONS } from './staff.mjs';
import { createStaffApi } from './staff-api.mjs';
import { delegatedStaffTask, staffPermission } from './staff-permissions.mjs';
import { hasDelegatedPermission } from '../dist/staff-policy-core.mjs';
import { createShippingAssistance, shippingAssistanceState } from './shipping-assistance.mjs';
import { verifyForwardingPayment } from './forwarding-payment.mjs';
import { createNotificationSources } from './notification-context.mjs';
import { createAccountingReaderSources } from './accounting-reader-context.mjs';
import { assertCatalogRetirementReferences } from './catalog-retirement-guard.mjs';
import { createCatalogReferenceGate, usesCatalogReferenceGate } from './catalog-reference-gate.mjs';

const IDS = ['dhl', 'fedex', 'ups', 'usps'];
const NAMES = { dhl: 'DHL Express', fedex: 'FedEx', ups: 'UPS', usps: 'USPS' };
const FIELDS = {
  dhl: ['username', 'password', 'accountNumber'],
  fedex: ['clientId', 'clientSecret', 'accountNumber'],
  ups: ['clientId', 'clientSecret', 'accountNumber'],
  usps: ['clientId', 'clientSecret', 'accountNumber', 'crid', 'mid', 'manifestMid'],
};
const TTL = 15 * 60 * 1000;
const MONEY_LIMIT = 1000000000; // Fail closed on implausible retail parcel totals, not a carrier limit.
const send = (res, status, data) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
};
function safeCredentials(id, input, previous = {}) {
  if (!input || typeof input !== 'object')
    throw new ValidationError({ credentials: 'Enter the API credentials issued by this carrier.' });
  const result = { environment: input.environment === 'sandbox' ? 'sandbox' : 'production' };
  for (const field of FIELDS[id]) {
    const raw = input[field];
    if (
      raw !== undefined &&
      (typeof raw !== 'string' || raw.length > 4096 || /[\u0000-\u001f\u007f]/.test(raw))
    )
      throw new ValidationError({
        credentials: 'Use the API credential exactly as issued, without line breaks.',
      });
    result[field] = typeof raw === 'string' && raw.trim() ? raw.trim() : previous[field] || '';
    if (!result[field] && !(id === 'usps' && ['accountNumber', 'crid', 'mid', 'manifestMid'].includes(field)))
      throw new ValidationError({
        credentials: 'Complete all required API credential fields. Existing saved values may be left blank.',
      });
  }
  if (id === 'usps') {
    result.pricingType = ['COMMERCIAL', 'RETAIL', 'CONTRACT'].includes(input.pricingType)
      ? input.pricingType
      : 'COMMERCIAL';
    result.accountType = input.accountType === 'EPS' ? 'EPS' : '';
  }
  return result;
}

// Each API instance owns its services. Concurrent requests share one initialization,
// and shutdown or backup checks can inspect a service without starting it.
function lazyService(initialize) {
  let promise;
  const load = () => (promise ??= initialize());
  load.started = () => promise !== undefined;
  return load;
}

/** Carrier credentials and verified quote records never leave this local backend. */
export function createApi({
  clusterUpdates,
  store,
  security,
  fetchImpl = fetch,
  adapters = { dhl, fedex, ups, usps },
  now = () => Date.now(),
  shipmentStore,
  shippingAdapters,
  printer,
  reportStore,
  registerStore,
  registerCipher,
  paymentLedger,
  mailServicesStore,
  mailServicesCipher,
  staffStore,
  staffCipher,
  requireStaffIdentity = Boolean(store.directory),
  customerAccountsStore,
  customerAccountsCipher,
  importedLabelsStore,
  importedLabelsCipher,
  returnChargesStore,
  returnChargesCipher,
  mailExtrasStore,
  mailExtrasCipher,
  labelDesignerStore,
  labelDesignerCipher,
  carrierCloseoutStore,
  carrierCloseoutCipher,
  notificationsStore,
  notificationsCipher,
  notificationTransport,
  mailboxFormsStore,
  mailboxFormsCipher,
  shelfLabelsStore,
  shelfLabelsCipher,
  practice = null,
  stripeTestOnly = false,
  stripeDemoRegisterConfig,
  backupCipher,
  storeNetwork,
  continuityRuntime,
  storageCipher,
  shipmentCipher,
  reportCipher,
  operationsCipher,
  carrierBillingStore,
  carrierBillingCipher,
  retailTagBatchStore,
  retailTagBatchCipher,
  postageReferenceService,
  postageReferenceDirectory,
  postageReferenceAutoRefresh,
  workDraftsStore,
  workDraftsCipher,
  sealedRescueService,
  commissioningEnvironment,
  commissioningReadbacks,
  commissioningStorage,
  commissioningMode,
  supportHealthSources,
  localAddressDirectory,
  localAddressService,
  addressDatabaseSetupService,
  coordinatedBackground = false,
  restrictPermissions = true,
  storageHealthStatfs,
}) {
  if (storageHealthStatfs !== undefined && typeof storageHealthStatfs !== 'function')
    throw new TypeError('A trusted storage-health statfs callback is required.');
  registerCipher ??= storageCipher;
  mailServicesCipher ??= storageCipher;
  staffCipher ??= storageCipher;
  customerAccountsCipher ??= storageCipher;
  importedLabelsCipher ??= storageCipher;
  returnChargesCipher ??= storageCipher;
  mailExtrasCipher ??= storageCipher;
  labelDesignerCipher ??= storageCipher;
  carrierCloseoutCipher ??= storageCipher;
  notificationsCipher ??= storageCipher;
  mailboxFormsCipher ??= storageCipher;
  shelfLabelsCipher ??= storageCipher;
  backupCipher ??= storageCipher;
  shipmentCipher ??= storageCipher;
  reportCipher ??= storageCipher;
  operationsCipher ??= storageCipher;
  carrierBillingCipher ??= storageCipher;
  workDraftsCipher ??= storageCipher;
  retailTagBatchCipher ??= storageCipher;
  if (practice && store.directory) throw new Error('Practice can use only an isolated memory store.');
  if (typeof requireStaffIdentity !== 'boolean')
    throw new TypeError('The staff identity policy must be explicitly on or off.');
  const stocktakes = lazyService(() =>
    import('./stocktake-api.mjs').then(m =>
      m.createStocktakeApi({
        store,
        resolveIdentifier: resolveCatalogIdentifier,
        getRegister: register.getStore,
        memory: !store.directory,
        cipher: storageCipher || registerCipher,
        restrictPermissions,
        now,
      })
    )
  );
  const migrationMappings = createInventoryMigrationMappings({ store, security, now });
  const workspaceLayouts = createCounterWorkspaceLayouts({ store, now });
  const workDrafts = lazyService(() =>
    import('./work-drafts-api.mjs').then(m =>
      m.createWorkDraftsApi({
        store,
        security,
        workDraftsStore,
        memory: !store.directory,
        cipher: workDraftsCipher || registerCipher,
        restrictPermissions,
        now,
      })
    )
  );
  const receiptBranding = createReceiptBrandingApi({ store, security }),
    storeAppearance = createStoreAppearanceApi({ store, security });
  const ancillarySibling = suffix =>
    store.directory
      ? path.join(path.dirname(store.directory), path.basename(store.directory) + suffix)
      : undefined;
  const effectiveAddressDirectory =
    localAddressDirectory === undefined ? (ancillarySibling('-Address-Data') ?? null) : localAddressDirectory;
  const effectivePostageDirectory =
    postageReferenceDirectory === undefined ? ancillarySibling('-Reference') : postageReferenceDirectory;
  const postageReference = lazyService(() =>
    Promise.resolve(
      postageReferenceService ||
        createPostageReferenceService({
          directory: effectivePostageDirectory,
          fetchImpl,
          now,
          autoRefresh: postageReferenceAutoRefresh ?? (!!store.directory && !practice),
        })
    )
  );
  const postageOptions = () => ({ settings: store.read().settings, pricing: publicShippingPricing(store) });
  const quotes = new Map(),
    latestSearch = new Map(),
    connectionState = new Map(),
    rateSearches = new Map();
  let inFlight = 0,
    configRevision = 0,
    activeMutations = 0,
    restoreActions = 0;
  const catalogReferenceGate = createCatalogReferenceGate();
  const sessionKey = session => session.id || session.csrfToken;
  const getQuote = (id, session) => {
    const record = quotes.get(id),
      key = sessionKey(session);
    if (
      !record ||
      record.session !== key ||
      (!record.handoffCartId && record.requestId !== latestSearch.get(key)) ||
      record.expiresAt <= now() ||
      record.configRevision !== configRevision ||
      record.fingerprint !== JSON.stringify(store.read().settings)
    )
      throw new ShippingError(
        'STALE_QUOTE',
        'This price is no longer current. Find fresh rates for this package.'
      );
    if (record.quote.environment === 'sandbox')
      throw new ShippingError(
        'SANDBOX_QUOTE',
        'This is a sandbox test rate. Production credentials are required before charging a customer.'
      );
    if (record.shipment.shipDate < storeDate(new Date(now()), record.shipment.origin.timeZone))
      throw new ShippingError(
        'STALE_QUOTE',
        'The ship date has passed. Find fresh rates for a current date.'
      );
    return record;
  };
  let register;
  const practiceModule = lazyService(() => import('./practice.mjs'));
  const staff = createStaffApi({
    store,
    security,
    staffStore,
    memory: !store.directory,
    restrictPermissions,
    cipher: staffCipher,
    now,
    identityRequired: requireStaffIdentity,
  });
  const practiceLaunch = createPracticeLaunchAuthorization({
    security,
    staffEngineNow: () => staff.getStoreNow(),
    ownerStore: store,
    now,
    startWorkspace: async options => (await practiceModule()).startPracticeForLaunch(options),
    assertAvailable: () => {
      const data = store.read();
      if (
        practice ||
        restoreActions ||
        data.rescueReviewRequired ||
        data.maintenanceRestorePending ||
        data.restoreReviewRequired
      )
        throw new SecurityError(
          409,
          'Finish the current store setup or recovery before opening a separate Practice workspace.',
          'PRACTICE_UNAVAILABLE'
        );
    },
  });
  const appUpdates = createClusterUpdateApi({ updates: clusterUpdates, security });
  const ownerAccess = createOwnerSecurityApi({ store, security, getStaff: staff.getStore, now });
  const easyPostTest = createEasyPostTestApi({ store, security, fetchImpl, printer, practice, now });
  const authorizeBusiness = async (session, permission, options) => {
    stationFromSession(session);
    if (permission === 'owner') security.requireManager(session);
    const actor = await staff.authorize(session, permission, options);
    if (
      actor.kind === 'owner' ||
      (actor.ownerApproved && !STAFF_PERMISSIONS[actor.role]?.includes(permission))
    )
      security.requireManager(session);
    stationFromSession(session);
    return actor;
  };
  const verifySavedCardPayment = async sale => {
    await squareTerminal.verifySavedPayment(sale);
    await stripeRegister.verifySavedPayment(sale);
  };
  const verifyCardPaymentGuard = async guard => {
    const sale = await guard.reader.get('sales', guard.proof.saleId);
    await verifySavedCardPayment(sale);
    guard.assertCurrent();
    return guard;
  };
  const ledger = paymentLedger || {
    shippingPayment: async job => readShippingPayment(await register.getStore(), job),
    verifyPaidShipment: async (job, saleId) =>
      (await verifyCardPaymentGuard(await readPaidShipmentGuard(await register.getStore(), job, saleId)))
        .proof,
    getPaidShipmentGuard: async job =>
      verifyCardPaymentGuard(await readPaidShipmentGuard(await register.getStore(), job)),
    reservePaidShipment: async (...args) => (await register.getStore()).reservePaidShipment(...args),
    fulfillmentResult: async (...args) => (await register.getStore()).fulfillmentResult(...args),
    verifyPaidManualShipment: async payload =>
      (await verifyCardPaymentGuard(await readPaidManualShipmentGuard(await register.getStore(), payload)))
        .proof,
    getPaidManualShipmentGuard: async payload =>
      verifyCardPaymentGuard(await readPaidManualShipmentGuard(await register.getStore(), payload)),
    reservePaidManualShipment: async (...args) =>
      (await register.getStore()).reservePaidManualShipment(...args),
    completePaidManualShipment: async (...args) =>
      (await register.getStore()).completePaidManualShipment(...args),
    findPaidManualContinuation: async recipe => findPaidManualShipping(await register.getStore(), recipe),
    getPaidManualContinuation: async (saleId, manualId, session) =>
      readPaidManualContinuationGuard(await register.getStore(), saleId, manualId, { session }),
    reserveManualContinuation: async (saleId, manualId, session) => {
      const engine = await register.getStore();
      const proof = await readPaidManualContinuationGuard(engine, saleId, manualId, { session });
      await verifySavedCardPayment(engine.sale(saleId, session));
      proof.assertCurrent();
      return engine.reserveManualContinuation(saleId, manualId, session);
    },
    finishManualContinuation: async (...args) =>
      (await register.getStore()).finishManualContinuation(...args),
  };
  const shipping = createShippingService({
    store,
    security,
    getQuote,
    shipmentStore,
    shipmentCipher,
    restrictPermissions,
    shippingAdapters,
    printer,
    fetchImpl,
    now,
    paymentLedger: ledger,
    isShipmentHandedOver: async id => {
      if ((await operations.getStore()).wasShipmentHandedOver(id)) return true;
      return (await (await mail()).getStore())
        .snapshot()
        .packages.some(row => row.forwarding?.shipmentId === id && row.forwarding.handedToCarrier === true);
    },
  });
  const assistance = createShippingAssistance({ store, getShipmentStore: shipping.getStore, fetchImpl, now }),
    trackingService = createTrackingService({
      getStore: shipping.getStore,
      credentialsNow: job => easyPostCredentials(store.read(), job.carrier),
      enabledNow: () => shippingAssistanceState(store).tracking,
      fetchImpl,
      now,
    });
  const automaticTracking = createTrackingScheduler({
    getStore: shipping.getStore,
    trackingService,
    now,
    credentialsNow: job => easyPostCredentials(store.read(), job.carrier),
    configurationNow() {
      const data = store.read(),
        options = data.shippingAssistance,
        carrier = data.easypost;
      if (
        !options?.tracking ||
        !options.automaticTracking ||
        carrier?.environment !== 'production' ||
        !carrier.apiKey
      )
        return null;
      return createHash('sha256')
        .update(JSON.stringify([options.revision, carrier]))
        .digest('hex');
    },
    accessNow() {
      const data = store.read(),
        network = storeNetwork?.continuityInfo?.();
      if (
        !store.directory ||
        practice ||
        restoreActions ||
        data.maintenanceRestorePending ||
        data.restoreReviewRequired ||
        data.rescueReviewRequired ||
        network?.mode === 'client'
      )
        return false;
      try {
        appUpdates.guard('POST', '/background');
        if (continuityRuntime?.enabled?.()) {
          const context = currentContinuityOperation();
          if (
            !context ||
            context.controller !== continuityRuntime.controller() ||
            !context.operation.open ||
            context.operation.readOnly
          )
            return false;
          context.controller.assertWritable(context.operation);
        } else if (network?.enabled) return false;
      } catch {
        return false;
      }
      return true;
    },
  });
  const mail = lazyService(() =>
    import('./mail-services-api.mjs').then(m =>
      m.createMailServicesApi({
        store,
        security,
        fetchImpl,
        practice,
        getServiceTaxNow: async () => {
          const engine = await register.getStore();
          return () => engine.publicState().settings.taxRules.services?.rateMillionths ?? null;
        },
        mailServicesStore,
        memory: !store.directory,
        restrictPermissions,
        cipher: mailServicesCipher,
        now,
        sourceAdmission: mailSourceAdmission,
        validatePaidSource: async payload => readPaidSourceGuard(await register.getStore(), payload),
        validatePaidSources: async payloads => readPaidSourcesGuard(await register.getStore(), payloads),
        preparePickupDraftGuard: async (reference, session, expected) => {
          session.privateOutputAssertNow?.();
          const originalSession = session.privateOutputSessionIdentity || session,
            engine = await staff.getStore();
          session.privateOutputAssertNow?.();
          const scoped = workDraftRequestSession({ session: originalSession, staffEngine: engine, security });
          scoped.workDraftActorNow('counter');
          return (await workDrafts()).captureEditingGuard(reference, scoped, expected);
        },
      })
    )
  );
  const mailSourceAdmission = createMailSourceAdmission({
    root: store.directory || 'memory-mail-services',
    getMail: async () => (await mail()).getStore(),
    getRegister: () => register.getStore(),
  });
  const utilities = lazyService(() =>
    import('./counter-utilities-api.mjs').then(m =>
      m.createCounterUtilitiesApi({ store, security, getRegisterStore: register.getStore, printer, now })
    )
  );
  const notaryLog = lazyService(() =>
    import('./notary-log-api.mjs').then(m =>
      m.createNotaryLogApi({
        store,
        security,
        memory: !store.directory,
        restrictPermissions,
        cipher: storageCipher || registerCipher,
        now,
      })
    )
  );
  const claims = lazyService(() =>
    import('./claims-api.mjs').then(m =>
      m.createClaimsApi({
        store,
        security,
        memory: !store.directory,
        restrictPermissions,
        cipher: storageCipher || registerCipher,
        now,
      })
    )
  );
  const imported = lazyService(() =>
    import('./imported-labels-api.mjs').then(m =>
      m.createImportedLabelsApi({
        store,
        security,
        importedLabelsStore,
        memory: !store.directory,
        restrictPermissions,
        cipher: importedLabelsCipher,
        printer,
        now,
      })
    )
  );
  const customerImport = lazyService(() =>
    import('./customer-import-api.mjs').then(m =>
      m.createCustomerImportApi({
        store,
        security,
        getCustomerAccounts: async () => (await accounts()).getStore(),
        authorizeOwner: async session => {
          session.privateOutputAssertNow?.();
          const identity = session.privateOutputSessionIdentity ?? session,
            approved = await authorizeBusiness(identity, 'owner'),
            engine = await staff.getStore();
          session.privateOutputAssertNow?.();
          const employee = engine.authorize(
            identity,
            engine.admin(identity).people.length ? 'counter' : 'owner',
            { touch: false }
          );
          return employee?.kind === 'staff' && employee.authenticated === true ? employee : approved;
        },
        now,
      })
    )
  );
  const retailTags = lazyService(() =>
    import('./retail-tag-batches-api.mjs').then(m =>
      m.createRetailTagBatchesApi({
        store,
        security,
        getRegisterStore: register.getStore,
        retailTagBatchStore,
        memory: !store.directory,
        restrictPermissions,
        cipher: retailTagBatchCipher || registerCipher,
        printer,
        now,
      })
    )
  );
  const purchasing = lazyService(() =>
    import('./inventory-purchasing-api.mjs').then(m =>
      m.createInventoryPurchasingApi({
        store,
        security,
        getRegisterStore: register.getStore,
        memory: !store.directory,
        restrictPermissions,
        cipher: registerCipher,
        now,
      })
    )
  );
  const labelDesigner = lazyService(() =>
    import('./label-designer-api.mjs').then(m =>
      m.createLabelDesignerApi({
        store,
        security,
        labelDesignerStore,
        memory: !store.directory,
        restrictPermissions,
        cipher: labelDesignerCipher,
        printer,
        now,
      })
    )
  );
  const mailboxForms = lazyService(() =>
    import('./mailbox-forms-api.mjs').then(m =>
      m.createMailboxFormsApi({
        store,
        security,
        mailboxFormsStore,
        memory: !store.directory,
        restrictPermissions,
        cipher: mailboxFormsCipher,
        now,
        getMailService: async () => (await mail()).getStore(),
      })
    )
  );
  const mailboxIdReport = lazyService(() =>
    import('./mailbox-id-report-api.mjs').then(m =>
      m.createMailboxIdReportApi({
        store,
        security,
        now,
        getMailService: async () => (await mail()).getStore(),
        authorizeOwner: async session => {
          session.privateOutputAssertNow?.(true);
          const who = await authorizeBusiness(session.privateOutputSessionIdentity ?? session, 'owner');
          session.privateOutputAssertNow?.(true);
          return who;
        },
      })
    )
  );
  const closeout = lazyService(() =>
    import('./carrier-closeout-api.mjs').then(m =>
      m.createCarrierCloseoutApi({
        store,
        security,
        closeoutStore: carrierCloseoutStore,
        memory: !store.directory,
        restrictPermissions,
        cipher: carrierCloseoutCipher,
        now,
        fetchImpl,
        getShipmentStore: shipping.getStore,
        withShipmentLock: (id, action) => shipping.withJobLock(id, action),
        verifyPaidShipment: async job => readPaidShipmentGuard(await register.getStore(), job),
      })
    )
  );
  const mailExtras = lazyService(() =>
    import('./mail-services-extras-api.mjs').then(m =>
      m.createMailServicesExtrasApi({
        store,
        security,
        getMailService: async () => (await mail()).getStore(),
        withShipmentLock: (id, action) => shipping.withJobLock(id, action),
        verifyPaidShipment: async ({ shipmentId, origin }) =>
          verifyForwardingPayment({
            job: await (await shipping.getStore()).get(shipmentId),
            origin,
            settings: store.read().settings,
            register: await register.getStore(),
          }),
        extrasStore: mailExtrasStore,
        memory: !store.directory,
        restrictPermissions,
        cipher: mailExtrasCipher,
        now,
      })
    )
  );
  const accounts = lazyService(() =>
    import('./customer-accounts-api.mjs').then(m =>
      m.createCustomerAccountsApi({
        store,
        security,
        customerAccountsStore,
        memory: !store.directory,
        restrictPermissions,
        cipher: customerAccountsCipher,
        now,
        getTaxRules: async () => {
          const s = (await register.getStore()).publicState();
          return { configured: s.configured, revision: s.settings.revision, taxRules: s.settings.taxRules };
        },
        getCatalog: async () => (await register.getStore()).catalog(),
        reserveInvoiceStock: async (payload, session) =>
          (await register.getStore()).reserveInvoiceStock(payload, session),
        lookupInvoiceStock: async payload => (await register.getStore()).lookupInvoiceStock(payload),
        releaseInvoiceStock: async (payload, session) =>
          (await register.getStore()).releaseInvoiceStock(payload, session),
        cardInvoicePending: async id => {
          const engine = await register.getStore();
          return engine.squareInvoicePending(id) || engine.stripeInvoicePending(id);
        },
        lookupSourcePayment: async payload => (await register.getStore()).sourcePayment(payload),
        validatePaidSource: async payload => readPaidSourceGuard(await register.getStore(), payload),
        getFinancialReader: async options => {
          const engine = await register.getStore();
          if (typeof engine.financialSnapshot !== 'function')
            throw new RegisterError(
              'ACCOUNT_HISTORY_READER_REQUIRED',
              'Account history needs its original receipt reader.',
              503
            );
          return engine.financialSnapshot(options);
        },
      })
    )
  );
  const notificationSources = createNotificationSources({
    getBusiness: () => store.read().settings,
    getRegister: async () => register.getStore(),
    getAccounts: async () => (await accounts()).getStore(),
    getMail: async () => (await mail()).getStore(),
    getShipments: shipping.getStore,
    getTracking: id => assistance.tracking(id),
  });
  const carrierBilling = lazyService(() =>
    import('./carrier-billing-api.mjs').then(m =>
      m.createCarrierBillingApi({
        store,
        security,
        getShipmentStore: shipping.getStore,
        getRegisterStore: register.getStore,
        authorizeOwner: session => authorizeBusiness(session, 'owner'),
        now,
        billingStore: carrierBillingStore,
        memory: !store.directory,
        cipher: carrierBillingCipher,
        restrictPermissions,
      })
    )
  );
  const getCarrierBillingStore = async () => (await carrierBilling()).getStore();
  const storeDayCloseout = lazyService(() =>
    import('./store-day-closeout-api.mjs').then(m =>
      m.createStoreDayCloseoutApi({
        security,
        now,
        fetchImpl,
        getRegister: () => register.getStore(),
        getSettings: () => store.read().settings,
        getSquareConfig: () => (practice ? null : store.read().squareTerminal),
        getCarrierBilling: getCarrierBillingStore,
        assertReadable() {
          if (
            restoreActions ||
            store.read().maintenanceRestorePending ||
            store.read().restoreReviewRequired ||
            store.read().rescueReviewRequired
          )
            throw new ShippingError(
              'RESTORE_REVIEW_REQUIRED',
              'Finish recovery and owner review before opening closeout.'
            );
        },
      })
    )
  );
  const notifications = lazyService(() =>
    import('./notifications-api.mjs').then(m =>
      m.createNotificationsApi({
        store,
        security,
        notificationsStore,
        memory: !store.directory,
        restrictPermissions,
        cipher: notificationsCipher,
        transport: notificationTransport,
        now,
        getSources: notificationSources,
        authorizeOwner: async session => {
          session.privateOutputAssertNow?.(true);
          const who = await authorizeBusiness(session.privateOutputSessionIdentity ?? session, 'owner');
          session.privateOutputAssertNow?.(true);
          return who;
        },
        authorizeCounter: async session => {
          session.privateOutputAssertNow?.();
          const who = await authorizeBusiness(session.privateOutputSessionIdentity ?? session, 'counter');
          session.privateOutputAssertNow?.();
          return who;
        },
        assertWritable() {
          if (restoreActions || store.read().maintenanceRestorePending || store.read().restoreReviewRequired)
            throw new ShippingError(
              'RESTORE_REVIEW_REQUIRED',
              'Finish recovery and owner review before email can be prepared or sent.'
            );
        },
      })
    )
  );
  const accountingSources = createAccountingReaderSources({
    getSettings: () => store.read().settings,
    getSettingsReadGuard: () => store.captureAccountingReadGuard(),
    getRegister: () => register.getStore(),
    getAccounts: async () => (await accounts()).getStore(),
    getPurchasing: async () => (await purchasing()).getStore(),
    getStaff: () => staff.getStore(),
    getShipments: shipping.getStore,
    getCarrierBilling: getCarrierBillingStore,
    authorizeNow: session => {
      security.requireManager(session);
      if (typeof session.counterPermissionCheckNow !== 'function')
        throw new ShippingError(
          'ACCOUNTING_OWNER_REQUIRED',
          'Reopen owner access before exporting private records.',
          401
        );
      const actor = session.counterPermissionCheckNow('owner');
      if (actor?.then) {
        actor.catch?.(() => {});
        throw new ShippingError(
          'ACCOUNTING_OWNER_REQUIRED',
          'The original owner check must finish before exporting.',
          401
        );
      }
      if (actor?.kind !== 'owner' || actor.authenticated !== true)
        throw new ShippingError(
          'ACCOUNTING_OWNER_REQUIRED',
          'Owner access ended. Reopen Store setup before exporting.',
          401
        );
      return true;
    },
  });
  const accounting = lazyService(() =>
    import('./accounting-export-reader-api.mjs').then(m =>
      m.createAccountingExportReaderApi({
        security,
        now,
        authorizeOwner: session => authorizeBusiness(session, 'owner'),
        getSources: accountingSources,
        getOptions: () => {
          const s = store.read().settings;
          return {
            businessName: s.businessName || 'ShipSimple',
            timeZone: s.origin?.timeZone || 'America/Los_Angeles',
            staffTimeAvailable: true,
          };
        },
        getGlAccounts: () => store.read().glAccountMappings || null,
        saveGlAccounts: async next => {
          await store.update(data => {
            data.glAccountMappings = next;
          });
        },
        assertReadable() {
          if (restoreActions || store.read().maintenanceRestorePending || store.read().restoreReviewRequired)
            throw new ShippingError(
              'RESTORE_REVIEW_REQUIRED',
              'Finish recovery and owner review before exporting financial records.'
            );
        },
      })
    )
  );
  const withCardLinkedCharge = action => async (options, work) => {
    const { register: engine, cartId, session } = options;
    if (!engine.cart(cartId, session).lines.some(line => line.sourceType)) return work(session);
    const release = await catalogReferenceGate.acquire();
    try {
      return await mailSourceAdmission.withRegister({ ...options, action }, work);
    } finally {
      release();
    }
  };
  const cardOptions = {
    security,
    getRegister: () => register.getStore(),
    fetchImpl,
    now,
    checkPrepared: job => shipping.assertPreparedCurrent(job),
  };
  const squareTerminal = createSquareTerminalApi({
    ...cardOptions,
    store,
    practice,
    withLinkedCharge: withCardLinkedCharge('square-reserve'),
  });
  if (stripeDemoRegisterConfig) {
    requireTestStorageScope();
    if (stripeTestOnly !== true)
      throw new Error('A simulated Stripe register requires an isolated Stripe test profile.');
  }
  const stripeSetup = createStripeTerminalSetup({
    ...cardOptions,
    store,
    practice,
    testOnly: stripeTestOnly === true,
    demoRegisterConfig: stripeDemoRegisterConfig,
  });
  const stripeRegister = createStripeRegisterApi({
    ...cardOptions,
    getConfig: stripeSetup.registerConfig,
    canOperate: () => {
      stripeSetup.canOperate();
      stripeSetup.requireRegister();
    },
    requireOwner: stripeSetup.requireOwner,
    withConfiguration: stripeSetup.withConfiguration,
    withLinkedCharge: withCardLinkedCharge('stripe-reserve'),
  });
  register = createRegisterApi({
    store,
    security,
    squareTerminal,
    stripeTerminal: stripeSetup,
    stripeRegister,
    withMailSourceAdmission: (options, work) => mailSourceAdmission.withRegister(options, work),
    assertPreparedCurrent: job => shipping.assertPreparedCurrent(job),
    withShipmentLock: (id, action) => shipping.withJobLock(id, action),
    resumePreparedCart: async (id, payload, session, engine) => {
      const authNow = () => {
        stationFromSession(session);
        if (typeof session.counterPermissionCheckNow !== 'function')
          throw new RegisterError(
            'REGISTER_HANDOFF_ACCESS_REQUIRED',
            'Sign in again before continuing this sale.',
            401
          );
        const actor = session.counterPermissionCheckNow('counter');
        if (actor && typeof actor.then === 'function') {
          actor.catch?.(() => {});
          throw new RegisterError(
            'REGISTER_HANDOFF_ACCESS_REQUIRED',
            'The current staff check must finish before this sale can move.',
            401
          );
        }
        if (actor?.kind !== 'disabled' && actor?.authenticated !== true)
          throw new RegisterError(
            'REGISTER_HANDOFF_ACCESS_REQUIRED',
            'Sign in again before continuing this sale.',
            401
          );
        return true;
      };
      authNow();
      const before = engine.read().carts[id];
      if (!before)
        throw new RegisterError('REGISTER_CART_NOT_FOUND', 'This unfinished sale was not found.', 404);
      const ids = [
          ...new Set(
            before.lines
              .filter(line => line.shipping && !line.shipping.manual)
              .map(line => line.shipping.shipmentId)
          ),
        ].sort(),
        locked = async (index, work) =>
          index >= ids.length ? work() : shipping.withJobLock(ids[index], () => locked(index + 1, work));
      return locked(0, async () => {
        const guards = new Map();
        for (const shipmentId of ids) {
          const job = await (await shipping.getStore()).get(shipmentId),
            record = job && quotes.get(job.quoteId);
          if (!job || !record)
            throw new RegisterError(
              'REGISTER_HANDOFF_FRESH_PRICE_REQUIRED',
              'This shipping price is no longer available. Review a fresh price before taking payment.',
              409
            );
          getQuote(job.quoteId, { id: record.session });
          const matching = before.lines.filter(line => line.shipping?.shipmentId === shipmentId);
          if (
            !matching.length ||
            matching.some(
              line =>
                line.shipping.quoteId !== job.quoteId ||
                line.shipping.customerTotalCents !== job.customerTotalCents ||
                line.shipping.shipmentFingerprint !== shippingFingerprint(job.shipment) ||
                line.shipping.packingFingerprint !== packingFingerprint(job.packingLines || [])
            )
          )
            throw new RegisterError(
              'REGISTER_HANDOFF_CHANGED',
              'The saved shipping sale changed. Open its current details.',
              409
            );
          guards.set(shipmentId, { job, record, guard: await shipping.prepareUnpaidHandoff(job, session) });
        }
        const currentPrice = entry => {
          authNow();
          if (quotes.get(entry.job.quoteId) !== entry.record)
            throw new RegisterError(
              'REGISTER_HANDOFF_FRESH_PRICE_REQUIRED',
              'This shipping price changed. Review a fresh price before payment.',
              409
            );
          getQuote(entry.job.quoteId, { id: entry.record.session });
          entry.guard.assertCurrent();
          return true;
        };
        const moved = await engine.resumeUnpaidCart(id, payload, session, {
          checkPrepared: job => {
            const entry = guards.get(job.id);
            if (!entry)
              throw new RegisterError(
                'REGISTER_HANDOFF_CHANGED',
                'The shipping sale changed before it could move.',
                409
              );
            currentPrice(entry);
          },
        });
        // The durable cart is the single owner. Job/quote projection follows it;
        // an interrupted second write stays unpaid and can be repaired by resume.
        const assertCartCurrent = () => {
          authNow();
          const current = engine.read().carts[id],
            station = stationFromSession(session);
          if (
            !current ||
            current.status !== 'open' ||
            current.stationId !== station.stationId ||
            current.revision !== moved.revision
          )
            throw new RegisterError(
              'REGISTER_HANDOFF_CHANGED',
              'This sale moved or changed again. Open its current unfinished sale.',
              409
            );
          return true;
        };
        try {
          for (const entry of guards.values()) {
            assertCartCurrent();
            currentPrice(entry);
            await entry.guard.commit({ requestId: payload.requestId, assertCartCurrent });
            assertCartCurrent();
            Object.assign(entry.record, { session: sessionKey(session), handoffCartId: id });
          }
          const finished = ids.length
            ? await engine.finishUnpaidResume(
                id,
                { requestId: payload.requestId, expectedRevision: moved.revision },
                session
              )
            : engine.cart(id, session);
          return { ...finished, handoffShipmentIds: ids };
        } catch (error) {
          if (error.code === 'REGISTER_HANDOFF_CHANGED') throw error;
          throw new RegisterError(
            'REGISTER_HANDOFF_SYNC_PENDING',
            'This sale is saved at this register, but its shipping checks did not finish. Choose Continue here again before payment; no label was bought or printed.',
            409
          );
        }
      });
    },
    registerStore,
    memory: !store.directory,
    restrictPermissions,
    cipher: registerCipher,
    now,
    verifyShipment: async id => (await shipping.getStore()).get(id),
    getShipmentPaymentReadGuard: async (id, options) => {
      options.authorizeNow();
      const jobs = await shipping.getStore();
      options.authorizeNow();
      if (typeof jobs.getTrackingReadGuard !== 'function')
        throw new RegisterError(
          'REGISTER_SHIPPING_PAYMENT_INCOMPLETE',
          'This shipment needs its supported original payment lookup. Review saved receipts before collecting payment again.',
          503
        );
      return jobs.getTrackingReadGuard(id, options);
    },
    resolveSource: async payload => {
      if (payload.sourceType === 'customer-accounts') return (await accounts()).getChargeForSale(payload);
      if (payload.sourceType === 'mail-services') return mailSourceAdmission.resolveSource(payload);
      throw new RegisterError('REGISTER_INVALID_SOURCE', 'Choose a saved service or invoice charge.');
    },
    verifyManualShipping: async payload => {
      const data = store.read(),
        carrier = payload.carrier,
        serviceName = typeof payload.serviceName === 'string' ? payload.serviceName.trim() : '';
      if (data.restoreReviewRequired || data.maintenanceRestorePending)
        throw new RegisterError(
          'RESTORE_REVIEW_REQUIRED',
          'Finish store recovery and the owner review before taking a new shipping payment.',
          409
        );
      if (data.shippingHold)
        throw new RegisterError(
          'PURCHASE_ON_HOLD',
          'A carrier purchase or uncertain result needs checking before taking another shipping payment.',
          409
        );
      if (
        !(
          ['fedex', 'ups'].includes(carrier) ||
          (['usps', 'dhl'].includes(carrier) && data.easypost?.optionalCarriers?.[carrier] === true)
        ) ||
        !serviceName ||
        serviceName.length > 100 ||
        /[\u0000-\u001f<>]/.test(serviceName) ||
        !Number.isSafeInteger(payload.carrierCostCents) ||
        payload.carrierCostCents <= 0 ||
        payload.carrierCostCents > MONEY_LIMIT
      )
        throw new RegisterError(
          'REGISTER_INVALID_MANUAL_SHIPPING',
          'Choose an enabled carrier, its service and the actual carrier website cost before store markup.'
        );
      const rawShipment = {
          ...payload.shipment,
          ...(payload.recipientContact ? { recipientContact: payload.recipientContact } : {}),
        },
        shipment = normalizeShipment(
          rawShipment,
          data.settings,
          storeDate(new Date(now()), data.settings.origin?.timeZone || 'America/Los_Angeles')
        ),
        pieces = getShipmentPackages(shipment);
      if (pieces.length > 1 && payload.allBoxesConfirmed !== true)
        throw new RegisterError(
          'REGISTER_ALL_BOXES_REQUIRED',
          'Confirm the entered carrier cost covers every box in this shipment.'
        );
      const packing = calculatePackingTotals(
        payload.packingLines || [],
        getPackingCatalog(store, { includeCosts: true })
      );
      if (packing.lines.length && payload.packingCatalogRevision !== packing.catalogRevision)
        throw new RegisterError(
          'REGISTER_PACKING_CHANGED',
          'Packing prices changed. Review the selected packing before taking payment.',
          409
        );
      const price = calculateShippingPrice(
        payload.carrierCostCents,
        carrier,
        serviceName,
        data.settings,
        data.shippingPricing
      );
      if (!price)
        throw new RegisterError('REGISTER_PRICING_REQUIRED', 'A manager must check the shipping markup.');
      const canonical = {
        carrier,
        serviceName,
        carrierCostCents: payload.carrierCostCents,
        shipment,
        shippingCustomerTotalCents: price.totalCents,
        packingLines: publicPackingLines(packing.lines),
        markupPercent: data.settings.markupPercent,
        flatFee: data.settings.flatFee,
        ...(price.pricingRuleId
          ? { pricingRuleId: price.pricingRuleId, pricingRuleRevision: price.pricingRuleRevision }
          : {}),
      };
      return {
        ...canonical,
        rawShipment,
        packing,
        totalCents: price.totalCents + packing.packingTotalCents,
        shipmentFingerprint: shippingFingerprint(shipment),
        canonicalFingerprint: createHash('sha256').update(JSON.stringify(canonical)).digest('hex'),
      };
    },
    verifyQuote: async (payload, session) => {
      const record = getQuote(payload.quoteId, session),
        job = payload.shipmentId ? await (await shipping.getStore()).get(payload.shipmentId) : null;
      if (job) shipping.assertPreparedCurrent(job);
      const lines =
          payload.packingLines ??
          job?.packingLines?.map(({ itemId, quantity }) => ({ itemId, quantity })) ??
          [],
        packing = calculatePackingTotals(lines, getPackingCatalog(store, { includeCosts: true }));
      if (
        packing.lines.length &&
        (payload.packingCatalogRevision ?? job?.packingCatalogRevision) !== packing.catalogRevision
      )
        throw new ShippingError(
          'PACKING_PRICE_CHANGED',
          'Packing prices changed. Review the current packing total before taking payment.'
        );
      const packingProof = JSON.stringify(packing),
        assertCurrent = () => {
          if (getQuote(payload.quoteId, session) !== record)
            throw new ShippingError(
              'STALE_QUOTE',
              'Choose the current shipping price before taking payment.'
            );
          const latest = calculatePackingTotals(lines, getPackingCatalog(store, { includeCosts: true }));
          if (latest.catalogRevision !== packing.catalogRevision || JSON.stringify(latest) !== packingProof)
            throw new ShippingError(
              'PACKING_PRICE_CHANGED',
              'Packing prices changed. Review the current total before taking payment.'
            );
        };
      assertCurrent();
      return {
        quote: record.quote,
        shipment: record.shipment,
        packing,
        totalCents: record.quote.totalCents + packing.packingTotalCents,
        expiresAt: record.expiresAt,
        assertCurrent,
      };
    },
  });
  const counter = createCounterApi({
    store,
    security,
    fetchImpl,
    now,
    getShipmentStore: shipping.getStore,
    getIdentifierRegister: register.getStore,
    reportStore,
    reportCipher,
    restrictPermissions,
    localAddressDirectory: effectiveAddressDirectory,
    localAddressService,
  });
  const overview = lazyService(() =>
    import('./shipping-overview-api.mjs').then(m =>
      m.createShippingOverviewApi({
        store,
        security,
        getShipmentStore: shipping.getStore,
        getFinancialReader: async options => {
          const engine = await register.getStore();
          if (typeof engine.financialSnapshot !== 'function')
            throw new ShippingError(
              'SHIPPING_OVERVIEW_READER_REQUIRED',
              'This shipping view needs its original saved-record reader.',
              503
            );
          return engine.financialSnapshot(options);
        },
        now,
        assertAvailable: () => {
          if (restoreActions)
            throw new ShippingError(
              'RESTORE_RESTART_REQUIRED',
              'Finish recovery before reading shipping figures.',
              409
            );
        },
      })
    )
  );
  const shelfLabels = lazyService(() =>
    import('./package-shelf-labels-api.mjs').then(m =>
      m.createPackageShelfLabelsApi({
        store,
        security,
        getMailService: async () => (await mail()).getStore(),
        shelfLabelsStore,
        memory: !store.directory,
        restrictPermissions,
        cipher: shelfLabelsCipher,
        printer,
        now,
      })
    )
  );
  const website = createWebsiteWorkflow({
    store,
    security,
    now,
    getShipmentStore: shipping.getStore,
    paymentLedger: ledger,
  });
  const addressSetup = lazyService(() =>
    addressDatabaseSetupService
      ? Promise.resolve(addressDatabaseSetupService)
      : effectiveAddressDirectory
        ? import('./address-database-setup.mjs').then(m =>
            m.createAddressDatabaseSetup({
              directory: effectiveAddressDirectory,
              withReplacement: work => counter.withLocalAddressReplacement(work),
            })
          )
        : Promise.resolve({
            status: () => ({
              phase: 'unavailable',
              message: 'The full offline address list is set up in the Windows store app.',
            }),
            start() {
              throw new ShippingError(
                'ADDRESS_SETUP_UNAVAILABLE',
                'Set up the offline address list in the Windows store app.',
                409
              );
            },
            close() {},
          })
  );
  function addressSetupOwner(session) {
    session?.privateOutputAssertNow?.(true);
    security.requireManager(session);
    const proof = session.counterPermissionCheckNow?.('owner');
    if (proof?.then) {
      proof.catch?.(() => {});
      throw new ShippingError(
        'ADDRESS_SETUP_OWNER_REQUIRED',
        'Unlock owner access before changing address lookup.',
        401
      );
    }
    if (session.counterPermissionCheckNow && (proof?.kind !== 'owner' || proof.authenticated !== true))
      throw new ShippingError(
        'ADDRESS_SETUP_OWNER_REQUIRED',
        'Unlock owner access before changing address lookup.',
        401
      );
  }
  const operations = createOperationsApi({
    store,
    security,
    now,
    getShipmentStore: shipping.getStore,
    memory: !store.directory,
    cipher: operationsCipher,
    restrictPermissions,
    getImportedLabelsStore: async () => (await imported()).getStore(),
    getMailServicesStore: async () => (await mail()).getStore(),
    getCarrierCloseoutStore: async () => (await closeout()).getStore(),
    getRegisterStore: register.getStore,
    withShipmentLock: (id, work) => shipping.withJobLock(id, work),
    preparePickupDraftGuard: async (reference, session, expected) => {
      session.privateOutputAssertNow?.();
      const originalSession = session.privateOutputSessionIdentity || session,
        engine = await staff.getStore();
      session.privateOutputAssertNow?.();
      const scoped = workDraftRequestSession({ session: originalSession, staffEngine: engine, security });
      scoped.workDraftActorNow('counter');
      return (await workDrafts()).captureCarrierPickupGuard(reference, scoped, expected);
    },
  });
  const storeReports = createStoreReportsApi({
    getSettings: () => store.read().settings,
    getRegister: register.getStore,
    getOperations: operations.getStore,
    getMail: async () => (await mail()).getStore(),
    getShipments: async () => (await shipping.getStore()).listAll(),
    now,
    send,
  });
  const returnCharges = createReturnChargesApi({
    store,
    security,
    getRegister: register.getStore,
    getOperations: operations.getStore,
    memory: !store.directory,
    returnChargesStore,
    returnChargesCipher,
    restrictPermissions,
    now,
  });
  const backups = lazyService(() =>
    createBackupService({
      store,
      cipher: backupCipher,
      restrictPermissions,
      now,
      isBusy: async () => {
        if (activeMutations || catalogReferenceGate.pending) return true;
        const records = await (await shipping.getStore()).listAll(),
          reg = await register.getStore(),
          importedBusy = imported.started() ? await (await imported()).isBusy() : false,
          extrasStore = mailExtras.started() ? await (await mailExtras()).getStore() : null,
          purchasingStore = purchasing.started() ? await (await purchasing()).getStore() : null,
          designerBusy = labelDesigner.started() ? await (await labelDesigner()).isBusy() : false,
          closeoutBusy = closeout.started() ? (await closeout()).busy() : false,
          notificationsBusy = notifications.started() ? await (await notifications()).isBusy() : false,
          mailboxFormsBusy = mailboxForms.started() ? await (await mailboxForms()).isBusy() : false,
          shelfLabelsBusy = shelfLabels.started() ? await (await shelfLabels()).isBusy() : false;
        return (
          activeMutations > 0 ||
          catalogReferenceGate.pending > 0 ||
          (carrierBilling.started() && (await carrierBilling()).isBusy()) ||
          printer?.busy?.() ||
          reg.busy?.() ||
          importedBusy ||
          extrasStore?.busy() ||
          purchasingStore?.busy() ||
          designerBusy ||
          closeoutBusy ||
          notificationsBusy ||
          mailboxFormsBusy ||
          shelfLabelsBusy ||
          returnCharges.isBusy() ||
          records.some(record => record.status === 'purchasing' || record.printStatus === 'printing')
        );
      },
    })
  );
  const backupApi = lazyService(() =>
    backups().then(service => createBackupApi({ backups: service, security }))
  );
  const supportHealth = lazyService(() =>
    import('./support-health-api.mjs').then(module =>
      module.createSupportHealthApi({
        now,
        sources: async access => {
          access.check();
          if (supportHealthSources) return supportHealthSources(access);
          return {
            getRegister: register.getStore,
            getCapacity: async () =>
              (await backups()).capacityStatus(undefined, { authorizeNow: access.check }),
            getBackup: async () => (await backups()).status(),
            getRecovery: async () => {
              const service = await backups();
              return service.recoveryStatus?.(undefined, { authorizeNow: access.check });
            },
            getTrial: async () => {
              const service = await commissioning(),
                engine = await staff.getStore();
              access.check();
              return service.service.status(
                createCommissioningAccess({ session: access.session, staffEngine: engine, security })
              );
            },
            getQueue: () => printer?.supportStatus?.({ assertCurrent: access.check }),
            getStations: () => {
              const mode = storeNetwork?.service?.publicState?.().mode;
              return mode && mode !== 'standalone'
                ? storeNetwork.service.stationCatalog().stations
                : [{ id: access.station.stationId, name: access.station.stationName, main: true }];
            },
            getBilling: async () => (await (await carrierBilling()).getStore()).read(),
            getOperations: async () => (await operations.getStore()).read(),
            getRelease: async () => (await import('./release-compatibility.mjs')).RUNNING_RELEASE,
            getSettings: () => {
              const data = store.read();
              return {
                ...data.settings,
                restoreReviewRequired: !!data.restoreReviewRequired,
                rescueReviewRequired: !!data.rescueReviewRequired,
              };
            },
          };
        },
      })
    )
  );
  const rescueApi = lazyService(() =>
    import('./sealed-rescue.mjs').then(async module => {
      const rescue = sealedRescueService
        ? await sealedRescueService
        : await module.createSealedRescueService({
            store,
            cipher: backupCipher,
            restrictPermissions,
            now,
            getBackups: backups,
            getShipments: shipping.getStore,
          });
      const routes = await import('./sealed-rescue-api.mjs');
      return routes.createSealedRescueApi({ rescue, security });
    })
  );
  const contentsReviews = lazyService(() =>
    import('./contents-reviews-api.mjs').then(module =>
      module.createContentsReviewsApi({
        store,
        getPrograms: async () => (await carrierCapabilities()).storage,
        cipher: storageCipher || backupCipher,
        restrictPermissions,
        now,
      })
    )
  );
  const carrierCapabilities = lazyService(() =>
    import('./carrier-capabilities-api.mjs').then(module =>
      module.createCarrierCapabilitiesApi({
        store,
        cipher: storageCipher || backupCipher,
        restrictPermissions,
        now,
      })
    )
  );
  const commissioning = lazyService(() =>
    import('./commissioning-api.mjs').then(module =>
      module.createCommissioningApi({
        store,
        security,
        cipher: storageCipher || backupCipher,
        restrictPermissions,
        now,
        mode: practice || !store.directory ? 'rehearsal' : commissioningMode || 'production',
        storage: commissioningStorage,
        environment: commissioningEnvironment,
        getRegister: register.getStore,
        printer,
        storeNetwork,
        getReadbacks: commissioningReadbacks,
        getRecoveryStatus: async access => {
          const service = await backups();
          return service.recoveryStatus
            ? service.recoveryStatus(undefined, { authorizeNow: () => access.check() })
            : null;
        },
      })
    )
  );
  const setupGuide = createSetupGuideApi({
    store,
    security,
    now,
    getRegister: register.getStore,
    getMailServices: async () => (await mail()).getStore(),
    getCustomerAccounts: async () => (await accounts()).getStore(),
    getOperations: operations.getStore,
    getShipmentStore: shipping.getStore,
    getBackupStatus: async () => (await backups()).status(),
    shippingState: shipping.publicState,
    easypostState: () => easyPostPublicState(store.read()),
  });
  const printerRoutingApi = lazyService(() =>
    import('./printer-routing.mjs').then(m =>
      m.createPrinterRoutingApi({
        store,
        security,
        getRegisterStore: register.getStore,
        now,
        getLocalStationId: () => storeNetwork?.localContext?.().stationId ?? PRIMARY_STATION_ID,
        ...(printer?.sendRawPrinterBytes && {
          listPrintersImpl: printer.listPrinters,
          sendRawImpl: printer.sendRawPrinterBytes,
          printImageImpl: printer.printImageToWindowsPrinter,
        }),
      })
    )
  );
  const kioskQueueApi = lazyService(() =>
    import('./kiosk-queue.mjs').then(m => m.createKioskQueueApi({ store, security, now }))
  );
  const catalogVisualsApi = lazyService(() =>
    import('./catalog-visuals.mjs').then(m =>
      m.createCatalogVisualsApi({ directory: ancillarySibling('-Visuals') ?? null, security, now })
    )
  );
  const easyPostServicesApi = lazyService(() =>
    import('./easypost-services.mjs').then(m =>
      m.createEasyPostServicesApi({ directory: ancillarySibling('-Visuals') ?? null, security, now })
    )
  );
  let sqliteIndexInstance = null,
    sqliteIndexLastSync = 0;
  async function getSqliteIndex({ forceRebuild = false } = {}) {
    if (!sqliteIndexInstance) {
      const { createSqliteSearchIndex } = await import('./sqlite-index.mjs');
      // Rebuild from the protected records. Never persist a plaintext copy of
      // names, tracking numbers and sale details next to a Windows store.
      sqliteIndexInstance ??= createSqliteSearchIndex({ now });
    }
    if (forceRebuild || now() - sqliteIndexLastSync > 15000) {
      const [regEngine, opsEngine, shipEngine, mailEngine, claimsEngine] = await Promise.all([
        register.getStore().catch(() => null),
        operations.getStore().catch(() => null),
        shipping.getStore().catch(() => null),
        mail()
          .then(m => m.getStore())
          .catch(() => null),
        claims()
          .then(c => c.getStore?.())
          .catch(() => null),
      ]);
      const shipments = shipEngine ? await shipEngine.listAll().catch(() => []) : [];
      const regData = regEngine?.read?.() || {};
      const sales = Object.values(regData.sales || {});
      const opsData = opsEngine?.read?.() || {};
      const intakes = Array.isArray(opsData.intakes) ? opsData.intakes : [];
      const mailData = mailEngine?.snapshot?.() || mailEngine?.read?.() || {};
      const mailHolds = Array.isArray(mailData.packages)
        ? mailData.packages
        : Array.isArray(mailData.holds)
          ? mailData.holds
          : [];
      const claimsData = claimsEngine?.read?.() || {};
      const claimsList = Array.isArray(claimsData.claims) ? claimsData.claims : [];
      sqliteIndexInstance.rebuild({ shipments, sales, intakes, mailHolds, claims: claimsList });
      sqliteIndexLastSync = now();
    }
    return sqliteIndexInstance;
  }
  if (store.directory && !coordinatedBackground) {
    backups()
      .then(service => service.start())
      .catch(() => {});
    notifications()
      .then(service => service.start())
      .catch(() => {});
    automaticTracking.start();
  }
  const publicState = async session => {
    const staffState = await staff.publicState(session);
    const data = store.read();
    return {
      app: 'shipsimple',
      version: APP_VERSION,
      ...(practice ? { practice: structuredClone(practice) } : {}),
      csrfToken: session.csrfToken,
      restoreReviewRequired: !!data.restoreReviewRequired,
      rescueReviewRequired: !!data.rescueReviewRequired,
      restorePending: !!data.maintenanceRestorePending,
      manager: {
        configured: !!data.managerPinHash,
        credentialEpoch: publicOwnerCredentialEpoch(data),
        unlocked: !!session.managerUnlocked,
        expiresAt: session.managerUnlocked ? session.managerUntil : 0,
        ...(session.managerUnlocked
          ? { leaseId: session.managerLeaseId, idleMinutes: MANAGER_IDLE_MINUTES }
          : {}),
      },
      settings: data.settings,
      dailyWorkspace: publicCounterWorkspaceLayout(data, {
        staffId: staffState.current?.id,
        identityRequired: staffState.signInRequired,
      }),
      storeBranding: publicStoreBranding(data),
      shipping: shipping.publicState(),
      counter: await counter.publicState(),
      shippingPricing: publicShippingPricing(store),
      shippingAssistance: shippingAssistanceState(store),
      easypost: easyPostPublicState(data),
      register: await register.publicState(session),
      station: storeNetwork?.publicStation?.(session) || {
        id: stationFromSession(session).stationId,
        name: stationFromSession(session).stationName,
        shared: false,
      },
      staff: staffState,
      customerAccounts: await (await accounts()).publicState(),
      carriers: IDS.map(id => ({
        id,
        name: NAMES[id],
        configured: easyPostPublicState(data).configured
          ? !!easyPostCredentials(data, id)
          : !!data.carriers?.[id]?.clientId || !!data.carriers?.[id]?.username,
        environment:
          easyPostCredentials(data, id)?.environment || data.carriers?.[id]?.environment || 'production',
        pricingType: data.carriers?.[id]?.pricingType || null,
        accountType: data.carriers?.[id]?.accountType || null,
        ...connectionState.get(id),
      })),
    };
  };
  const prune = () => {
    for (const job of rateSearches.values()) if (job.expiresAt <= now()) cancelRateSearch(job);
    for (const [id, q] of quotes) if (q.expiresAt <= now()) quotes.delete(id);
    if (quotes.size > 1000) {
      for (const [id, q] of quotes) {
        if (quotes.size <= 1000) break;
        if (!q.handoffCartId) quotes.delete(id);
      }
      for (const id of quotes.keys()) {
        if (quotes.size <= 1500) break;
        quotes.delete(id);
      }
    }
  };

  function cancelRateSearch(job) {
    if (job.cancelled) return;
    job.cancelled = true;
    job.controller.abort();
    if (latestSearch.get(job.key) === job.requestId) latestSearch.delete(job.key);
    for (const [id, record] of quotes) if (record.requestId === job.requestId) quotes.delete(id);
    rateSearches.delete(job.requestId);
  }
  function rateSearchSnapshot(job, session) {
    if (!job || job.key !== sessionKey(session))
      throw new ShippingError(
        'RATE_SEARCH_NOT_FOUND',
        'This rate search was not found. Enter the current shipment to find prices.',
        404
      );
    if (store.read().maintenanceRestorePending || restoreActions)
      throw new ShippingError('RESTORE_RESTART_REQUIRED', 'Finish recovery before finding prices.');
    if (
      job.cancelled ||
      latestSearch.get(job.key) !== job.requestId ||
      job.searchRevision !== configRevision ||
      job.fingerprint !== JSON.stringify(store.read().settings)
    )
      throw new ShippingError(
        'SUPERSEDED',
        'The shipment or store setup changed. Find prices for the current details.'
      );
    if (job.expiresAt <= now())
      throw new ShippingError('STALE_QUOTE', 'These prices expired. Find current prices.');
    if (job.failed)
      throw new ShippingError(
        'RATE_SEARCH_FAILED',
        'This search could not finish. Find current prices again.'
      );
    return {
      requestId: job.requestId,
      createdAt: job.createdAt,
      expiresAt: job.expiresAt,
      quotes: [...job.results].sort(
        (a, b) => a.totalCents - b.totalCents || a.serviceName.localeCompare(b.serviceName)
      ),
      carriers: [...job.statuses].sort((a, b) => IDS.indexOf(a.id) - IDS.indexOf(b.id)),
      markupPercent: store.read().settings.markupPercent,
      flatFee: store.read().settings.flatFee,
      completed: job.completed,
      pendingCount: job.statuses.filter(row => row.status === 'pending').length,
      revision: job.revision,
      packageCount: job.packageCount,
    };
  }
  function beginRateSearch(payload, session) {
    if (inFlight >= 3)
      throw new ShippingError('BUSY', 'Other rate searches are finishing. Try again in a moment.', 429);
    const data = store.read(),
      shipment = normalizeShipment(
        payload,
        data.settings,
        storeDate(new Date(now()), data.settings.origin?.timeZone || 'America/Los_Angeles')
      ),
      fingerprint = JSON.stringify(data.settings),
      packageCount = getShipmentPackages(shipment).length;
    assertAutomaticContents(shipment);
    const useEasyPost = easyPostPublicState(data).configured,
      rateIds = useEasyPost
        ? EASYPOST_CARRIERS.filter(
            id => ['fedex', 'ups'].includes(id) || data.easypost?.optionalCarriers?.[id] === true
          )
        : IDS;
    if (!useEasyPost && !IDS.some(id => data.carriers[id]))
      throw new ShippingError(
        'NO_CARRIERS',
        'Connect a carrier account in Store setup before finding automatic prices.'
      );
    const requestId = randomUUID(),
      key = sessionKey(session),
      searchRevision = configRevision;
    prune();
    for (const old of rateSearches.values()) if (old.key === key) cancelRateSearch(old);
    if (rateSearches.size >= 64)
      throw new ShippingError('BUSY', 'Other rate searches are finishing. Try again in a moment.', 429);
    latestSearch.set(key, requestId);
    const createdAt = now(),
      expiresAt = createdAt + TTL,
      results = [],
      statuses = rateIds.map(id => ({
        id,
        status: (useEasyPost ? easyPostCredentials(data, id) : data.carriers[id])
          ? 'pending'
          : 'not_configured',
        message: (useEasyPost ? easyPostCredentials(data, id) : data.carriers[id])
          ? 'Checking this carrier…'
          : 'Connect this carrier in Store setup.',
      })),
      controller = new AbortController(),
      job = {
        requestId,
        key,
        createdAt,
        expiresAt,
        searchRevision,
        fingerprint,
        results,
        statuses,
        controller,
        completed: false,
        cancelled: false,
        revision: 0,
        packageCount,
      };
    rateSearches.set(requestId, job);
    const current = () =>
      !job.cancelled &&
      latestSearch.get(key) === requestId &&
      configRevision === searchRevision &&
      JSON.stringify(store.read().settings) === fingerprint;
    const providerFetch = (url, init = {}) =>
      fetchImpl(url, {
        ...init,
        signal: init.signal ? AbortSignal.any([init.signal, controller.signal]) : controller.signal,
      });
    const status = value => {
      const index = statuses.findIndex(item => item.id === value.id);
      if (index >= 0) statuses[index] = value;
      job.revision++;
    };
    inFlight++;
    job.done = (async () => {
      try {
        await Promise.all(
          rateIds.map(async id => {
            const credentials = useEasyPost ? easyPostCredentials(data, id) : data.carriers[id];
            if (!credentials) return;
            try {
              const response = await (useEasyPost ? getEasyPostRates : adapters[id])(shipment, credentials, {
                fetchImpl: providerFetch,
                timeoutMs: 12000,
                now,
              });
              if (!current()) return;
              const seen = new Set();
              let count = 0;
              for (const rate of response.rates || []) {
                if (packageCount > 1 && rate.packageCount !== packageCount) continue;
                if (
                  rate.carrier !== id ||
                  rate.currency !== 'USD' ||
                  !Number.isSafeInteger(rate.baseCents) ||
                  rate.baseCents <= 0 ||
                  rate.baseCents > MONEY_LIMIT ||
                  !rate.serviceName ||
                  !rate.serviceCode
                )
                  continue;
                const duplicate = `${rate.serviceCode}:${rate.baseCents}`;
                if (seen.has(duplicate)) continue;
                seen.add(duplicate);
                const price = calculateShippingPrice(
                  rate.baseCents,
                  id,
                  rate.serviceCode,
                  data.settings,
                  data.shippingPricing
                );
                if (!price) continue;
                const quote = {
                  id: randomUUID(),
                  carrier: id,
                  provider: useEasyPost ? 'easypost' : 'direct',
                  packageCount,
                  purchaseSupported: useEasyPost
                    ? rate.purchaseSupported === true
                    : !shipment.sender && !(id === 'usps' && packageCount > 1),
                  serviceCode: String(rate.serviceCode).slice(0, 100),
                  serviceName: String(rate.serviceName).slice(0, 150),
                  ...price,
                  currency: 'USD',
                  deliveryDays:
                    Number.isSafeInteger(rate.deliveryDays) &&
                    rate.deliveryDays > 0 &&
                    rate.deliveryDays <= 365
                      ? rate.deliveryDays
                      : null,
                  deliveryDate: typeof rate.deliveryDate === 'string' ? rate.deliveryDate.slice(0, 30) : null,
                  deliveryText:
                    typeof rate.deliveryText === 'string' ? rate.deliveryText.slice(0, 200) : null,
                  pricingBasis: ['account', 'retail', 'commercial', 'contract'].includes(rate.pricingBasis)
                    ? rate.pricingBasis
                    : 'account',
                  environment: credentials.environment,
                  createdAt,
                  expiresAt,
                  warnings: [...new Set([...(rate.warnings || []), ...(response.warnings || [])])]
                    .filter(s => typeof s === 'string')
                    .map(s => s.slice(0, 400)),
                };
                if (packageCount > 1)
                  quote.warnings.unshift(
                    `Total for all ${packageCount} boxes to this recipient. Store markup and handling are applied once to this shipment.`
                  );
                if (shipment.sender && !useEasyPost)
                  quote.warnings.push(
                    'Finish this shipment on the carrier website. Check the customer return address separately from the store address where the package ships from, then save the finished shipment here.'
                  );
                else if (!quote.purchaseSupported)
                  quote.warnings.push(
                    'Complete and print these USPS boxes on the USPS website, then save their completion together in ShipSimple. Direct grouped USPS purchases are not enabled.'
                  );
                if (credentials.environment === 'sandbox')
                  quote.warnings.unshift('SANDBOX TEST RATE — do not charge a customer from this result.');
                if (shipment.destination.countryCode !== 'US')
                  quote.warnings.push(
                    'Import duties, taxes, customs brokerage and destination charges may be additional. Confirm them with the carrier.'
                  );
                results.push(quote);
                quotes.set(quote.id, {
                  quote,
                  session: key,
                  requestId,
                  fingerprint,
                  expiresAt,
                  shipment,
                  configRevision: searchRevision,
                  carrierOptions: structuredClone(rate.carrierOptions || {}),
                });
                count++;
              }
              const state = { lastSuccessAt: count ? now() : null, lastError: null };
              connectionState.set(id, state);
              status({
                id,
                status: count ? 'ready' : 'no_services',
                count,
                message: count
                  ? `${count} service${count === 1 ? '' : 's'} returned${credentials.environment === 'sandbox' ? ' · sandbox' : ''}.`
                  : 'No supported USD services were returned for this shipment.',
              });
            } catch (error) {
              if (!current()) return;
              const allowed = [
                'AUTH_FAILED',
                'RATE_LIMITED',
                'TIMEOUT',
                'NETWORK_ERROR',
                'CARRIER_UNAVAILABLE',
                'SHIPMENT_REJECTED',
                'INVALID_RESPONSE',
                'UNSUPPORTED_OPTION',
                'UNSUPPORTED_OPTIONS',
                'UNSUPPORTED_SHIPMENT',
                'NO_RATES',
                'ACCOUNT_RATE_UNAVAILABLE',
                'ACCOUNT_RATES_UNAVAILABLE',
                'OPTION_NOT_CONFIRMED',
                'SETUP_REQUIRED',
                'INVALID_CREDENTIALS',
                'INVALID_SHIPMENT',
                'EASYPOST_INTERNATIONAL_REQUIRES_WEBSITE',
              ];
              const message =
                error?.name === 'CarrierError'
                  ? String(error.message).slice(0, 500)
                  : 'This carrier could not return rates. Check the connection and shipment details, or use its website.';
              const code = allowed.includes(error?.code) ? error.code : 'CARRIER_ERROR';
              connectionState.set(id, {
                lastError: message,
                lastSuccessAt: connectionState.get(id)?.lastSuccessAt || null,
              });
              status({ id, status: 'error', message, code });
            }
          })
        );
      } catch {
        job.failed = true;
      } finally {
        inFlight--;
        job.completed = true;
        job.revision++;
        if (!current())
          for (const [id, record] of quotes) if (record.requestId === requestId) quotes.delete(id);
      }
    })();
    return job;
  }
  const handleApi = async function api(req, res, url, { session }) {
    if (!url.pathname.startsWith('/api/')) return false;
    appUpdates.guard(req.method, url.pathname);
    const staffTask = delegatedStaffTask(req.method, url);
    const closeoutStaff =
      staffTask?.permission === 'reports' && session.managerUnlocked
        ? staff.getStoreNow()?.publicState(session)
        : null;
    const localCloseout =
      hasDelegatedPermission(closeoutStaff, 'reports', now()) &&
      !closeoutStaff.permissions.includes('cost_view');
    const staffTaskOwner = !!(
      staffTask &&
      (staffTask.ownerOnly || (session.managerUnlocked && !localCloseout))
    );
    const permission = staffTask
      ? staffTaskOwner
        ? 'owner'
        : staffTask.permission
      : staffPermission(req.method, url);
    const checkTaskProof = actor => {
      if (
        staffTask &&
        !staffTaskOwner &&
        (actor?.kind !== 'staff' ||
          actor.authenticated !== true ||
          !Number.isSafeInteger(actor.policyRevision) ||
          !actor.permissions?.includes(permission))
      )
        throw new StaffError(
          'STAFF_PERMISSION_DENIED',
          'Ask the owner to give your employee account permission for this task.',
          403
        );
      return actor;
    };
    let countedMutation = false,
      countedRestore = false,
      requestActor,
      requestSession = session,
      ownerAccessSession = session,
      backupAccessSession = session,
      releaseCatalogReferences,
      rescueRequestAccess,
      commissioningAccess,
      stocktakeAccess,
      identifierRequestAccess,
      registerRequestAccess,
      r07EntryCheck,
      staffMutationCheck,
      staffReceiptCheck,
      purchasingSession,
      privateOutputCheck,
      privateOutputSession,
      retailTagAccess,
      healthEntry,
      healthAccess,
      ownerConfigurationCheck,
      carrierProgramAccess,
      contentsReviewAccess,
      trackingReadCheck,
      trackingActorSnapshot,
      workspaceEntry,
      workspaceAccess;
    const isEasyPostTest = url.pathname.startsWith(EASYPOST_TEST_PATH),
      isSquareSetup = url.pathname.startsWith(SQUARE_SETUP_ROOT),
      squareAction = SQUARE_CART_ROUTE.exec(url.pathname)?.[2];
    const isStripeSetup = url.pathname.startsWith(STRIPE_SETUP_ROOT),
      stripeAction = STRIPE_CART_ROUTE.exec(url.pathname)?.[2];
    const passiveCartRead =
        req.method === 'GET' &&
        url.searchParams.get('preview') === '1' &&
        /^\/api\/register\/carts\/[a-f0-9-]{36}$/i.test(url.pathname),
      passiveDraftRead = req.method === 'GET' && url.pathname.startsWith('/api/work-drafts/'),
      accessOptions =
        squareAction === 'status' ||
        stripeAction === 'status' ||
        passiveCartRead ||
        passiveDraftRead ||
        (req.method === 'GET' && /^\/api\/counter-workspaces(?:\/|$)/.test(url.pathname)) ||
        url.pathname === '/api/carrier-programs/shortcuts' ||
        url.pathname === '/api/owner-health' ||
        url.pathname === '/api/owner-health/support'
          ? { touch: false }
          : undefined;
    const grant = async permission => {
      const actor = checkTaskProof(await authorizeBusiness(session, permission, accessOptions)),
        identity = await staff.publicState(session),
        current = identity.current;
      if (staffTask) privateOutputCheck();
      if (current && typeof res.setHeader === 'function') {
        res.setHeader('X-ShipSimple-Staff', current.id);
        res.setHeader('X-ShipSimple-Staff-Until', String(current.expiresAt));
      }
      if (
        !['GET', 'HEAD'].includes(req.method) &&
        typeof continuityRuntime?.bindOperationActor === 'function'
      ) {
        const who =
            actor.kind === 'owner' &&
            identity.enabled &&
            !identity.maintenanceRequired &&
            current &&
            typeof session.inventoryEmployeeNow === 'function'
              ? session.inventoryEmployeeNow()
              : actor,
          station = stationFromSession(session);
        await continuityRuntime.bindOperationActor({
          actor: who.kind === 'disabled' ? { kind: 'system', name: 'Employee sign-in is not enabled' } : who,
          station: { stationId: station.stationId, stationName: station.stationName },
        });
      }
      return actor;
    };
    try {
      const receiptHardwareAccess =
        req.method === 'POST' &&
        ['/api/printer-routing/print-sale', '/api/printer-routing/kick-drawer'].includes(url.pathname)
          ? staffPrivateReadScope({ session, security, staffEngineNow: () => staff.getStoreNow() })
          : undefined;
      if (/^\/api\/counter-workspaces(?:\/|$)/.test(url.pathname)) {
        workspaceEntry = staffOwnerReadScope({
          session,
          security,
          staffEngineNow: () => staff.getStoreNow(),
        });
        bindOwnerAuthorization(workspaceEntry, workspaceEntry, { directory: store.directory });
      }
      if (isPracticeLaunchPath(url.pathname)) {
        const scope = practiceLaunch.capture(session);
        return await practiceLaunch.handle(req, res, url, session, scope);
      }
      if (/^\/api\/contents-reviews(?:\/|$)/.test(url.pathname))
        contentsReviewAccess = contentsReviewEntry({
          session,
          security,
          staffEngineNow: () => staff.getStoreNow(),
          settingsNow: () => store.read().settings,
          owner:
            req.method === 'POST' && /^\/api\/contents-reviews\/[a-f0-9-]{36}\/decision$/.test(url.pathname),
          directory: store.directory,
        });
      if (url.pathname.startsWith('/api/carrier-programs'))
        carrierProgramAccess = carrierCapabilityEntry({
          session,
          security,
          staffEngineNow: () => staff.getStoreNow(),
          settingsNow: () => store.read().settings,
          owner: url.pathname !== '/api/carrier-programs/shortcuts',
        });
      if (
        (req.method === 'POST' &&
          /^\/api\/shipments\/[a-f0-9-]{36}\/tracking\/(?:refresh|review)$/i.test(url.pathname)) ||
        (req.method === 'GET' &&
          (url.pathname === '/api/shipments/tracking-issues' ||
            /^\/api\/shipments\/[a-f0-9-]{36}\/tracking(?:\/requests\/[a-f0-9-]{36})?$/i.test(url.pathname)))
      ) {
        const entry = staffPrivateReadScope({ session, security, staffEngineNow: () => staff.getStoreNow() });
        trackingReadCheck = () => {
          entry();
          const proof = staff.getStoreNow()?.authorize(session, 'counter', { touch: false });
          if (proof?.then) {
            Promise.resolve(proof).catch(() => {});
            throw new RegisterError(
              'STAFF_SIGN_IN_CHANGED',
              'The original employee check must finish before opening tracking.',
              401
            );
          }
          if (!proof || (proof.kind !== 'disabled' && proof.authenticated !== true))
            throw new RegisterError(
              'STAFF_SIGN_IN_REQUIRED',
              'Sign in again before opening the original tracking result.',
              401
            );
          if (!trackingActorSnapshot) trackingActorSnapshot = proof;
          entry();
          return true;
        };
        trackingReadCheck();
      }
      // Only local configuration: retain the original approval through input and
      // native publication. Provider/device outcome persistence has its own rules.
      if (
        ['POST', 'DELETE'].includes(req.method) &&
        [
          '/api/settings',
          '/api/packing/catalog',
          '/api/shipping-pricing',
          '/api/shipping-assistance',
          '/api/store-appearance',
          '/api/receipt-branding',
        ].includes(url.pathname)
      ) {
        ownerConfigurationCheck = staffOwnerReadScope({
          session,
          security,
          staffEngineNow: () => staff.getStoreNow(),
        });
        bindOwnerAuthorization(ownerConfigurationCheck, ownerConfigurationCheck, {
          directory: store.directory,
        });
      }
      if (
        staffTask ||
        url.pathname.startsWith('/api/imported-labels') ||
        url.pathname.startsWith('/api/accounting-export')
      ) {
        const owner = staffTask ? staffTaskOwner : !url.pathname.startsWith('/api/imported-labels'),
          entry = staffPrivateReadScope({
            session,
            security,
            staffEngineNow: () => staff.getStoreNow(),
            owner,
          }),
          engine = await staff.getStore();
        entry();
        const current = employeeRequestScope({ session, staffEngine: engine, security, owner });
        privateOutputCheck = () => {
          entry();
          return current();
        };
      }
      if (url.pathname === '/api/reports' || url.pathname.startsWith('/api/reports/')) {
        const entry = staffOwnerReadScope({ session, security, staffEngineNow: () => staff.getStoreNow() }),
          engine = await staff.getStore();
        entry();
        const current = employeeRequestScope({ session, staffEngine: engine, security, owner: true });
        privateOutputCheck = () => {
          entry();
          return current();
        };
      }
      if (
        !staffTask &&
        (url.pathname === '/api/register/retail-reports/comparison' ||
          url.pathname === '/api/kiosk/queue' ||
          url.pathname.startsWith('/api/kiosk/queue/') ||
          [
            '/api/printers',
            '/api/readiness',
            '/api/providers/easypost/accounts',
            '/api/address-database/status',
          ].includes(url.pathname) ||
          /^\/api\/(?:claims|search|customer-import|mailbox-forms|carrier-billing|customer-accounts|notifications|label-designer|mailbox-id-report|shipping-overview|mail-services|mail-services-extras|carrier-closeout|counter-utilities|operations)(?:\/|$)/.test(
            url.pathname
          ))
      ) {
        const owner =
            [
              '/api/printers',
              '/api/readiness',
              '/api/providers/easypost/accounts',
              '/api/address-database/status',
            ].includes(url.pathname) ||
            /^\/api\/(?:customer-import|mailbox-forms|carrier-billing|mailbox-id-report|shipping-overview)(?:\/|$)/.test(
              url.pathname
            ) ||
            (url.pathname.startsWith('/api/mail-services-extras/') && url.pathname.endsWith('/export')) ||
            permission === 'owner',
          entry = staffPrivateReadScope({
            session,
            security,
            staffEngineNow: () => staff.getStoreNow(),
            owner,
          }),
          engine = await staff.getStore();
        entry();
        const current = employeeRequestScope({ session, staffEngine: engine, security, owner });
        privateOutputCheck = needsOwner => {
          entry(needsOwner);
          return current();
        };
      }
      if (url.pathname === '/api/owner-health' || url.pathname === '/api/owner-health/support')
        healthEntry = staffOwnerReadScope({ session, security, staffEngineNow: () => staff.getStoreNow() });
      if (req.method === 'GET' && /^\/api\/staff\/requests\/[a-f0-9-]{36}$/.test(url.pathname))
        staffReceiptCheck = staffOwnerReadScope({
          session,
          security,
          staffEngineNow: () => staff.getStoreNow(),
        });
      if (req.method === 'POST' && url.pathname === '/api/staff/corrections') {
        const entry = staffOwnerReadScope({ session, security, staffEngineNow: () => staff.getStoreNow() }),
          engine = await staff.getStore();
        entry();
        const current = employeeRequestScope({ session, staffEngine: engine, security, owner: true });
        staffMutationCheck = () => {
          entry();
          return current();
        };
      }
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && url.pathname.startsWith('/api/register'))
        registerRequestAccess = createRegisterRequestAccess({
          session,
          staffEngine: await staff.getStore(),
          security,
          permission: staffPermission(req.method, url),
          directory: store.directory,
        });
      if (url.pathname.startsWith('/api/retail-tag-batches')) {
        const entry = staffOwnerReadScope({ session, security, staffEngineNow: () => staff.getStoreNow() }),
          engine = await staff.getStore();
        entry();
        retailTagAccess = retailTagRequestSession({ session, staffEngine: engine, security });
      }
      if (url.pathname.startsWith('/api/register/inventory/identifiers'))
        identifierRequestAccess = createIdentifierRequestAccess({
          session,
          staffEngine: await staff.getStore(),
          security,
        });
      if (url.pathname.startsWith('/api/register') || url.pathname.startsWith('/api/inventory-purchasing'))
        r07EntryCheck = employeeRequestScope({
          session,
          staffEngine: await staff.getStore(),
          security,
          owner: staffPermission(req.method, url) === 'owner',
        });
      if (req.method === 'POST' && url.pathname === '/api/staff/clock')
        staffMutationCheck = employeeRequestScope({
          session,
          staffEngine: await staff.getStore(),
          security,
          owner: false,
        });
      if (usesCatalogReferenceGate(req.method, url.pathname))
        releaseCatalogReferences = await catalogReferenceGate.acquire();
      stationFromSession(session);
      if (req.method === 'GET' && url.pathname === '/api/store-network/changes' && storeNetwork) {
        send(res, 200, storeNetwork.changes(url.searchParams.get('since')));
        return true;
      }
      if (req.method === 'GET' && url.pathname === '/api/continuity/status' && continuityRuntime) {
        send(res, 200, await continuityRuntime.status());
        return true;
      }
      if (req.method === 'GET' && url.pathname === '/api/session') {
        send(res, 200, await publicState(session));
        return true;
      }
      if (req.method === 'GET' && url.pathname === '/api/kiosk/info') {
        return await (await kioskQueueApi()).handle(req, res, url, session);
      }
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/staff') &&
        (await staff.handle(req, res, url, session, {}, { authorizeNow: staffReceiptCheck }))
      )
        return true;
      const staffEngine = await staff.getStore();
      session.counterPermissionCheck = action => authorizeBusiness(session, action, accessOptions);
      session.counterPermissionCheckNow = action => {
        stationFromSession(session);
        if (action === 'owner') security.requireManager(session);
        return staffEngine.authorize(session, action, { touch: false });
      };
      if (url.pathname.startsWith('/api/store-trial/'))
        commissioningAccess = createCommissioningAccess({ session, staffEngine, security });
      if (
        isEasyPostTest ||
        isSquareSetup ||
        isStripeSetup ||
        url.pathname.startsWith('/api/owner-security/') ||
        url.pathname.startsWith('/api/app-updates/') ||
        url.pathname === '/api/providers/easypost' ||
        url.pathname.startsWith('/api/carriers/') ||
        url.pathname.startsWith('/api/store-network/renewal/') ||
        url.pathname.startsWith('/api/register/inventory/mappings')
      )
        ownerAccessSession = ownerSecurityRequestSession({ session, staffEngine });
      if (
        url.pathname.startsWith('/api/rescue/') ||
        (req.method === 'POST' &&
          (/^\/api\/shipments\/[a-f0-9-]{36}\/(?:recover|resolve)$/.test(url.pathname) ||
            (store.read().rescueReviewRequired && url.pathname.startsWith('/api/website-workflows/'))))
      )
        rescueRequestAccess = createRescueRequestAccess({ session, staffEngine, security });
      if (url.pathname.startsWith('/api/stocktakes/'))
        stocktakeAccess = stocktakeRequestAccess({ session, staffEngine, security });
      if (req.method === 'GET' && permission) session.counterActor = await grant(permission);
      if (isSquareSetup && req.method === 'GET')
        return await squareTerminal.setup(req, res, url, ownerAccessSession);
      if (isStripeSetup && req.method === 'GET')
        return await stripeSetup.setup(req, res, url, ownerAccessSession);
      if (isEasyPostTest && req.method === 'GET')
        return await easyPostTest.handle(req, res, url, ownerAccessSession);
      if (workspaceEntry) {
        workspaceEntry();
        workspaceAccess = {
          check: () => {
            workspaceEntry();
            const proof = session.counterPermissionCheckNow('owner');
            if (proof?.then) {
              proof.catch?.(() => {});
              throw new RegisterError(
                'WORKSPACE_LAYOUT_ACCESS',
                'The owner check must finish before continuing.',
                401
              );
            }
            if (proof?.kind !== 'owner' || proof.authenticated !== true)
              throw new RegisterError(
                'WORKSPACE_LAYOUT_ACCESS',
                'Unlock owner settings before changing workspaces.',
                401
              );
            return true;
          },
          staffNow: () => {
            workspaceEntry();
            return staffEngine.snapshot();
          },
          actorNow: () => {
            workspaceEntry();
            const person = staffEngine.publicState(session).current;
            return person
              ? { kind: 'staff', staffId: person.id, name: person.name, role: person.role }
              : { kind: 'owner', name: 'Store owner' };
          },
          stationNow: () => {
            workspaceEntry();
            return stationFromSession(session);
          },
        };
      }
      if (
        req.method === 'POST' &&
        ['/api/staff/people', '/api/staff/settings', '/api/staff/permissions'].includes(url.pathname)
      )
        staffMutationCheck = employeeRequestScope({ session, staffEngine, security, owner: true });
      if (privateOutputCheck) {
        const scoped = Object.create(session);
        scoped.privateOutputSessionIdentity = session;
        scoped.privateOutputAssertNow = privateOutputCheck;
        scoped.counterActor = session.counterActor;
        scoped.counterPermissionCheckNow = action => {
          privateOutputCheck(action === 'owner');
          stationFromSession(session);
          if (action === 'owner') security.requireManager(session);
          const proof = staffEngine.authorize(session, action, { touch: false });
          if (proof?.then) {
            proof.catch?.(() => {});
            throw new RegisterError(
              'STAFF_SIGN_IN_CHANGED',
              'The current employee check must finish before continuing.',
              401
            );
          }
          scoped.counterActor = proof;
          return proof;
        };
        scoped.counterPermissionCheck = async action => {
          privateOutputCheck(action === 'owner');
          const proof = await authorizeBusiness(session, action, accessOptions);
          privateOutputCheck(action === 'owner');
          scoped.counterActor = proof;
          return proof;
        };
        privateOutputSession = scoped;
      }
      if (req.method === 'GET' && url.pathname === '/api/kiosk/queue') {
        const queue = await kioskQueueApi();
        privateOutputSession.counterPermissionCheckNow('counter');
        return await queue.handle(req, res, url, session);
      }
      if (req.method === 'GET' && url.pathname === '/api/printer-routing') {
        return await (await printerRoutingApi()).handle(req, res, url, session);
      }
      if (req.method === 'GET' && url.pathname === '/api/catalog-visuals') {
        return await (await catalogVisualsApi()).handle(req, res, url, session);
      }
      if (req.method === 'GET' && url.pathname === '/api/easypost-services') {
        return await (await easyPostServicesApi()).handle(req, res, url, session);
      }
      if (req.method === 'GET' && ['/api/search/fast', '/api/search/stats'].includes(url.pathname)) {
        const idx = await getSqliteIndex();
        privateOutputSession.counterPermissionCheckNow('counter');
        const q = url.searchParams.get('q') || '';
        const limit = Number(url.searchParams.get('limit') || 25);
        send(res, 200, url.pathname === '/api/search/stats'
          ? idx.stats()
          : { query: q, results: idx.search(q, { limit }), stats: idx.stats() });
        return true;
      }
      if (staffTask) {
        const check = () => {
          if (staffTask.counter) privateOutputSession.counterPermissionCheckNow('counter');
          const proof = checkTaskProof(privateOutputSession.counterPermissionCheckNow(permission));
          const name = staffTaskOwner ? staffEngine.publicState(session).current?.name : proof.name;
          return { delegated: !staffTaskOwner, staff: name || proof.name };
        };
        privateOutputSession.delegatedTaskAssertNow = check;
        if (url.pathname === '/api/printer/sample')
          privateOutputSession.printerSampleAssertNow = () => {
            check();
            return true;
          };
        check();
      }
      const policyHooks = {
        businessPolicyNow: () => staffEngine.permissionPolicyNow(),
        approverNow: value => staffEngine.approverNow(value),
        verifyBusinessApprover: value => staffEngine.verifyApprover(session, value),
      };
      if (url.pathname.startsWith('/api/inventory-purchasing')) {
        const check = action => {
          r07EntryCheck();
          return session.counterPermissionCheckNow(action);
        };
        purchasingSession = Object.create(session);
        Object.assign(purchasingSession, policyHooks, {
          counterPermissionCheckNow: check,
          counterPermissionCheck: async action => {
            r07EntryCheck();
            const value = await authorizeBusiness(session, action, accessOptions);
            check(action);
            return value;
          },
        });
      }
      if (url.pathname.startsWith('/api/work-drafts'))
        requestSession = workDraftRequestSession({ session, staffEngine, security });
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/stocktakes/') &&
        (await (await stocktakes()).handle(req, res, url, stocktakeAccess))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/work-drafts') &&
        (await (await workDrafts()).handle(req, res, url, requestSession))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/app-updates/') &&
        (await appUpdates.handle(req, res, url, ownerAccessSession))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/owner-security/') &&
        (await ownerAccess.handle(req, res, url, ownerAccessSession))
      )
        return true;
      session.inventoryEmployeeNow = () => {
        stationFromSession(session);
        security.requireManager(session);
        return (
          staffEngine.actor(session, { touch: false }) ||
          staffEngine.authorize(session, 'owner', { touch: false })
        );
      };
      if (url.pathname.startsWith('/api/backups/') || url.pathname === '/api/readiness')
        backupAccessSession = backupRequestSession({
          session,
          security,
          employeeNow: () => {
            stationFromSession(session);
            const who = staffEngine.publicState(session).current;
            return who
              ? {
                  kind: 'staff',
                  staffId: who.id,
                  name: who.name,
                  role: who.role,
                  signedInAt: who.signedInAt,
                  authGeneration: who.signInKey,
                }
              : { kind: 'owner', name: 'Store owner' };
          },
        });
      if (
        req.method === 'POST' &&
        (/^\/api\/(operations|register)(?:\/|$)/.test(url.pathname) ||
          url.pathname === '/api/staff/history') &&
        permission
      )
        requestActor = await grant(permission);
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/continuity/') &&
        continuityRuntime &&
        (await continuityRuntime.handleOwner(req, res, url, session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/carrier-billing') &&
        (await (await carrierBilling()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/setup-guide/') &&
        (await setupGuide.handle(req, res, url, session))
      )
        return true;
      if (req.method === 'GET' && workspaceAccess) {
        workspaceAccess.check();
        if ([...url.searchParams.keys()].length)
          throw new RegisterError(
            'WORKSPACE_LAYOUT_ROUTE',
            'Open workspace choices without extra parameters.',
            400
          );
        const receipt = url.pathname.match(/^\/api\/counter-workspaces\/requests\/([a-f0-9-]{36})$/);
        let value;
        if (url.pathname === '/api/counter-workspaces') value = workspaceLayouts.status(workspaceAccess);
        else if (receipt) value = workspaceLayouts.receipt(receipt[1], workspaceAccess);
        else {
          send(res, 404, {
            code: 'WORKSPACE_LAYOUT_ROUTE',
            error: 'This workspace action is not available.',
          });
          return true;
        }
        workspaceAccess.check();
        send(res, 200, value);
        return true;
      }
      if (req.method === 'GET' && (await migrationMappings.handle(req, res, url, ownerAccessSession)))
        return true;
      if (
        req.method === 'GET' &&
        storeNetwork &&
        (await storeNetwork.handleBusiness(
          req,
          res,
          url,
          url.pathname.startsWith('/api/store-network/renewal/') ? ownerAccessSession : session,
          undefined,
          { staffEngine, getRegister: register.getStore }
        ))
      )
        return true;
      const progressSearch = url.pathname.match(/^\/api\/rate-searches\/([a-f0-9-]{36})$/);
      if (req.method === 'GET' && progressSearch) {
        security.rateLimit(session, 'rate-progress', { limit: 240, windowMs: 60000 });
        send(res, 200, rateSearchSnapshot(rateSearches.get(progressSearch[1]), session));
        return true;
      }
      if (req.method === 'GET' && (await receiptBranding.handle(req, res, url, session))) return true;
      if (req.method === 'GET' && url.pathname === '/api/postage-prices') {
        send(res, 200, await (await postageReference()).view(postageOptions()));
        return true;
      }
      if (req.method === 'GET' && (await storeAppearance.handle(req, res, url, session))) return true;
      if (
        req.method === 'GET' &&
        (await register.handle(
          req,
          res,
          url,
          url.pathname === '/api/register/retail-reports/comparison'
            ? privateOutputSession
            : Object.assign(Object.create(session), policyHooks, {
                counterPermissionCheckNow: action => {
                  r07EntryCheck?.();
                  return session.counterPermissionCheckNow(action);
                },
                counterPermissionCheck: async action => {
                  r07EntryCheck?.();
                  const actor = await authorizeBusiness(session, action, accessOptions);
                  r07EntryCheck?.();
                  return actor;
                },
              })
        ))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/return-charges') &&
        (await returnCharges.handle(req, res, url, paymentRequestSession(session)))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/mail-services-extras') &&
        (await (await mailExtras()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/mail-services') &&
        (await (await mail()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/counter-utilities') &&
        (await (await utilities()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/notary-log') &&
        (await (await notaryLog()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/claims') &&
        (await (await claims()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/customer-accounts') &&
        (await (await accounts()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/customer-import') &&
        (await (await customerImport()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/retail-tag-batches') &&
        (await (await retailTags()).handle(req, res, url, retailTagAccess))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/inventory-purchasing') &&
        (await (await purchasing()).handle(req, res, url, purchasingSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/label-designer') &&
        (await (await labelDesigner()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/carrier-closeout') &&
        (await (await closeout()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/notifications') &&
        (await (await notifications()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/mailbox-forms') &&
        (await (await mailboxForms()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/mailbox-id-report') &&
        (await (await mailboxIdReport()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/accounting-export') &&
        (await (await accounting()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (req.method === 'GET' && url.pathname === '/api/store-day-closeout')
        return await (await storeDayCloseout()).handle(req, res, url, privateOutputSession || session);
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/reports/') &&
        (await storeReports.read(res, url, privateOutputCheck))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/shipping-overview') &&
        (await (await overview()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/package-shelf-labels') &&
        (await (await shelfLabels()).handle(req, res, url, session))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/imported-labels') &&
        (await (await imported()).handle(req, res, url, privateOutputSession || session))
      )
        return true;
      if (req.method === 'GET' && url.pathname === '/api/shipping-pricing') {
        security.requireManager(session);
        send(res, 200, publicShippingPricing(store));
        return true;
      }
      if (req.method === 'GET' && url.pathname === '/api/shipping-assistance') {
        security.requireManager(session);
        send(res, 200, shippingAssistanceState(store));
        return true;
      }
      if (req.method === 'GET' && url.pathname === '/api/readiness') {
        security.requireManager(session);
        const data = store.read(),
          registerEngine = await register.getStore();
        privateOutputCheck?.();
        const registerState = registerEngine.read(),
          staffState = await staff.publicState(session);
        privateOutputCheck?.();
        const backupState = await (await backups()).status();
        privateOutputCheck?.();
        const shipments = await (await shipping.getStore()).listAll();
        privateOutputCheck?.();
        const [{ buildStoreReadiness }, { getStorageHealth }, { measureStoreCapacity }] = await Promise.all([
          import('./readiness.mjs'),
          import('./storage-health.mjs'),
          import('./store-capacity.mjs'),
        ]);
        const domainIds = ['accounts', 'notifications', 'mail', 'importedLabels', 'drafts'],
          checks = await Promise.allSettled([
            (async () => (await (await accounts()).getStore()).snapshot())(),
            (async () => (await (await notifications()).getStore()).snapshot())(),
            (async () => (await (await mail()).getStore()).snapshot())(),
            (async () => ({ records: (await (await imported()).getStore()).list() }))(),
            (async () => (await (await workDrafts()).getStore()).snapshot())(),
          ]),
          states = { recipients: data },
          unavailable = [];
        privateOutputCheck?.();
        checks.forEach((check, index) => {
          if (check.status === 'fulfilled') states[domainIds[index]] = check.value;
          else unavailable.push(domainIds[index]);
        });
        let capacityRegistry = { available: false, reason: 'installed_required' };
        if (store.directory)
          try {
            capacityRegistry = {
              available: true,
              ...(await (
                await backups()
              ).capacityStatus(undefined, {
                authorizeNow: () => backupAccessSession.backupRequestCheckNow(),
              })),
            };
          } catch (error) {
            capacityRegistry = {
              available: false,
              code: error.code || 'CAPACITY_UNAVAILABLE',
              message:
                'The complete committed record graph could not be measured. Original records are kept; open Saved history & space for owner review.',
            };
          }
        backupAccessSession.backupRequestCheckNow();
        const storageHealth = await getStorageHealth({
          registry: capacityRegistry,
          directory: store.directory,
          registerMetrics: registerEngine.storageMetrics?.(),
          staffMetrics: staffEngine.storageMetrics(),
          catalogMetrics: registerEngine.publicState().catalogCapacity,
          domainMetrics: measureStoreCapacity(states, { unavailable }),
          backups: backupState,
          now: now(),
          ...(storageHealthStatfs === undefined ? {} : { statfsImpl: storageHealthStatfs }),
        });
        security.requireManager(session);
        privateOutputCheck?.();
        send(
          res,
          200,
          buildStoreReadiness({
            local: {
              available: !!store.directory,
              protected: !!store.directory,
              restoreReviewRequired: !!data.restoreReviewRequired,
              rescueReviewRequired: !!data.rescueReviewRequired,
              restorePending: !!data.maintenanceRestorePending,
              historyStatus: registerEngine.publicState().history,
              storageHealth,
              storeNetwork: storeNetwork?.service?.publicState?.(),
            },
            settings: data.settings,
            register: registerState,
            staff: staffState,
            easypost: easyPostPublicState(data),
            shipping: shipping.publicState(),
            backups: backupState,
            shipments,
            squareTerminal: squareTerminal.publicRegister(session),
            stripeTerminal: stripeSetup.publicRegister(session),
            now: now(),
          })
        );
        return true;
      }
      if (req.method === 'GET' && url.pathname === '/api/providers/easypost/accounts') {
        security.requireManager(session);
        security.rateLimit(session, 'easypost-accounts', { limit: 10, windowMs: 60000 });
        const c = store.read().easypost;
        if (!c?.apiKey)
          throw new ShippingError('SETUP_REQUIRED', 'Save the EasyPost key in Store setup first.');
        const result = await listEasyPostAccounts(c, { fetchImpl, timeoutMs: 12000 });
        privateOutputCheck?.();
        security.requireManager(session);
        send(res, 200, result);
        return true;
      }
      if (req.method === 'GET' && url.pathname === '/api/packing/catalog') {
        const costs = url.searchParams.get('costs') === '1';
        if (costs) security.requireManager(session);
        send(res, 200, getPackingCatalog(store, { includeCosts: costs }));
        return true;
      }
      if (healthEntry) {
        healthEntry();
        healthAccess = createSupportHealthAccess({ entry: healthEntry, session, staffEngine, security });
        if (await (await supportHealth()).handle(req, res, url, healthAccess)) return true;
      }
      if (
        req.method === 'GET' &&
        contentsReviewAccess &&
        (await (await contentsReviews()).handle(req, res, url, contentsReviewAccess))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/carrier-programs') &&
        (await (await carrierCapabilities()).handle(req, res, url, carrierProgramAccess))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/store-trial/') &&
        (await (await commissioning()).handle(req, res, url, session, undefined, commissioningAccess))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/rescue/') &&
        (await (await rescueApi()).handle(req, res, url, session, undefined, rescueRequestAccess))
      )
        return true;
      if (
        req.method === 'GET' &&
        url.pathname.startsWith('/api/backups/') &&
        (await (await backupApi()).handle(req, res, url, backupAccessSession))
      )
        return true;
      if (req.method === 'GET' && (await operations.handle(req, res, url, privateOutputSession || session)))
        return true;
      if (req.method === 'GET' && url.pathname === '/api/address-database/status') {
        addressSetupOwner(privateOutputSession || session);
        const setup = await addressSetup();
        privateOutputCheck?.();
        const status = await setup.status();
        privateOutputCheck?.();
        const lookup = await counter.localAddressStatus();
        addressSetupOwner(privateOutputSession || session);
        send(res, 200, { ...status, lookup });
        return true;
      }
      if (req.method === 'GET' && (await counter.handle(req, res, url, privateOutputSession || session)))
        return true;
      if (req.method === 'GET' && (await website.handle(req, res, url, session))) return true;
      if (req.method === 'GET' && url.pathname === '/api/shipments/tracking-issues') {
        trackingReadCheck();
        const input = {};
        for (const [key, value] of url.searchParams) {
          if (!['cursor', 'view', 'limit'].includes(key) || Object.hasOwn(input, key))
            throw new ShippingError('TRACKING_PAGE_INVALID', 'Use each saved tracking filter once.', 400);
          input[key] = value;
        }
        if (input.limit !== undefined) {
          if (!/^[1-9][0-9]?$/.test(input.limit))
            throw new ShippingError(
              'TRACKING_PAGE_INVALID',
              'Choose a saved-alert page size from 1 to 20.',
              400
            );
          input.limit = Number(input.limit);
        }
        const records = await shipping.getStore();
        trackingReadCheck();
        if (typeof records.trackingInboxPage !== 'function')
          throw new ShippingError(
            'TRACKING_SOURCE_UNAVAILABLE',
            'Saved tracking coverage is unavailable. Open the original shipment.'
          );
        const result = await records.trackingInboxPage(input, { authorizeNow: trackingReadCheck });
        trackingReadCheck();
        send(res, 200, result);
        return true;
      }
      const savedTracking =
        req.method === 'GET' &&
        url.pathname.match(/^\/api\/shipments\/([a-f0-9-]{36})\/tracking(?:\/requests\/([a-f0-9-]{36}))?$/i);
      if (savedTracking) {
        trackingReadCheck();
        const result = savedTracking[2]
          ? await trackingService.receipt(savedTracking[1].toLowerCase(), savedTracking[2].toLowerCase(), {
              authorizeNow: trackingReadCheck,
            })
          : await trackingService.saved(savedTracking[1].toLowerCase(), { authorizeNow: trackingReadCheck });
        trackingReadCheck();
        send(res, 200, result);
        return true;
      }
      if (
        req.method === 'GET' &&
        (await shipping.handle(
          req,
          res,
          url,
          url.pathname === '/api/printers' ? privateOutputSession || session : session
        ))
      )
        return true;
      if (req.method !== 'POST' && req.method !== 'DELETE') {
        send(res, 404, { error: 'This action is not available.' });
        return true;
      }
      security.assertMutation(req, session);
      const restoreUpload = [
        '/api/backups/inspect',
        '/api/backups/restore',
        '/api/rescue/inspect',
        '/api/rescue/quarantine',
        '/api/rescue/restore',
      ].includes(url.pathname);
      if (restoreUpload) security.requireManager(session);
      const claimUpload = /^\/api\/operations\/intakes\/[a-f0-9-]{36}\/claim$/.test(url.pathname);
      const catalogUpload = [
        '/api/counter-utilities/catalog/preview',
        '/api/register/catalog',
        '/api/catalog-visuals/item',
        '/api/customer-import/preview',
        '/api/customer-import/commit',
        '/api/label-designer/templates',
        '/api/label-designer/layout-preview',
      ].includes(url.pathname);
      const payload = await security.readJson(
        req,
        isEasyPostTest || isStripeSetup
          ? 4096
          : url.pathname === '/api/app-updates/inspect'
            ? 8 * 1024 * 1024
            : restoreUpload
              ? 112 * 1024 * 1024
              : url.pathname === '/api/reports/carrier-audit'
                ? 4 * 1024 * 1024
                : url.pathname === '/api/work-drafts/save'
                  ? 3 * 1024 * 1024
                  : url.pathname === '/api/imported-labels'
                    ? 6 * 1024 * 1024
                    : url.pathname === '/api/carrier-billing/preview'
                      ? 768 * 1024
                      : url.pathname === '/api/continuity/preview'
                        ? 96 * 1024
                        : [
                              '/api/register/inventory/preview',
                              '/api/register/inventory/preview/amend',
                            ].includes(url.pathname)
                          ? 1024 * 1024
                          : claimUpload
                            ? 3 * 1024 * 1024
                            : catalogUpload
                              ? 256 * 1024
                              : 64 * 1024
      );
      retailTagAccess?.retailTagRequestAssertNow();
      rescueRequestAccess?.authorizeNow();
      identifierRequestAccess?.check();
      registerRequestAccess?.check();
      privateOutputCheck?.();
      ownerConfigurationCheck?.();
      workspaceEntry?.();
      contentsReviewAccess?.check();
      if (store.read().rescueReviewRequired) {
        const route = url.pathname,
          identity = [
            '/api/unlock',
            '/api/lock',
            '/api/owner/activity',
            '/api/staff/sign-in',
            '/api/staff/sign-out',
            '/api/staff/lock',
          ].includes(route),
          ownerAccess =
            route.startsWith('/api/owner-security/') ||
            ['/api/staff/people', '/api/staff/settings'].includes(route),
          rescue = route.startsWith('/api/rescue/'),
          connection = route === '/api/providers/easypost',
          original = /^\/api\/shipments\/[a-f0-9-]{36}\/(?:recover|resolve)$/.test(route),
          originalWebsite =
            /^\/api\/website-workflows\/[a-f0-9-]{36}\/action$/.test(route) &&
            ['resolve', 'resolve_box', 'cancel'].includes(payload.action);
        if (
          req.method !== 'POST' ||
          (!identity && !ownerAccess && !rescue && !connection && !original && !originalWebsite)
        )
          throw new ShippingError(
            'RESCUE_REVIEW_REQUIRED',
            'This PC is in owner recovery review. Check the original shipments and finish the separate rescue review before starting new counter work. No new sale, purchase or print was started.'
          );
      }
      if (url.pathname === '/api/owner/activity' && req.method === 'POST') {
        security.requireManager(session);
        if (payload.leaseId !== session.managerLeaseId)
          throw new SecurityError(
            409,
            'Owner access changed. Continue with the current settings window.',
            'manager_activity_stale'
          );
        security.rateLimit(session, 'owner-activity', { limit: 30, windowMs: 60000 });
        await staff.actor(session, { touch: true });
        const manager = security.touchManager(session, payload.leaseId),
          identity = await staff.publicState(session);
        security.requireManager(session);
        send(res, 200, { manager, staff: identity });
        return true;
      }
      if (
        url.pathname !== '/api/rescue/restore' &&
        !url.pathname.startsWith('/api/backups') &&
        !url.pathname.startsWith('/api/continuity/') &&
        !['/api/unlock', '/api/lock'].includes(url.pathname)
      ) {
        activeMutations++;
        countedMutation = true;
      }
      if (['/api/backups/restore', '/api/rescue/restore'].includes(url.pathname)) {
        restoreActions++;
        countedRestore = true;
      }
      const recoveryStatus = backups.started() ? await (await backups()).status() : null;
      if (
        (store.read().maintenanceRestorePending ||
          recoveryStatus?.restorePending ||
          recoveryStatus?.restoreInProgress) &&
        !['/api/unlock', '/api/lock'].includes(url.pathname)
      )
        throw new ShippingError(
          'RESTORE_RESTART_REQUIRED',
          recoveryStatus?.restoreInProgress
            ? 'Recovery is being prepared. Wait for it to finish before making more changes.'
            : 'A restore is staged. Restart Windows and open ShipSimple before making more changes.'
        );
      if (
        url.pathname.startsWith('/api/staff') &&
        (await staff.handle(req, res, url, session, payload, { authorizeNow: staffMutationCheck }))
      ) {
        if (['/api/staff/sign-in', '/api/staff/sign-out', '/api/staff/lock'].includes(url.pathname))
          easyPostTest.forgetSession(session);
        return true;
      }
      if (url.pathname.startsWith('/api/work-drafts')) {
        if (url.pathname === '/api/work-drafts/complete') {
          requestSession.workDraftActorNow(
            ['shipment', 'mail_pickup', 'carrier_pickup'].includes(payload.result?.kind) ? 'counter' : 'owner'
          );
          const verifyResultNow = await prepareWorkDraftResultProof({
            result: payload.result,
            getRegister: register.getStore,
            getAccounts: async () => (await accounts()).getStore(),
            getShipments: shipping.getStore,
            getMail: async () => (await mail()).getStore(),
            getOperations: operations.getStore,
            store,
          });
          requestSession.workDraftResultNow = value => {
            requestSession.workDraftActorNow(
              ['shipment', 'mail_pickup', 'carrier_pickup'].includes(value.kind) ? 'counter' : 'owner'
            );
            return verifyResultNow(value);
          };
        }
        if (await (await workDrafts()).handle(req, res, url, requestSession, payload)) return true;
      }
      if (url.pathname.startsWith('/api/app-updates/')) {
        if (permission) requestActor ??= await grant(permission);
        if (await appUpdates.handle(req, res, url, ownerAccessSession, payload)) return true;
      }
      if (url.pathname.startsWith('/api/owner-security/')) {
        if (permission) requestActor ??= await grant(permission);
        if (await ownerAccess.handle(req, res, url, ownerAccessSession, payload)) return true;
      }
      if (
        url.pathname.startsWith('/api/register/inventory/mappings') &&
        (await migrationMappings.handle(req, res, url, ownerAccessSession, payload))
      )
        return true;
      if (permission) {
        requestActor ??= await grant(permission);
        session.counterActor = requestActor;
        if (
          requestActor?.authenticated &&
          /^\/api\/(?:mail-services|operations|customer-accounts|return-charges)(?:\/|$)/.test(url.pathname)
        )
          payload.staff = requestActor.name.slice(0, 40);
      }
      if (req.method === 'POST' && url.pathname === '/api/postage-prices/refresh') {
        if (
          url.search ||
          !payload ||
          typeof payload !== 'object' ||
          Array.isArray(payload) ||
          Object.keys(payload).length
        )
          throw new SecurityError(
            400,
            'Update USPS prices without entering any shipment details.',
            'postage_refresh_input'
          );
        if (practice)
          throw new SecurityError(
            409,
            'Practice mode uses saved sample prices. Open the store counter to check USPS.',
            'postage_refresh_practice'
          );
        const reference = await postageReference();
        await reference.refresh({ timeZone: store.read().settings?.origin?.timeZone });
        send(res, 200, await reference.view(postageOptions()));
        return true;
      }
      if (isSquareSetup) return await squareTerminal.setup(req, res, url, ownerAccessSession, payload);
      if (isStripeSetup) {
        if (req.method === 'POST' && url.pathname === STRIPE_SETUP_ROOT + 'recover' && !url.search) {
          return await stripeRegister.recover(res, payload, ownerAccessSession);
        }
        return await stripeSetup.setup(req, res, url, ownerAccessSession, payload);
      }
      if (isEasyPostTest) return await easyPostTest.handle(req, res, url, ownerAccessSession, payload);
      if (workspaceAccess) {
        if (url.pathname !== '/api/counter-workspaces' || req.method !== 'POST') {
          workspaceAccess.check();
          send(res, 404, {
            code: 'WORKSPACE_LAYOUT_ROUTE',
            error: 'This workspace action is not available.',
          });
          return true;
        }
        security.rateLimit(session, 'workspace-layouts', { limit: 20, windowMs: 60000 });
        workspaceAccess.check();
        const value = await workspaceLayouts.save(payload, workspaceAccess);
        workspaceAccess.check();
        send(res, 200, value);
        return true;
      }
      if (
        url.pathname.startsWith('/api/stocktakes/') &&
        (await (await stocktakes()).handle(req, res, url, stocktakeAccess, payload))
      )
        return true;
      if (url.pathname.startsWith('/api/register') && requestActor) {
        const binding = actor =>
            JSON.stringify([
              actor?.kind,
              actor?.staffId,
              actor?.name,
              actor?.role,
              actor?.signedInAt,
              actor?.authGeneration,
            ]),
          expected = binding(requestActor);
        const employeeBinding = () => {
            const current = staffEngine.publicState(session).current;
            return JSON.stringify(
              current ? [current.id, current.role, current.signedInAt, current.signInKey] : null
            );
          },
          expectedEmployee = employeeBinding();
        const sameActor = actor => {
          if (!actor || binding(actor) !== expected)
            throw new RegisterError(
              'STAFF_SIGN_IN_CHANGED',
              'The person using this counter changed. Check the signed-in name and review this sale again.',
              409
            );
          return actor;
        };
        const checkNow = action => {
          registerRequestAccess?.check(action);
          r07EntryCheck?.();
          stationFromSession(session);
          if (action === 'owner') security.requireManager(session);
          if (employeeBinding() !== expectedEmployee)
            throw new RegisterError(
              'STAFF_SIGN_IN_CHANGED',
              'The person using this counter changed. Check the signed-in name and review this action again.',
              409
            );
          return sameActor(staffEngine.authorize(session, action, { touch: false }));
        };
        // Own hooks isolate this request from another tab's use of the same session.
        requestSession = {
          ...session,
          ...policyHooks,
          counterActor: requestActor,
          inventoryEmployeeNow: () => {
            registerRequestAccess?.check('owner');
            r07EntryCheck?.();
            stationFromSession(session);
            security.requireManager(session);
            return (
              staffEngine.actor(session, { touch: false }) ||
              staffEngine.authorize(session, 'owner', { touch: false })
            );
          },
          counterPermissionCheckNow: checkNow,
          counterPermissionCheck: async action => {
            const actor = sameActor(await authorizeBusiness(session, action, accessOptions));
            checkNow(action);
            return actor;
          },
        };
        Object.defineProperties(requestSession, {
          managerUnlocked: { enumerable: true, get: () => session.managerUnlocked },
          managerUntil: { enumerable: true, get: () => session.managerUntil },
        });
        requestSession.historyActorNow = () => {
          checkNow('owner');
          const current = staffEngine.publicState(session).current;
          return current
            ? { kind: 'staff', staffId: current.id, name: current.name, role: current.role }
            : requestActor;
        };
        checkNow(permission);
      }
      if (identifierRequestAccess) requestSession.identifierRequestAssertNow = identifierRequestAccess.check;
      if (url.pathname.startsWith('/api/register/inventory/identifiers/import/')) {
        const draftAccess = identifierRequestAccess.draftSession,
          draftActor = draftAccess.workDraftActorNow('owner'),
          draftEngine = await (await workDrafts()).getStore();
        requestSession.counterPermissionCheckNow('owner');
        requestSession.identifierDraftNow = id => {
          requestSession.counterPermissionCheckNow('owner');
          const response = draftEngine.get(id, {
              actor: draftActor,
              authorizeNow: permission => draftAccess.workDraftActorNow(permission),
            }),
            draft = response.draft;
          if (
            draft.kind !== 'identifier_import' ||
            draft.status !== 'active' ||
            !draft.leaseId ||
            draft.stationId !== draftActor.stationId ||
            !draft.data
          )
            throw new RegisterError(
              'REGISTER_IDENTIFIERS_DRAFT_REQUIRED',
              'Continue this original extra-code draft at this register before reviewing it.',
              409
            );
          return draft;
        };
      }
      if (url.pathname === '/api/register/inventory/retire') {
        const [purchasingStore, accountStore] = await Promise.all([
          (await purchasing()).getStore(),
          (await accounts()).getStore(),
        ]);
        requestSession.counterPermissionCheckNow('owner');
        requestSession.catalogRetirementCheckNow = itemId => {
          requestSession.counterPermissionCheckNow('owner');
          return assertCatalogRetirementReferences(itemId, {
            purchasing: purchasingStore.read(),
            accounts: accountStore.read(),
            packing: getPackingCatalog(store, { includeCosts: true }),
          });
        };
      }
      if (
        url.pathname.startsWith('/api/continuity/') &&
        continuityRuntime &&
        (await continuityRuntime.handleOwner(req, res, url, session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/carrier-billing') &&
        (await (await carrierBilling()).handle(req, res, url, privateOutputSession || session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/setup-guide/') &&
        (await setupGuide.handle(req, res, url, session, payload))
      )
        return true;
      if (
        storeNetwork &&
        (await storeNetwork.handleBusiness(
          req,
          res,
          url,
          url.pathname.startsWith('/api/store-network/renewal/') ? ownerAccessSession : session,
          payload,
          { staffEngine, getRegister: register.getStore }
        ))
      )
        return true;
      if (url.pathname === '/api/shipping-assistance') {
        security.requireManager(session);
        send(res, 200, await assistance.save(payload));
        return true;
      }
      if (url.pathname === '/api/address-database/install') {
        addressSetupOwner(session);
        if (
          req.method !== 'POST' ||
          payload.confirmed !== true ||
          Object.keys(payload).some(k => k !== 'confirmed')
        )
          throw new ShippingError(
            'ADDRESS_SETUP_CONFIRM_REQUIRED',
            'Review the space needed, then choose Download address list.',
            400
          );
        const setup = await addressSetup();
        addressSetupOwner(session);
        send(res, 202, await setup.start());
        return true;
      }
      if (url.pathname === '/api/addresses/verify') {
        security.rateLimit(session, 'address-check', { limit: 20, windowMs: 60000 });
        send(res, 200, await assistance.verify(payload.address));
        return true;
      }
      const tracking = url.pathname.match(/^\/api\/shipments\/([a-f0-9-]{36})\/tracking\/(refresh|review)$/i);
      if (tracking) {
        if (req.method !== 'POST') {
          send(res, 404, { error: 'This action is not available.' });
          return true;
        }
        trackingReadCheck();
        security.rateLimit(session, 'tracking-check', { limit: 30, windowMs: 60000 });
        const transient =
          tracking[2].toLowerCase() === 'refresh' &&
          payload &&
          typeof payload === 'object' &&
          !Array.isArray(payload) &&
          Object.keys(payload).length === 0;
        let result;
        if (transient) {
          result = await assistance.tracking(tracking[1], { authorizeNow: trackingReadCheck });
          res.setHeader?.('X-ShipSimple-Tracking-Storage', 'transient');
        } else {
          const options = { authorizeNow: trackingReadCheck, actor: trackingActorSnapshot };
          result =
            tracking[2].toLowerCase() === 'review'
              ? await trackingService.review(tracking[1].toLowerCase(), payload, options)
              : await trackingService.check(tracking[1].toLowerCase(), payload, options);
        }
        trackingReadCheck();
        send(res, 200, result);
        return true;
      }

      if (url.pathname === '/api/shipping-pricing') {
        security.requireManager(session);
        const result = await saveShippingPricing(store, payload, now);
        configRevision++;
        quotes.clear();
        send(res, 200, result);
        return true;
      }
      if (url.pathname === '/api/packing/catalog') {
        security.requireManager(session);
        const inventory = await register.getStore();
        security.requireManager(session);
        send(
          res,
          200,
          await savePackingCatalog(store, payload, {
            inventoryCatalog: inventory.catalog({ manager: true }),
            authorizeNow: () => security.requireManager(session),
          })
        );
        return true;
      }
      if (await receiptBranding.handle(req, res, url, session, payload)) return true;
      if (await storeAppearance.handle(req, res, url, session, payload)) return true;
      if (
        url.pathname.startsWith('/api/return-charges') &&
        (await returnCharges.handle(req, res, url, paymentRequestSession(session), payload))
      )
        return true;
      if (squareAction) return await squareTerminal.cart(req, res, url, requestSession, payload);
      if (stripeAction) return await stripeRegister.cart(req, res, url, requestSession, payload);
      if (
        url.pathname.startsWith('/api/register') &&
        (await register.handle(req, res, url, requestSession, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/mail-services-extras') &&
        (await (await mailExtras()).handle(req, res, url, privateOutputSession || session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/mail-services') &&
        (await (await mail()).handle(req, res, url, privateOutputSession || session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/counter-utilities') &&
        (await (await utilities()).handle(req, res, url, privateOutputSession || session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/notary-log') &&
        (await (await notaryLog()).handle(req, res, url, privateOutputSession || session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/claims') &&
        (await (await claims()).handle(req, res, url, privateOutputSession || session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/printer-routing') &&
        (await (await printerRoutingApi()).handle(req, res, url, session, payload, receiptHardwareAccess))
      )
        return true;
      if (url.pathname.startsWith('/api/kiosk')) {
        const queue = await kioskQueueApi();
        if (url.pathname.startsWith('/api/kiosk/queue/')) {
          privateOutputSession.counterPermissionCheckNow('counter');
        }
        if (await queue.handle(req, res, url, privateOutputSession || session, payload)) return true;
      }
      if (
        url.pathname.startsWith('/api/catalog-visuals') &&
        (await (await catalogVisualsApi()).handle(req, res, url, session, payload))
      )
        return true;
      if (
        url.pathname === '/api/easypost-services' &&
        (await (await easyPostServicesApi()).handle(req, res, url, session, payload))
      )
        return true;
      if (req.method === 'POST' && url.pathname === '/api/reports/carrier-audit') {
        return await storeReports.carrierAudit(res, payload, privateOutputCheck);
      }
      if (req.method === 'POST' && url.pathname === '/api/search/rebuild') {
        const idx = await getSqliteIndex({ forceRebuild: true });
        privateOutputSession.counterPermissionCheckNow('counter');
        send(res, 200, idx.stats());
        return true;
      }
      if (
        url.pathname.startsWith('/api/customer-accounts') &&
        (await (await accounts()).handle(req, res, url, privateOutputSession || session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/customer-import') &&
        (await (await customerImport()).handle(req, res, url, privateOutputSession || session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/retail-tag-batches') &&
        (await (await retailTags()).handle(req, res, url, retailTagAccess, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/inventory-purchasing') &&
        (await (await purchasing()).handle(req, res, url, purchasingSession || session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/label-designer') &&
        (await (await labelDesigner()).handle(req, res, url, privateOutputSession || session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/carrier-closeout') &&
        (await (await closeout()).handle(req, res, url, privateOutputSession || session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/notifications') &&
        (await (await notifications()).handle(req, res, url, privateOutputSession || session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/mailbox-forms') &&
        (await (await mailboxForms()).handle(req, res, url, privateOutputSession || session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/accounting-export') &&
        (await (await accounting()).handle(req, res, url, privateOutputSession || session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/package-shelf-labels') &&
        (await (await shelfLabels()).handle(req, res, url, session, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/imported-labels') &&
        (await (await imported()).handle(req, res, url, privateOutputSession || session, payload))
      )
        return true;
      if (url.pathname === '/api/backups/review-restored') {
        security.requireManager(session);
        if (store.read().rescueReviewRequired)
          throw new ShippingError(
            'RESCUE_REVIEW_REQUIRED',
            'Finish the separate owner rescue review after checking every original shipment. The normal recovery checkbox cannot clear this stop.'
          );
        if (payload.confirmed !== true || typeof payload.note !== 'string' || payload.note.trim().length < 10)
          throw new ShippingError(
            'RESTORE_REVIEW_REQUIRED',
            'Record the manager’s carrier-account and restored-record checks before enabling new purchases.'
          );
        const records = await (await shipping.getStore()).listAll();
        if (
          store.read().shippingHold ||
          records.some(
            record =>
              ['purchasing', 'purchase_unknown'].includes(record.status) ||
              record.storageStatus === 'incomplete'
          )
        )
          throw new ShippingError(
            'RESTORE_REVIEW_REQUIRED',
            'Resolve all held or incomplete restored shipments in history before enabling new purchases.'
          );
        await store.update(data => {
          data.restoreReviewedAt = now();
          data.restoreReviewNote = payload.note.trim().slice(0, 500);
          delete data.restoreReviewRequired;
        });
        send(res, 200, { reviewed: true });
        return true;
      }
      if (
        contentsReviewAccess &&
        (await (await contentsReviews()).handle(req, res, url, contentsReviewAccess, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/carrier-programs') &&
        (await (await carrierCapabilities()).handle(req, res, url, carrierProgramAccess, payload))
      )
        return true;
      if (
        url.pathname.startsWith('/api/store-trial/') &&
        (await (await commissioning()).handle(req, res, url, session, payload, commissioningAccess))
      )
        return true;
      if (
        url.pathname.startsWith('/api/rescue/') &&
        (await (await rescueApi()).handle(req, res, url, session, payload, rescueRequestAccess))
      ) {
        if (url.pathname === '/api/rescue/restore') await storeNetwork?.afterRestore?.();
        return true;
      }
      if (
        url.pathname.startsWith('/api/backups/') &&
        (await (await backupApi()).handle(req, res, url, backupAccessSession, payload))
      ) {
        if (url.pathname === '/api/backups/restore') await storeNetwork?.afterRestore?.();
        return true;
      }
      if (url.pathname === '/api/shipments/manual' && store.read().shippingHold?.type === 'website_workflow')
        throw new ShippingError(
          'WEBSITE_WORKFLOW_ACTIVE',
          'Finish the current guided website shipment instead of saving it again as a separate shipment.'
        );
      if (
        store.read().rescueReviewRequired &&
        req.method === 'POST' &&
        url.pathname.startsWith('/api/website-workflows') &&
        (!url.pathname.endsWith('/action') || !['resolve', 'resolve_box', 'cancel'].includes(payload.action))
      )
        throw new ShippingError(
          'RESCUE_REVIEW_REQUIRED',
          'Only original carrier-result reconciliation is available until the owner rescue review is finished. No new carrier action was started.'
        );
      if (await website.handle(req, res, url, session, payload)) return true;
      if (
        await operations.handle(req, res, url, privateOutputSession || session, payload, {
          actor: requestActor,
        })
      )
        return true;
      if (await counter.handle(req, res, url, privateOutputSession || session, payload)) return true;
      if (
        await shipping.handle(
          req,
          res,
          url,
          url.pathname === '/api/printer/sample' ? privateOutputSession : session,
          payload
        )
      )
        return true;
      if (url.pathname === '/api/setup' && req.method === 'POST') {
        const settings = validateSettings(payload.settings);
        const logo = Object.hasOwn(payload, 'logo') ? normalizeReceiptLogo(payload.logo) : undefined;
        await security.setupManager(payload.pin, {
          authorizeNow: () => stationFromSession(session),
          initializeStore(data) {
            if (data.maintenanceRestorePending)
              throw new ShippingError(
                'RESTORE_RESTART_REQUIRED',
                'Finish the pending recovery before setting up this store.',
                409
              );
            if (logo && data.receiptBranding !== undefined)
              throw new ReceiptBrandingError(
                'RECEIPT_LOGO_CHANGED',
                'A logo choice is already saved. Continue without adding a new logo, then change it in Store settings if needed.',
                409
              );
            data.settings = settings;
            if (logo) data.receiptBranding = { revision: 1, logo };
          },
        });
        configRevision++;
        quotes.clear();
        await security.unlock(session, payload.pin);
        send(res, 200, await publicState(session));
        return true;
      }
      if (url.pathname === '/api/unlock' && req.method === 'POST') {
        security.rateLimit(session, 'manager-unlock', { limit: 15, windowMs: 60000, sharedLimit: 25 });
        await security.unlock(session, payload.pin);
        easyPostTest.forgetSession(session);
        send(res, 200, await publicState(session));
        return true;
      }
      if (url.pathname === '/api/lock' && req.method === 'POST') {
        security.lock(session);
        easyPostTest.forgetSession(session);
        send(res, 200, await publicState(session));
        return true;
      }
      if (url.pathname === '/api/settings' && req.method === 'POST') {
        security.requireManager(session);
        const settings = validateSettings(payload);
        await store.update(data => {
          if (data.shippingHold)
            throw new ShippingError(
              'PURCHASE_ON_HOLD',
              'Finish the purchase or reconcile its hold before changing store settings.'
            );
          data.settings = settings;
        });
        configRevision++;
        quotes.clear();
        send(res, 200, await publicState(session));
        return true;
      }
      if (url.pathname === '/api/providers/easypost') {
        const ownerCheck = () => {
          ownerAccessSession.ownerCredentialRequestCheckNow?.({ owner: true });
          security.requireManager(ownerAccessSession);
        };
        ownerCheck();
        const nextData = store.read();
        if (req.method === 'DELETE') delete nextData.easypost;
        else nextData.easypost = safeEasyPostConfig(payload, nextData.easypost);
        await shipping.withCredentialChange({ provider: 'easypost', nextData }, async sourceCheck => {
          const guard = () => {
            ownerCheck();
            sourceCheck();
          };
          if (req.method !== 'DELETE') {
            await verifyEasyPostAccounts(nextData.easypost, { fetchImpl, timeoutMs: 12000 });
            guard();
          }
          await store.update(
            data => {
              guard();
              if (req.method === 'DELETE') delete data.easypost;
              else data.easypost = nextData.easypost;
            },
            { authorizeNow: guard }
          );
        });
        configRevision++;
        quotes.clear();
        connectionState.clear();
        send(res, 200, await publicState(session));
        return true;
      }
      const match = url.pathname.match(/^\/api\/carriers\/(dhl|fedex|ups|usps)$/);
      if (match) {
        const ownerCheck = () => {
          ownerAccessSession.ownerCredentialRequestCheckNow?.({ owner: true });
          security.requireManager(ownerAccessSession);
        };
        ownerCheck();
        const id = match[1],
          nextData = store.read();
        if (req.method === 'DELETE') delete nextData.carriers[id];
        else nextData.carriers[id] = safeCredentials(id, payload, nextData.carriers[id]);
        await shipping.withCredentialChange(
          { provider: 'direct', carrier: id, nextData },
          async sourceCheck => {
            const guard = () => {
              ownerCheck();
              sourceCheck();
            };
            await store.update(
              data => {
                guard();
                if (req.method === 'DELETE') delete data.carriers[id];
                else data.carriers[id] = nextData.carriers[id];
              },
              { authorizeNow: guard }
            );
          }
        );
        configRevision++;
        connectionState.delete(id);
        quotes.clear();
        send(res, 200, await publicState(session));
        return true;
      }
      if (['/api/rates', '/api/rate-searches'].includes(url.pathname) && req.method === 'POST') {
        security.rateLimit(session, 'rates', { limit: 20, windowMs: 60000 });
        const job = beginRateSearch(payload, session);
        if (url.pathname === '/api/rates') await job.done;
        send(res, 200, rateSearchSnapshot(job, session));
        return true;
      }
      const cancelSearch = url.pathname.match(/^\/api\/rate-searches\/([a-f0-9-]{36})$/);
      if (cancelSearch && req.method === 'DELETE') {
        const job = rateSearches.get(cancelSearch[1]);
        if (!job || job.key !== sessionKey(session))
          throw new ShippingError('RATE_SEARCH_NOT_FOUND', 'This rate search was not found.', 404);
        cancelRateSearch(job);
        send(res, 200, { cancelled: true });
        return true;
      }
      if (url.pathname === '/api/quote' && req.method === 'POST') {
        prune();
        const record = getQuote(payload.id, session);
        const { shipment: s } = record,
          packing = calculatePackingTotals(payload.packingLines || [], getPackingCatalog(store)),
          q = {
            ...record.quote,
            shippingCustomerTotalCents: record.quote.totalCents,
            packingTotalCents: packing.packingTotalCents,
            packingLines: publicPackingLines(packing.lines),
            totalCents: record.quote.totalCents + packing.packingTotalCents,
          };
        if (packing.lines.length && payload.packingCatalogRevision !== packing.catalogRevision)
          throw new ShippingError(
            'PACKING_PRICE_CHANGED',
            'Packing prices changed. Review the current packing choices and customer total.'
          );
        if (!Number.isSafeInteger(q.totalCents) || q.totalCents > MONEY_LIMIT)
          throw new ShippingError(
            'INVALID_CUSTOMER_TOTAL',
            'Review the packing quantities and customer total.'
          );
        const cents = BigInt(q.totalCents),
          amount = `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
        send(res, 200, {
          ...q,
          copyAmount: amount,
          shippingNote: [
            `${NAMES[q.carrier]} — ${q.serviceName}`,
            `Shipping service: ${formatMoney(q.shippingCustomerTotalCents)} USD`,
            ...(q.packingTotalCents ? [`Packing: ${formatMoney(q.packingTotalCents)} USD`] : []),
            `Total: ${formatMoney(q.totalCents)} USD before POS tax`,
            `${q.packageCount || 1} box${q.packageCount > 1 ? 'es' : ''} · carrier markup and handling included once`,
            ...getShipmentPackages(s).map(
              p =>
                `Box ${p.sequenceNumber}: ${p.weight.pounds} lb · ${p.dimensions.length} × ${p.dimensions.width} × ${p.dimensions.height} in`
            ),
            `${s.origin.postalCode} → ${s.destination.countryCode} ${s.destination.postalCode}`,
            `Ship date: ${s.shipDate}`,
            s.destination.countryCode !== 'US'
              ? 'Duties and import charges may be additional; confirm payer with carrier.'
              : '',
            'Price quote only. Check shipment history for label-purchase status.',
          ]
            .filter(Boolean)
            .join('\n'),
        });
        return true;
      }
      send(res, 404, { error: 'This action is not available.' });
      return true;
    } catch (error) {
      if (error?.name === 'SenderValidationError') {
        send(res, 400, { error: error.message, code: error.code, fields: error.fields });
        return true;
      }
      if (error instanceof ValidationError) {
        send(res, 400, { error: error.message, code: error.code, fields: error.errors });
        return true;
      }
      if (error?.name === 'SecurityError') {
        send(res, error.status || 403, { error: error.message, code: error.code });
        return true;
      }
      if (
        error instanceof ShippingError ||
        [
          'MarginReportError',
          'CarrierAuditError',
          'KioskQueueError',
          'TrackingObservationError',
          'WorkspaceLayoutError',
          'CancellationCheckError',
          'ContentsReviewError',
          'CapacityError',
          'RecordHistoryError',
          'MigrationError',
          'ShippingSourceError',
          'CommissioningError',
          'ReleaseError',
          'CarrierBillingError',
          'CarrierCapabilityError',
          'ReturnChargeError',
          'SetupGuideError',
          'StationError',
          'ContinuityError',
          'StoreNetworkError',
          'StationPrintError',
          'PrintError',
          'ShipmentStoreError',
          'ShippingHoldError',
          'CounterApiError',
          'CounterDataError',
          'AddressAssistError',
          'LocalAddressError',
          'AddressDatabaseSetupError',
          'OfflinePostalError',
          'ReportError',
          'BrowserHelperError',
          'PackingError',
          'OperationsError',
          'BackupError',
          'WebsiteWorkflowError',
          'RegisterError',
          'MailServicesError',
          'PricingRulesError',
          'StaffError',
          'ShippingAssistanceError',
          'SquareTerminalError',
          'StripeTerminalError',
          'ShipmentHistoryError',
          'ShippingOverviewError',
          'PackageShelfLabelsError',
          'CustomerAccountsError',
          'ImportedLabelsError',
          'ReceiptBrandingError',
          'StoreAppearanceError',
          'ContentsSafetyError',
          'WorkDraftError',
          'SealedRescueError',
          'StocktakeError',
        ].includes(error?.name)
      ) {
        send(res, error.status || 409, {
          error: error.message,
          code: error.code,
          ...(error.code === 'REGISTER_CART_OTHER_STATION'
            ? {
                cartId: error.cartId,
                stationId: error.stationId,
                stationName: error.stationName,
                expectedRevision: error.expectedRevision,
              }
            : {}),
        });
        return true;
      }
      if (error?.name === 'CarrierError') {
        send(res, 400, { error: String(error.message).slice(0, 500), code: error.code });
        return true;
      }
      send(res, 500, {
        error:
          'ToughShip could not confirm that action. For purchases or printing, check shipment history and the carrier account before trying another action.',
        code: 'INTERNAL_ERROR',
      });
      return true;
    } finally {
      if (countedMutation) activeMutations--;
      if (countedRestore) restoreActions--;
      releaseCatalogReferences?.();
    }
  };
  // A backup authority can start with an owner PIN only. Any existing business
  // setup, history or protected side record makes the conversion fail closed.
  handleApi.emptyStoreGuard = async ({ allowOwnerSetup = false } = {}) => {
    if (typeof allowOwnerSetup !== 'boolean') throw TypeError('Choose the explicit empty-device policy.');
    const reg = await register.getStore(),
      mailEngine = await (await mail()).getStore(),
      accountEngine = await (await accounts()).getStore(),
      operationsEngine = await operations.getStore(),
      staffEngine = await staff.getStore(),
      shipmentEngine = await shipping.getStore();
    const shipments = await shipmentEngine.listAll(),
      optional = [
        importedLabelsStore,
        returnChargesStore,
        mailExtrasStore,
        labelDesignerStore,
        carrierCloseoutStore,
        notificationsStore,
        mailboxFormsStore,
        shelfLabelsStore,
        carrierBillingStore,
        retailTagBatchStore,
      ].filter(Boolean);
    const haveFiles = () => {
      if (!store.directory) return false;
      try {
        const root = path.resolve(store.directory);
        if (path.resolve(realpathSync(root)).toLowerCase() !== root.toLowerCase()) return true;
        const visit = folder => {
          for (const row of readdirSync(folder, { withFileTypes: true })) {
            const target = path.join(folder, row.name);
            if (row.isSymbolicLink() || lstatSync(target).isSymbolicLink()) return true;
            if (row.isDirectory()) {
              if (visit(target)) return true;
            } else if (path.relative(root, target) !== 'settings.protected.json') return true;
          }
          return false;
        };
        return visit(root);
      } catch {
        return true;
      }
    };
    const arraysHaveRecords = value =>
      !!value && Object.values(value).some(item => Array.isArray(item) && item.length > 0);
    return () => {
      const data = store.read(),
        r = reg.read(),
        m = mailEngine.read(),
        a = accountEngine.read(),
        o = operationsEngine.read(),
        staffData = staffEngine.snapshot(),
        base = initialRegisterState();
      const otherSettings =
        Object.entries(data).some(
          ([key, value]) =>
            !['settings', 'managerPinHash', 'managerAuth', 'ownerSecurity', 'carriers'].includes(key) &&
            value !== undefined
        ) || Object.keys(data.carriers || {}).length > 0;
      const registerRecords = REGISTER_MAPS.some(key =>
        key === 'carts'
          ? Object.values(r.carts || {}).some(cart => cart.lines?.length)
          : Object.keys(r[key] || {}).length > 0
      );
      const suppliedRecords = optional.some(engine => {
        const value = engine.read?.() || engine.snapshot?.();
        return Array.isArray(value) ? value.length > 0 : arraysHaveRecords(value);
      });
      const wrongMode =
        allowOwnerSetup && storeNetwork?.continuityInfo?.().mode !== 'standalone' && !!storeNetwork;
      if (
        activeMutations ||
        catalogReferenceGate.pending ||
        (!allowOwnerSetup && data.managerPinHash) ||
        JSON.stringify(data.settings) !== JSON.stringify(DEFAULT_SETTINGS) ||
        otherSettings ||
        JSON.stringify(r.settings) !== JSON.stringify(base.settings) ||
        r.catalog.items.length ||
        r.catalog.retailCategories?.length ||
        registerRecords ||
        arraysHaveRecords(m) ||
        arraysHaveRecords(a) ||
        arraysHaveRecords(o) ||
        arraysHaveRecords(staffData) ||
        shipments.length ||
        suppliedRecords ||
        wrongMode ||
        haveFiles()
      )
        throw new ShippingError(
          'NETWORK_LOCAL_RECORDS_EXIST',
          'This PC already has store setup or saved records. Use a new empty PC for this connection; existing records were kept.',
          409
        );
      return true;
    };
  };
  handleApi.guardUpdates = (req, url) => appUpdates.guard(req.method, url.pathname);
  handleApi.authorizeOwnerNow = session => {
    stationFromSession(session);
    security.requireManager(session);
    if (typeof session.counterPermissionCheckNow !== 'function')
      throw new ShippingError(
        'CONTINUITY_OWNER_REQUIRED',
        'Unlock owner access before changing automatic backup.',
        401
      );
    const proof = session.counterPermissionCheckNow('owner');
    if (proof?.then) {
      proof.catch?.(() => {});
      throw new ShippingError('CONTINUITY_OWNER_REQUIRED', 'The owner check must finish first.', 401);
    }
    if (proof?.kind !== 'owner' || proof.authenticated !== true)
      throw new ShippingError(
        'CONTINUITY_OWNER_REQUIRED',
        'Unlock owner access before changing automatic backup.',
        401
      );
    return proof;
  };
  handleApi.pauseBackground = async () => {
    await automaticTracking.pause();
    if (backups.started()) await (await backups()).stop?.();
    if (notifications.started()) await (await notifications()).stop?.();
  };
  handleApi.backgroundTick = async () => {
    if (!store.directory) return;
    await (await backups()).tick();
    await (await notifications()).tick();
    if (!activeMutations && !inFlight) {
      const where = storeNetwork?.continuityInfo?.();
      await runWithStation({ stationId: where?.localStationId, stationName: where?.stationName }, () =>
        automaticTracking.tick()
      );
    }
  };
  handleApi.drain = async () => {
    await handleApi.pauseBackground();
    for (const job of rateSearches.values()) cancelRateSearch(job);
    const until = Date.now() + 30000;
    while (
      activeMutations ||
      catalogReferenceGate.pending ||
      inFlight ||
      (carrierBilling.started() && (await carrierBilling()).isBusy()) ||
      (printer?.activeWorkBusy?.() ?? printer?.busy?.())
    ) {
      if (Date.now() >= until)
        throw new ShippingError(
          'CONTINUITY_STORE_BUSY',
          'Wait for the current save or device job before moving the shared store.',
          503
        );
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  };
  handleApi.shutdownForContinuity = async () => {
    await handleApi.drain();
    await handleApi.close();
  };
  handleApi.close = async () => {
    if (sqliteIndexInstance) {
      sqliteIndexInstance.close();
      sqliteIndexInstance = null;
    }
    if (kioskQueueApi.started()) {
      try {
        await (await kioskQueueApi()).close?.();
      } catch {}
    }
    await automaticTracking.close();
    practiceLaunch.close();
    easyPostTest.close();
    squareTerminal.close();
    stripeSetup.close();
    if (retailTags.started()) await (await retailTags()).close();
    if (addressSetup.started()) await (await addressSetup()).close?.();
    await counter.close?.();
    if (postageReference.started()) await (await postageReference()).close?.();
    if (backups.started()) {
      try {
        (await backups()).stop?.();
      } catch {}
    }
    for (const job of rateSearches.values()) cancelRateSearch(job);
    if (notifications.started()) {
      try {
        (await notifications()).stop();
      } catch {}
    }
    if (accounting.started()) {
      try {
        (await accounting()).close();
      } catch {}
    }
    if (practiceModule.started()) {
      try {
        await (await practiceModule()).stopPractice(store);
      } catch {}
    }
  };
  return Object.assign((req, res, url, context) => {
    const guarded =
      /^\/api\/(?:register|shipments|website-workflows|mail-services|mail-services-extras|carrier-closeout|customer-accounts|return-charges)(?:\/|$)/.test(
        url.pathname
      );
    const work = () => withOwnerAuthorization(() => handleApi(req, res, url, context));
    if (!guarded) return work();
    const access = capturePaymentAccess({
      session: context.session,
      security,
      staffEngineNow: () => staff.getStoreNow(),
      permission: staffPermission(req.method, url) || 'counter',
    });
    if (
      /^\/api\/shipments\/[a-f0-9-]{36}\/cancellation-(?:status|checks\/[a-f0-9-]{36})$/.test(url.pathname)
    ) {
      const original = staffOwnerReadScope({
          session: context.session,
          security,
          staffEngineNow: () => staff.getStoreNow(),
        }),
        paymentCheck = access.check;
      access.check = () => {
        original();
        return paymentCheck();
      };
    }
    return runWithPaymentAccess(access, work);
  }, handleApi);
}
