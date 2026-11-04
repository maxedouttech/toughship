import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {randomUUID} from 'node:crypto';
import {mkdir,open,readFile,readdir,unlink} from 'node:fs/promises';
import path from 'node:path';
import {createWindowsCipher, restrictWindowsDirectory} from './store.mjs';
import {shipmentPackageCount, shipmentTrackingNumbers, shipmentRecoveryTrackingNumbers} from './shipment-summary.mjs';

export const MAX_REPORT_BYTES = 8 * 1024 * 1024;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const CARRIERS = new Set(['dhl', 'fedex', 'ups', 'usps']);
const COMPLETE = new Set(['purchased', 'manual_recorded']);
const PENDING = new Set(['prepared', 'purchasing', 'website_in_progress']);
const FINANCIAL_STATUSES = new Set(['confirmed_difference', 'staff_reported', 'estimate_only', 'payment_unattested', 'pending', 'void_or_refund_review', 'review_required']);
const NOTICE = 'Rows marked shipsimple_register link to a saved local cash/check receipt, not bank clearance or card processing. Review register refunds and tax totals separately. Legacy payment is a staff attestation, not verification by Silver. Website charges are staff reported, not verified by a carrier API. Carrier estimates are not confirmed charges. Differences include packing retail charges and are not accounting profit; packing costs, carrier invoices, adjustments, taxes, refunds and other costs need separate reconciliation. Void or refund states are excluded from confirmed totals.';
const PACKING_TOTAL_KEYS=['packingRevenueCents','packingKnownCostCents','packingUnknownCostCount'];
const TOTAL_KEYS = ['rowCount', 'boxCount', 'confirmedCount', 'staffReportedCount', 'estimatedCount', 'pendingCount', 'reviewCount', 'voidOrRefundCount', 'paymentUnattestedCount', 'confirmedCustomerChargeCents', 'confirmedCarrierChargeCents', 'confirmedDifferenceCents', 'staffReportedCustomerChargeCents', 'staffReportedCarrierChargeCents', 'staffReportedDifferenceCents', 'pendingCustomerChargeCents', 'pendingCarrierEstimateCents',...PACKING_TOTAL_KEYS];
const ROW_TEXT_KEYS = ['id', 'carrier', 'status', 'source', 'ticketReference', 'trackingNumber', 'serviceName', 'printStatus', 'storageStatus', 'saleId', 'receiptNumber', 'paymentSource'];
const ROW_MONEY_KEYS = ['customerChargeCents', 'carrierEstimateCents', 'carrierConfirmedChargeCents', 'confirmedDifferenceCents', 'carrierStaffReportedChargeCents', 'staffReportedDifferenceCents'];
const copy = value => structuredClone(value);

export class ReportError extends Error {
  constructor(code, message, status = 400) {super(message); this.name = 'ReportError'; this.code = code; this.status = status;}
}
function invalid(message) {return new ReportError('INVALID_REPORT', message);}
function storageFailure() {return new ReportError('REPORT_STORAGE_UNAVAILABLE', 'Saved reports could not be read or updated. Check the Windows account and protected report storage. Existing reports have not been replaced.', 500);}
function reportAuthorization(check){if(check===undefined)return;if(typeof check!=='function')throw new TypeError('Report authorization must be a trusted synchronous callback.');const value=check();if(value===false||value?.then){value?.catch?.(()=>{});throw new ReportError('REPORT_ACCESS_CHANGED','The employee or owner access changed. Reopen Shipment reports.',401);}}
const reportGuardError=error=>error?.code==='REPORT_ACCESS_CHANGED'||['StaffError','SecurityError','RegisterError','StationError'].includes(error?.name);
function text(value, max = 200) {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw invalid('A report field contains invalid text.');
  return value;
}
function cents(value, field, {signed = false} = {}) {
  if (value == null) return null;
  if (!Number.isSafeInteger(value) || (!signed && value < 0)) throw invalid(`The ${field} amount must be a safe integer number of cents.`);
  return value;
}
function add(a, b) {
  const total = a + b;
  if (!Number.isSafeInteger(total)) throw new ReportError('REPORT_TOTAL_TOO_LARGE', 'The report total exceeds the exact money limit. Use a shorter date range.');
  return total;
}
function timestamp(value) {
  if ((typeof value !== 'number' && typeof value !== 'string') || value === '' || (typeof value === 'number' && !Number.isSafeInteger(value))) throw invalid('A shipping record has an invalid creation time.');
  // A local timestamp without an explicit offset has no unambiguous store day.
  if (typeof value === 'string' && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) throw invalid('Use a creation timestamp with an explicit time zone.');
  const result = new Date(value).getTime();
  if (!Number.isSafeInteger(result)) throw invalid('A shipping record has an invalid creation time.');
  return result;
}
function dateFilter(value, field) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) throw invalid(`Use YYYY-MM-DD for the ${field} date.`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw invalid(`The ${field} date does not exist.`);
  return value;
}
function dateFormatter(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone || timeZone.length > 100) throw invalid('Choose a valid store time zone.');
  try {return new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'});} catch {throw invalid('Choose a valid store time zone.');}
}
function dayAt(formatter, value) {
  const parts = Object.fromEntries(formatter.formatToParts(value).map(part => [part.type, part.value]));
  return `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`;
}
function filters({from, to, timeZone = 'America/Los_Angeles', carrier, ticketQuery, status}) {
  from = dateFilter(from, 'start'); to = dateFilter(to, 'end');
  if (from && to && from > to) throw invalid('The report end date must be on or after the start date.');
  const formatter = dateFormatter(timeZone);
  carrier = text(carrier, 20).trim().toLowerCase();
  if (carrier === 'all') carrier = '';
  if (carrier && !CARRIERS.has(carrier)) throw invalid('Choose DHL, FedEx, UPS or USPS for the carrier filter.');
  status = text(status, 80).trim().toLowerCase();
  if (status === 'all') status = '';
  if (status && !/^[a-z_]+$/.test(status)) throw invalid('Choose a valid shipping status filter.');
  ticketQuery = text(ticketQuery, 200).trim();
  return {from, to, timeZone, carrier, ticketQuery, status, formatter};
}
function totalsFor(rows) {
  const totals = Object.fromEntries(TOTAL_KEYS.map(key => [key, 0]));
  for (const row of rows) {
    totals.rowCount = add(totals.rowCount, 1);
    totals.boxCount = add(totals.boxCount, row.packageCount);
    if (!row.paymentAttested) totals.paymentUnattestedCount = add(totals.paymentUnattestedCount, 1);
    if(['confirmed_difference','staff_reported'].includes(row.financialStatus)){
      totals.packingRevenueCents=add(totals.packingRevenueCents,row.packingChargeCents);
      if(row.packingCostCents===null)totals.packingUnknownCostCount=add(totals.packingUnknownCostCount,1);
      else totals.packingKnownCostCents=add(totals.packingKnownCostCents,row.packingCostCents);
    }
    switch (row.financialStatus) {
      case 'confirmed_difference':
        totals.confirmedCount = add(totals.confirmedCount, 1);
        totals.confirmedCustomerChargeCents = add(totals.confirmedCustomerChargeCents, row.customerChargeCents);
        totals.confirmedCarrierChargeCents = add(totals.confirmedCarrierChargeCents, row.carrierConfirmedChargeCents);
        totals.confirmedDifferenceCents = add(totals.confirmedDifferenceCents, row.confirmedDifferenceCents);
        break;
      case 'staff_reported':
        totals.staffReportedCount = add(totals.staffReportedCount, 1);
        totals.staffReportedCustomerChargeCents = add(totals.staffReportedCustomerChargeCents, row.customerChargeCents);
        totals.staffReportedCarrierChargeCents = add(totals.staffReportedCarrierChargeCents, row.carrierStaffReportedChargeCents);
        totals.staffReportedDifferenceCents = add(totals.staffReportedDifferenceCents, row.staffReportedDifferenceCents);
        break;
      case 'void_or_refund_review': totals.voidOrRefundCount = add(totals.voidOrRefundCount, 1); break;
      default:
        if (row.financialStatus === 'estimate_only') totals.estimatedCount = add(totals.estimatedCount, 1);
        else if (row.financialStatus === 'pending') totals.pendingCount = add(totals.pendingCount, 1);
        else totals.reviewCount = add(totals.reviewCount, 1);
        totals.pendingCustomerChargeCents = add(totals.pendingCustomerChargeCents, row.customerChargeCents ?? 0);
        totals.pendingCarrierEstimateCents = add(totals.pendingCarrierEstimateCents, row.carrierEstimateCents ?? 0);
    }
  }
  return totals;
}

// Pure apart from creation time. Every supplied record is examined; callers must
// provide the complete store iterator rather than a limited history page.
export function buildReport({records, from, to, timeZone = 'America/Los_Angeles', carrier, ticketQuery, status} = {}) {
  if (!records || typeof records === 'string' || typeof records[Symbol.iterator] !== 'function') throw invalid('Supply all shipping records to build a report.');
  const selected = filters({from, to, timeZone, carrier, ticketQuery, status}), rows = [], ids = new Set();
  for (const record of records) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) throw invalid('A shipping record is invalid.');
    const createdAt = timestamp(record.createdAt), storeDay = dayAt(selected.formatter, createdAt);
    const rowCarrier = text(record.carrier, 20).toLowerCase(), rowStatus = text(record.status, 80).toLowerCase();
    const ticketReference = text(record.receiptNumber || record.ticketNumber || record.ticketReference || record.silverTicketReference || '', 200);
    if ((selected.from && storeDay < selected.from) || (selected.to && storeDay > selected.to) || (selected.carrier && rowCarrier !== selected.carrier) || (selected.status && rowStatus !== selected.status) || (selected.ticketQuery && !ticketReference.toLowerCase().includes(selected.ticketQuery.toLowerCase()))) continue;
    const id = text(record.id, 200);
    if (!id || ids.has(id)) throw invalid('Shipping records need unique IDs; the report cannot count a duplicate.');
    ids.add(id);
    if (!CARRIERS.has(rowCarrier) || !rowStatus) throw invalid('A shipping record has an invalid carrier or status.');
    const customerChargeCents = cents(record.customerTotalCents, 'customer charge');
    const packingChargeCents=cents(record.packingTotalCents,'packing charge')??0;
    const shippingCustomerChargeCents=record.shippingCustomerTotalCents===undefined?(customerChargeCents===null?null:customerChargeCents-packingChargeCents):cents(record.shippingCustomerTotalCents,'shipping customer charge');
    const packingCostCents=record.packingCostCents===undefined?((record.packingLineCount??record.packingLines?.length??0)>0?null:0):cents(record.packingCostCents,'packing store cost');
    if(shippingCustomerChargeCents!==null&&(shippingCustomerChargeCents<0||customerChargeCents!==null&&add(shippingCustomerChargeCents,packingChargeCents)!==customerChargeCents))throw invalid('Shipping and packing charges must match the customer total.');
    const carrierEstimateCents = cents(record.carrierEstimateCents, 'carrier estimate');
    const recordedCarrierChargeCents = cents(record.carrierChargeCents, 'confirmed carrier charge');
    const staffReportedCarrierCostCents = cents(record.staffReportedCarrierCostCents, 'staff reported carrier cost');
    const paymentAttested = record.payment?.confirmed === true;
    const saleId=text(record.saleId||record.payment?.saleId||'',200),receiptNumber=text(record.receiptNumber||'',200),registerPaymentRecorded=paymentAttested&&(record.paymentSource==='shipsimple_register'||record.payment?.source==='shipsimple_register')&&UUID.test(saleId)&&!!receiptNumber,paymentSource=registerPaymentRecorded?'shipsimple_register':'legacy_staff_statement';
    const storageStatus = text(record.storageStatus, 80), unresolvedStorage = !!storageStatus;
    const website = ['website', 'manual'].includes(record.source) || ['external_completed', 'manual_recorded'].includes(rowStatus);
    const isComplete = !unresolvedStorage && (website ? ['external_completed', 'manual_recorded'].includes(rowStatus) : COMPLETE.has(rowStatus));
    const isVoid = /void|refund|cancel/.test(rowStatus);
    const externalCompletionConfirmed = website && record.externalCompletionConfirmed === true;
    const carrierConfirmedChargeCents = isComplete && !website ? recordedCarrierChargeCents : null;
    const carrierStaffReportedChargeCents = isComplete && website ? staffReportedCarrierCostCents ?? recordedCarrierChargeCents : null;
    let financialStatus = 'review_required', confirmedDifferenceCents = null, staffReportedDifferenceCents = null;
    if (unresolvedStorage) financialStatus = 'review_required';
    else if (isVoid) financialStatus = 'void_or_refund_review';
    else if (PENDING.has(rowStatus)) financialStatus = 'pending';
    else if (isComplete && !paymentAttested) financialStatus = 'payment_unattested';
    else if (isComplete && website && externalCompletionConfirmed && customerChargeCents !== null && carrierStaffReportedChargeCents !== null) {
      financialStatus = 'staff_reported';
      staffReportedDifferenceCents = add(customerChargeCents, -carrierStaffReportedChargeCents);
    } else if (isComplete && !website && customerChargeCents !== null && carrierConfirmedChargeCents !== null) {
      financialStatus = 'confirmed_difference';
      confirmedDifferenceCents = add(customerChargeCents, -carrierConfirmedChargeCents);
    } else if (isComplete && (!website || externalCompletionConfirmed) && carrierEstimateCents !== null) financialStatus = 'estimate_only';
    rows.push({id, createdAt, storeDay, carrier: rowCarrier, status: rowStatus, source: website ? 'website' : 'api', ticketReference,saleId:registerPaymentRecorded?saleId:'',receiptNumber:registerPaymentRecorded?receiptNumber:'',paymentSource,registerPaymentRecorded,
      trackingNumber: text(record.trackingNumber, 200), packageCount: shipmentPackageCount(record), trackingNumbers: shipmentTrackingNumbers(record), recoveryTrackingNumbers: shipmentRecoveryTrackingNumbers(record), serviceName: text(record.serviceName, 200), printStatus: text(record.printStatus, 80), storageStatus,
      customerChargeCents,shippingCustomerChargeCents,packingChargeCents,packingCostCents, carrierEstimateCents, carrierConfirmedChargeCents, confirmedDifferenceCents, carrierStaffReportedChargeCents, staffReportedDifferenceCents, paymentAttested, externalCompletionConfirmed, financialStatus});
  }
  rows.sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  return {version: 1, createdAt: Date.now(), currency: 'USD', from: selected.from, to: selected.to, timeZone: selected.timeZone,
    filters: {carrier: selected.carrier, status: selected.status, ticketQuery: selected.ticketQuery}, rows, totals: totalsFor(rows), notice: NOTICE};
}

function checkedReport(input) {
  if (!input || typeof input !== 'object' || input.version !== 1 || input.currency !== 'USD' || !Array.isArray(input.rows)) throw invalid('The report format is invalid.');
  const selected = filters({...input, ...input.filters}), seen = new Set();
  const legacyBoxes = input.totals?.boxCount === undefined && input.rows.every(row => row.packageCount === undefined && row.trackingNumbers === undefined);
  const legacyPacking=PACKING_TOTAL_KEYS.every(key=>input.totals?.[key]===undefined)&&input.rows.every(row=>row.packingChargeCents===undefined&&row.shippingCustomerChargeCents===undefined&&row.packingCostCents===undefined);
  const rows = input.rows.map(source => {
    if (!source || typeof source !== 'object' || !FINANCIAL_STATUSES.has(source.financialStatus) || typeof source.paymentAttested !== 'boolean') throw invalid('A saved report row is invalid.');
    const row = {};
    for (const key of ROW_TEXT_KEYS) row[key] = text(source[key], 200);
    row.packageCount = source.packageCount ?? 1;
    if (!Number.isInteger(row.packageCount) || row.packageCount < 1 || row.packageCount > 20) throw invalid('A report row needs a box count from one to twenty.');
    if (source.trackingNumbers !== undefined && (!Array.isArray(source.trackingNumbers) || source.trackingNumbers.length > row.packageCount)) throw invalid('A report row has invalid box tracking numbers.');
    row.trackingNumbers = source.trackingNumbers === undefined ? (row.trackingNumber ? [row.trackingNumber] : []) : source.trackingNumbers.map(value => text(value, 100));
    if (row.trackingNumbers.some(value => !value) || new Set(row.trackingNumbers).size !== row.trackingNumbers.length) throw invalid('A report row has invalid box tracking numbers.');
    if (source.recoveryTrackingNumbers !== undefined && (!Array.isArray(source.recoveryTrackingNumbers) || source.recoveryTrackingNumbers.length > 41)) throw invalid('A report row has invalid recovery tracking numbers.');
    row.recoveryTrackingNumbers = (source.recoveryTrackingNumbers || []).map(value => text(value, 100));
    if (row.recoveryTrackingNumbers.some(value => !value) || new Set(row.recoveryTrackingNumbers).size !== row.recoveryTrackingNumbers.length) throw invalid('A report row has invalid recovery tracking numbers.');
    if (!row.id || seen.has(row.id) || !CARRIERS.has(row.carrier) || !['api', 'website'].includes(row.source)) throw invalid('A saved report row is invalid.');
    seen.add(row.id);
    row.createdAt = timestamp(source.createdAt); row.storeDay = dayAt(selected.formatter, row.createdAt);
    for (const key of ROW_MONEY_KEYS) row[key] = cents(source[key], key, {signed: key.endsWith('DifferenceCents')});
    row.packingChargeCents=cents(source.packingChargeCents,'packing charge')??0;
    row.shippingCustomerChargeCents=source.shippingCustomerChargeCents===undefined?row.customerChargeCents:cents(source.shippingCustomerChargeCents,'shipping customer charge');
    row.packingCostCents=source.packingCostCents===undefined?0:cents(source.packingCostCents,'packing store cost');
    if(row.shippingCustomerChargeCents!==null&&row.customerChargeCents!==null&&add(row.shippingCustomerChargeCents,row.packingChargeCents)!==row.customerChargeCents)throw invalid('Saved shipping and packing charges must match the customer total.');
    row.registerPaymentRecorded=source.registerPaymentRecorded===true;row.paymentSource=row.paymentSource||'legacy_staff_statement';if(row.registerPaymentRecorded&&(!source.paymentAttested||row.paymentSource!=='shipsimple_register'||!UUID.test(row.saleId)||!row.receiptNumber))throw invalid('A register payment needs its saved sale ID and receipt number.');
    row.paymentAttested = source.paymentAttested; row.externalCompletionConfirmed = source.externalCompletionConfirmed === true; row.financialStatus = source.financialStatus;
    if (row.storageStatus && (row.financialStatus !== 'review_required' || row.confirmedDifferenceCents !== null || row.staffReportedDifferenceCents !== null || row.carrierConfirmedChargeCents !== null || row.carrierStaffReportedChargeCents !== null)) throw invalid('An incomplete protected shipment must remain in review without confirmed charges.');
    if (row.financialStatus === 'confirmed_difference') {
      if (row.source !== 'api' || !COMPLETE.has(row.status) || !row.paymentAttested || row.customerChargeCents === null || row.carrierConfirmedChargeCents === null || row.confirmedDifferenceCents !== add(row.customerChargeCents, -row.carrierConfirmedChargeCents)) throw invalid('The report contains an unconfirmed charge in confirmed totals.');
    } else if (row.confirmedDifferenceCents !== null) throw invalid('An unconfirmed report row cannot have a confirmed difference.');
    if ((row.source !== 'api' || !COMPLETE.has(row.status)) && row.carrierConfirmedChargeCents !== null) throw invalid('A pending, website or voided report row cannot have a confirmed charge.');
    if (row.financialStatus === 'staff_reported') {
      if (row.source !== 'website' || !['external_completed', 'manual_recorded'].includes(row.status) || !row.paymentAttested || !row.externalCompletionConfirmed || row.customerChargeCents === null || row.carrierStaffReportedChargeCents === null || row.staffReportedDifferenceCents !== add(row.customerChargeCents, -row.carrierStaffReportedChargeCents)) throw invalid('A staff reported difference needs explicit completion and payment attestations.');
    } else if (row.staffReportedDifferenceCents !== null) throw invalid('An unconfirmed website record cannot have a staff reported difference.');
    return row;
  });
  const totals = totalsFor(rows);
  if (!input.totals || TOTAL_KEYS.some(key => !(legacyBoxes && key === 'boxCount')&&!(legacyPacking&&PACKING_TOTAL_KEYS.includes(key)) && input.totals[key] !== totals[key])) throw invalid('The report totals do not match its rows.');
  return {version: 1, createdAt: timestamp(input.createdAt), currency: 'USD', from: selected.from, to: selected.to, timeZone: selected.timeZone,
    filters: {carrier: selected.carrier, status: selected.status, ticketQuery: selected.ticketQuery}, rows, totals, notice: NOTICE};
}
export const validateReportSnapshot=checkedReport;
function money(value) {
  if (value == null) return '';
  const amount = BigInt(value), positive = amount < 0n ? -amount : amount;
  return `${amount < 0n ? '-' : ''}${positive / 100n}.${String(positive % 100n).padStart(2, '0')}`;
}
function csvCell(value) {
  let result = value == null ? '' : String(value);
  // Quoting alone does not stop spreadsheet formulas. Prefix even when a
  // formula follows whitespace, a BOM, tab or newline supplied in a ticket.
  if (/^[\s\uFEFF]*[=+\-@]/u.test(result)) result = `'${result}`;
  return `"${result.replaceAll('"', '""')}"`;
}
export function reportToCsv(input) {
  const report = checkedReport(input), lines = [];
  const line = values => lines.push(values.map(csvCell).join(','));
  line(['Shipment ID', 'Created at (UTC)', `Store day (${report.timeZone})`, 'Carrier', 'Service', 'Status', 'Source', 'Receipt or external reference', 'Box count', 'Master tracking number', 'Box tracking numbers', 'Recovery tracking candidates (check carrier)', 'Print status', 'Shipping and packing subtotal USD (before tax)', 'Shipping retail USD', 'Packing retail USD', 'Packing store cost USD (blank if unknown)', 'Carrier estimate USD', 'Confirmed carrier charge USD', 'Confirmed difference USD (not profit)', 'Staff reported website charge USD', 'Staff reported difference USD (not profit)', 'Payment recorded', 'Financial status', 'Payment source', 'Register sale ID', 'Register receipt number']);
  for (const row of report.rows) line([row.id, new Date(row.createdAt).toISOString(), row.storeDay, row.carrier, row.serviceName, row.status, row.source, row.ticketReference, row.packageCount, row.trackingNumber, row.trackingNumbers.join('; '), row.recoveryTrackingNumbers.join('; '), row.printStatus, money(row.customerChargeCents),money(row.shippingCustomerChargeCents),money(row.packingChargeCents),money(row.packingCostCents), money(row.carrierEstimateCents), money(row.carrierConfirmedChargeCents), money(row.confirmedDifferenceCents), money(row.carrierStaffReportedChargeCents), money(row.staffReportedDifferenceCents), row.registerPaymentRecorded?'Yes - ShipSimple register cash/check receipt':row.paymentAttested ? 'Yes - legacy staff attestation only' : 'No', row.financialStatus,row.paymentSource,row.saleId,row.receiptNumber]);
  line([]); line(['Report summary', 'Value']);
  for (const key of TOTAL_KEYS) line([key, key.endsWith('Cents') ? money(report.totals[key]) : report.totals[key]]);
  line(['Currency', report.currency]); line(['Start store date (inclusive)', report.from]); line(['End store date (inclusive)', report.to]); line(['Store time zone', report.timeZone]); line(['Reconciliation notice', NOTICE]);
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

function validId(id) {
  if (typeof id !== 'string' || !UUID.test(id)) throw new ReportError('INVALID_REPORT_ID', 'The saved report ID is invalid.');
  return id.toLowerCase();
}
function checkedLimit(limit) {if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new ReportError('INVALID_LIST_LIMIT', 'Use a saved report limit from 1 to 100.'); return limit;}
function metadata(report) {return {id: report.id, savedAt: report.savedAt, createdAt: report.createdAt, from: report.from, to: report.to, timeZone: report.timeZone, rowCount: report.rows.length, filters: copy(report.filters), totals: copy(report.totals)};}
function snapshot(input, now, id = randomUUID()) {
  const report = {...checkedReport(input), id: validId(id), savedAt: timestamp(now())};
  if (Buffer.byteLength(JSON.stringify(report), 'utf8') > MAX_REPORT_BYTES) throw new ReportError('REPORT_TOO_LARGE', 'The report exceeds the protected snapshot size limit. Use a shorter date range.', 413);
  return report;
}
async function atomicWrite(directory, filename, content,{authorizeNow}={}) {
  const temporary = path.join(directory, `.report-${randomUUID()}.tmp`); let file;
  try {
    reportAuthorization(authorizeNow);file = await open(temporary, 'wx', 0o600);reportAuthorization(authorizeNow);await file.writeFile(content, 'utf8');reportAuthorization(authorizeNow);await file.sync();reportAuthorization(authorizeNow);await file.close();file = null;reportAuthorization(authorizeNow);
    await rename(temporary, filename,{authorizeNow:()=>reportAuthorization(authorizeNow)});
  } finally {await file?.close().catch(() => {}); await unlink(temporary).catch(() => {});}
}

export async function createReportStore({directory, cipher, restrictPermissions = true, now = () => Date.now(),authorizeNow} = {}) {
  reportAuthorization(authorizeNow);
  if (!directory) {
    if (!process.env.LOCALAPPDATA) throw new Error('Windows local application data is unavailable.');
    directory = path.join(process.env.LOCALAPPDATA, 'ShipSimple', 'reports');
  }
  directory = path.resolve(directory); cipher ??= createWindowsCipher({maxBytes: MAX_REPORT_BYTES});
  if (!cipher.id || typeof cipher.encrypt !== 'function' || typeof cipher.decrypt !== 'function') throw new Error('An explicit secure report cipher is required.');
  await mkdir(directory, {recursive: true, mode: 0o700});reportAuthorization(authorizeNow);if (restrictPermissions){await restrictWindowsDirectory(directory);reportAuthorization(authorizeNow);}
  const files = new Map(); let queue = Promise.resolve();
  const filenameFor = id => path.join(directory, `${validId(id)}.protected.json`);
  async function load(id,{authorizeNow}={}) {
    try {
      reportAuthorization(authorizeNow);const raw = await readFile(filenameFor(id), 'utf8');reportAuthorization(authorizeNow);if (Buffer.byteLength(raw, 'utf8') > 16 * 1024 * 1024) throw storageFailure();
      const envelope = JSON.parse(raw);
      if (envelope.format !== 'shipsimple-report-store-v1' || envelope.cipher !== cipher.id || typeof envelope.ciphertext !== 'string') throw storageFailure();
      const plain = await cipher.decrypt(envelope.ciphertext);reportAuthorization(authorizeNow);if (typeof plain !== 'string' || Buffer.byteLength(plain, 'utf8') > MAX_REPORT_BYTES) throw storageFailure();
      const value = JSON.parse(plain);
      if (value.id !== id) throw storageFailure();
      const report={...checkedReport(value), id, savedAt: timestamp(value.savedAt)};reportAuthorization(authorizeNow);return report;
    } catch(error) {if(reportGuardError(error))throw error;throw storageFailure();}
  }
  try {
    const names=await readdir(directory);reportAuthorization(authorizeNow);for (const filename of names) {
      if (!filename.endsWith('.protected.json')) continue;
      const id = validId(filename.slice(0, -'.protected.json'.length));
      const report = await load(id,{authorizeNow});reportAuthorization(authorizeNow);files.set(id, metadata(report));
    }
  } catch(error) {if(reportGuardError(error))throw error;throw storageFailure();}
  return {
    directory,
    save(input,{authorizeNow}={}) {
      const operation = queue.then(async () => {
        reportAuthorization(authorizeNow);const report = snapshot(input, now);reportAuthorization(authorizeNow);
        try {
          const ciphertext = await cipher.encrypt(JSON.stringify(report));
          reportAuthorization(authorizeNow);
          if (typeof ciphertext !== 'string') throw storageFailure();
          await atomicWrite(directory, filenameFor(report.id), JSON.stringify({format: 'shipsimple-report-store-v1', cipher: cipher.id, ciphertext}),{authorizeNow});
          // The original rename committed. Retain that exact accepted report;
          // the API separately fences its private response to the old scope.
          files.set(report.id, metadata(report)); return copy(report);
        } catch(error) {if(reportGuardError(error))throw error;throw storageFailure();}
      });
      queue = operation.catch(() => {}); return operation;
    },
    async get(id,{authorizeNow}={}) {reportAuthorization(authorizeNow);id=validId(id);await queue;reportAuthorization(authorizeNow);const value=files.has(id)?await load(id,{authorizeNow}):null;reportAuthorization(authorizeNow);return value;},
    async list({limit=50,authorizeNow}={}) {reportAuthorization(authorizeNow);checkedLimit(limit);await queue;reportAuthorization(authorizeNow);const value=copy([...files.values()].sort((a,b)=>b.savedAt-a.savedAt||a.id.localeCompare(b.id)).slice(0,limit));reportAuthorization(authorizeNow);return value;},
  };
}

// Explicitly selected tests or preview only. There is no plaintext disk fallback.
export function createMemoryReportStore(initialReports = [], {now = () => Date.now()} = {}) {
  const records = new Map(); let queue = Promise.resolve();
  for (const input of initialReports) {
    const report = snapshot(input, () => input.savedAt ?? now(), input.id || randomUUID());
    if (records.has(report.id)) throw invalid('Saved reports must have unique IDs.');
    records.set(report.id, report);
  }
  return {
    save(input,{authorizeNow}={}) {const operation = queue.then(() => {reportAuthorization(authorizeNow);const report = snapshot(input, now);reportAuthorization(authorizeNow);records.set(report.id, report);return copy(report);});queue = operation.catch(() => {});return operation;},
    async get(id,{authorizeNow}={}) {reportAuthorization(authorizeNow);id=validId(id);await queue;reportAuthorization(authorizeNow);return copy(records.get(id)||null);},
    async list({limit=50,authorizeNow}={}) {reportAuthorization(authorizeNow);checkedLimit(limit);await queue;reportAuthorization(authorizeNow);return [...records.values()].sort((a,b)=>b.savedAt-a.savedAt||a.id.localeCompare(b.id)).slice(0,limit).map(metadata);},
  };
}
