import {buildPackageBoard, PackageBoardError} from './package-board.mjs';
import {trackingSummary} from './tracking-observations.mjs';

const CARRIERS = ['fedex', 'ups', 'usps', 'dhl'];
const STAGE_GROUPS = ['active', 'action_needed', 'ready_pickup', 'customer_pickup', 'exceptions', 'completed', 'all'];
const KINDS = ['outbound', 'return', 'dropoff', 'hold', 'forwarding', 'unpaid_cart'];
const EXCEPTION_STATUSES = new Set(['exception', 'delivery_attempt', 'returned_to_sender', 'cancelled', 'address_issue', 'delayed', 'alert', 'error', 'failure']);
const CARRIER_DISPLAY = { fedex: 'FedEx', ups: 'UPS', usps: 'USPS', dhl: 'DHL Express' };
const DAY = 86400000;

const text = (v, max = 160) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const stamp = v => {
  const n = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(n) ? n : 0;
};
const csvCell = v => {
  const s = String(v ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return /[",]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
};

function formatDestination(job) {
  if (!job) return '';
  const addr = job.shipment?.recipient || job.shipment?.destination || job.destination || job.recipientAddress || {};
  const city = text(addr.city || job.destinationCity, 60);
  const state = text(addr.state || addr.region || job.destinationState, 20);
  const postal = text(addr.postalCode || addr.zip || job.destinationPostalCode || job.destinationZip, 20);
  const line = [city, state].filter(Boolean).join(', ');
  return [line, postal].filter(Boolean).join(' ').trim();
}

function formatWeight(job) {
  const pkgs = job?.shipment?.packages || job?.packages || [];
  let totalOz = 0;
  for (const p of pkgs) {
    if (!p) continue;
    if (Number.isFinite(Number(p.weightOz))) totalOz += Number(p.weightOz);
    else if (p.weight && typeof p.weight === 'object') {
      totalOz += (Number(p.weight.lb || p.weight.pounds || 0) * 16) + Number(p.weight.oz || p.weight.ounces || 0);
    } else if (Number.isFinite(Number(p.weight))) {
      totalOz += Number(p.weight) * 16;
    }
  }
  if (totalOz <= 0) return '';
  const lb = Math.floor(totalOz / 16);
  const oz = Math.round((totalOz % 16) * 10) / 10;
  if (lb > 0 && oz > 0) return `${lb} lb ${oz} oz`;
  if (lb > 0) return `${lb} lb`;
  return `${oz} oz`;
}

function extractPriceCents(job) {
  if (!job) return null;
  for (const candidate of [job.customerPriceCents, job.totalCents, job.quotedTotalCents, job.chargeCents, job.amountCents]) {
    if (Number.isSafeInteger(candidate) && candidate >= 0) return candidate;
  }
  return null;
}

function summarizeJobTracking(job) {
  const empty = {
    trackingStatus: '',
    trackingStatusLabel: '',
    trackingDetail: '',
    trackingException: false,
    trackingObservedAt: null
  };
  if (!job) return empty;
  let t = job.tracking || null;
  if (!t && job.trackingHistory) {
    try {
      const ts = trackingSummary(job);
      if (ts?.available && ts.latest) {
        const primary = ts.latest.boxes?.[0];
        t = {
          status: primary?.status || '',
          statusDetail: primary?.statusDetail || '',
          reason: primary?.reason || '',
          allBoxesDelivered: ts.allBoxesDelivered === true,
          currentIssueCount: ts.currentIssueCount || 0,
          observedAt: ts.latest.observedAt || null,
          boxes: ts.latest.boxes || []
        };
      }
    } catch {
      return empty;
    }
  }
  if (!t) return empty;
  const boxes = Array.isArray(t.boxes) ? t.boxes : [];
  const rawStatus = String(t.status || boxes[0]?.status || '').toLowerCase();
  const hasExceptionBox = boxes.some(b => EXCEPTION_STATUSES.has(String(b?.status || '').toLowerCase()));
  const trackingException = Boolean((t.currentIssueCount || 0) > 0 || EXCEPTION_STATUSES.has(rawStatus) || hasExceptionBox);

  let trackingStatus = rawStatus;
  let trackingStatusLabel = '';
  if (trackingException) {
    trackingStatus = 'exception';
    trackingStatusLabel = 'Exception / Delay';
  } else if (t.allBoxesDelivered || rawStatus === 'delivered') {
    trackingStatus = 'delivered';
    trackingStatusLabel = 'Delivered';
  } else if (rawStatus === 'out_for_delivery') {
    trackingStatus = 'out_for_delivery';
    trackingStatusLabel = 'Out for delivery';
  } else if (rawStatus === 'in_transit' || rawStatus === 'accepted' || rawStatus === 'picked_up') {
    trackingStatus = 'in_transit';
    trackingStatusLabel = 'In transit';
  } else if (rawStatus === 'pre_transit' || rawStatus === 'label_created' || rawStatus === 'manifested') {
    trackingStatus = 'pre_transit';
    trackingStatusLabel = 'Label created';
  } else if (rawStatus) {
    trackingStatusLabel = rawStatus.replace(/_/g, ' ');
    trackingStatusLabel = trackingStatusLabel.charAt(0).toUpperCase() + trackingStatusLabel.slice(1);
  }

  return {
    trackingStatus,
    trackingStatusLabel,
    trackingDetail: text(t.statusDetail || t.reason || boxes[0]?.statusDetail || boxes[0]?.reason || '', 180),
    trackingException,
    trackingObservedAt: stamp(t.observedAt) || null
  };
}

function mapKind(row) {
  if (row.kind === 'return') return { kind: 'return', kindLabel: 'Return' };
  if (row.kind === 'dropoff') return { kind: 'dropoff', kindLabel: 'Drop-off' };
  if (row.kind === 'mailbox_package' || row.kind === 'customer_hold') return { kind: 'hold', kindLabel: 'Customer hold' };
  if (row.kind === 'forwarding') return { kind: 'forwarding', kindLabel: 'Forwarding' };
  return { kind: 'outbound', kindLabel: 'Outbound' };
}

function classifyStage(row) {
  const st = row.stage;
  if (row.duplicateTracking || st === 'attention') {
    return {
      stageGroup: 'action_needed',
      priority: 1,
      nextAction: 'Review issue',
      nextActionKind: row.source === 'operations' ? 'intake' : 'shipment',
      issueNote: row.duplicateTracking
        ? 'Duplicate tracking number detected in store — verify both records before handover.'
        : 'Shipment status requires staff verification before proceeding.'
    };
  }
  if (st === 'needs_packing') {
    return {
      stageGroup: 'action_needed',
      priority: 1,
      nextAction: 'Pack box',
      nextActionKind: 'intake',
      issueNote: 'Box needs packing before labeling and carrier handover.'
    };
  }
  if (st === 'needs_label') {
    return {
      stageGroup: 'action_needed',
      priority: 1,
      nextAction: 'Print / check label',
      nextActionKind: row.shipmentId ? 'shipment' : 'intake',
      issueNote: 'Label has not been confirmed printed and attached to the box.'
    };
  }
  if (st === 'not_checked_in') {
    return {
      stageGroup: 'action_needed',
      priority: 1,
      nextAction: 'Check in boxes',
      nextActionKind: row.canCheckIn ? 'check_in' : 'shipment',
      issueNote: 'Paid label saved — confirm the physical box is in store custody.'
    };
  }
  if (st === 'ready') {
    return {
      stageGroup: 'ready_pickup',
      priority: 2,
      nextAction: 'Carrier pickup',
      nextActionKind: 'pickup',
      issueNote: ''
    };
  }
  if (st === 'customer_hold') {
    return {
      stageGroup: 'customer_pickup',
      priority: 3,
      nextAction: 'Customer pickup',
      nextActionKind: 'mail',
      issueNote: ''
    };
  }
  return {
    stageGroup: 'completed',
    priority: 4,
    nextAction: 'View details',
    nextActionKind: row.source === 'mail-services' ? 'mail' : row.source === 'operations' ? 'intake' : 'shipment',
    issueNote: ''
  };
}

function buildTimeline(row, job, stageGroup) {
  const created = stamp(row.createdAt) > 0;
  const paid = row.stage !== 'unpaid_cart' && (Boolean(job && ['purchased', 'external_completed'].includes(job.status)) || row.kind === 'return' || row.kind === 'dropoff' || row.source === 'mail-services');
  const labeled = ['ready', 'collected', 'customer_hold', 'customer_collected'].includes(row.stage) || Boolean(row.pieces?.some(p => p.trackingNumber));
  const inStore = row.inStore === true || ['collected', 'customer_collected'].includes(row.stage);
  const done = stageGroup === 'completed';
  return [
    { id: 'created', label: 'Created', done: created },
    { id: 'paid', label: row.kind === 'return' || row.kind === 'dropoff' ? 'Prepaid' : 'Paid', done: paid },
    { id: 'labeled', label: 'Labeled', done: labeled },
    { id: 'custody', label: 'In store', done: inStore },
    { id: 'completed', label: row.source === 'mail-services' ? 'Picked up' : 'Handed off', done }
  ];
}

export function buildShipmentHub({
  operations = { intakes: [], pickups: [] },
  mail = { packages: [], mailboxes: [] },
  shipments = [],
  closeout = { forms: [], pickups: [] },
  registerCarts = [],
  now = Date.now(),
  query = '',
  carrier = '',
  stageGroup = 'active',
  kind = '',
  offset = 0,
  limit = 60,
  incompleteShipmentHistory = false
} = {}) {
  if (
    !STAGE_GROUPS.includes(stageGroup) ||
    (carrier && !CARRIERS.includes(carrier)) ||
    (kind && !KINDS.includes(kind)) ||
    typeof query !== 'string' ||
    query.length > 150 ||
    /[\u0000-\u001f<>]/u.test(query) ||
    !Number.isInteger(offset) ||
    offset < 0 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw new PackageBoardError('SHIPMENT_HUB_FILTER_INVALID', 'Choose a valid shipment hub filter or search.', 400);
  }

  // Pull complete deduplicated package/shipment universe from buildPackageBoard
  const board = buildPackageBoard({
    operations,
    mail,
    shipments,
    closeout,
    now,
    view: 'all',
    offset: 0,
    limit: 100,
    incompleteShipmentHistory
  });
  // If > 100 records exist in the store, page through them up to 500 so summaries stay accurate
  const allBoardRows = [...board.records];
  let cursor = board.records.length;
  while (cursor < board.total && allBoardRows.length < 500) {
    const nextPage = buildPackageBoard({
      operations,
      mail,
      shipments,
      closeout,
      now,
      view: 'all',
      offset: cursor,
      limit: 100,
      incompleteShipmentHistory
    });
    if (!nextPage.records.length) break;
    allBoardRows.push(...nextPage.records);
    cursor += nextPage.records.length;
  }

  const jobsById = new Map(shipments.map(j => [j.id, j]));
  const items = [];

  for (const row of allBoardRows) {
    const job = row.shipmentId ? jobsById.get(row.shipmentId) : null;
    const { kind: mappedKind, kindLabel } = mapKind(row);
    const meta = classifyStage(row);
    const service = text(job?.serviceName || job?.service || job?.selectedService || '', 80);
    const recipientName = text(
      job?.recipientName || job?.recipientContact?.name || job?.shipment?.recipient?.name || '',
      100
    );
    const destination = formatDestination(job);
    const weightLabel = formatWeight(job);
    const priceCents = extractPriceCents(job);
    const liveTracking = summarizeJobTracking(job);

    items.push({
      key: row.key,
      source: row.source,
      sourceId: row.sourceId,
      shipmentId: row.shipmentId || null,
      cartId: null,
      kind: mappedKind,
      kindLabel,
      stage: row.stage,
      stageGroup: meta.stageGroup,
      stageLabel: row.stageLabel,
      priority: liveTracking.trackingException ? 0 : meta.priority,
      nextAction: meta.nextAction,
      nextActionKind: meta.nextActionKind,
      customerName: row.customerName || 'Walk-in customer',
      recipientName,
      destination,
      carrier: row.carrier || '',
      service,
      packageCount: row.packageCount || 1,
      weightLabel,
      priceCents,
      pieces: row.pieces || [],
      shelf: row.shelf || '',
      reference: row.reference || '',
      ageDays: row.ageDays ?? null,
      inStore: row.inStore === true,
      pickable: row.pickable === true,
      canCheckIn: row.canCheckIn === true,
      custodyFingerprint: row.custodyFingerprint || null,
      duplicateTracking: row.duplicateTracking === true,
      issueNote: liveTracking.trackingException
        ? (liveTracking.trackingDetail || 'Carrier reported a tracking exception or delay — inspect tracking details.')
        : meta.issueNote,
      trackingStatus: liveTracking.trackingStatus,
      trackingStatusLabel: liveTracking.trackingStatusLabel,
      trackingDetail: liveTracking.trackingDetail,
      trackingException: liveTracking.trackingException,
      trackingObservedAt: liveTracking.trackingObservedAt,
      createdAt: stamp(row.createdAt),
      updatedAt: stamp(row.updatedAt),
      handedOverAt: row.handedOverAt ? stamp(row.handedOverAt) : null,
      handledBy: row.handledBy || '',
      paperworkCount: (row.paperwork || []).length,
      timeline: buildTimeline(row, job, meta.stageGroup)
    });
  }

  // Also surface unpaid open register carts containing shipping lines ("Take payment")
  for (const cart of registerCarts || []) {
    if (!cart || cart.status !== 'open') continue;
    const shippingLines = (cart.lines || []).filter(line => line.kind === 'shipping');
    if (!shippingLines.length) continue;
    const first = shippingLines[0];
    const cartCarrier = CARRIERS.find(c => String(first.carrier || first.name || '').toLowerCase().includes(c)) || '';
    const updated = stamp(cart.updatedAt || cart.createdAt || now);
    items.push({
      key: 'cart:' + cart.id,
      source: 'register',
      sourceId: cart.id,
      shipmentId: first.shipmentId || null,
      cartId: cart.id,
      kind: 'unpaid_cart',
      kindLabel: 'Unpaid cart',
      stage: 'unpaid_cart',
      stageGroup: 'action_needed',
      stageLabel: 'Waiting for payment',
      priority: 1,
      nextAction: 'Take payment',
      nextActionKind: 'register',
      customerName: text(cart.customerName || first.recipientName || first.name, 100) || 'Open register sale',
      recipientName: text(first.recipientName || '', 100),
      destination: '',
      carrier: cartCarrier,
      service: text(first.name, 80),
      packageCount: shippingLines.reduce((n, l) => n + Math.max(1, Number(l.quantity) || 1), 0),
      weightLabel: '',
      priceCents: Number.isSafeInteger(cart.totalCents) ? cart.totalCents : null,
      pieces: [],
      shelf: '',
      reference: text(cart.stationName || 'Register', 60),
      ageDays: 0,
      inStore: false,
      pickable: false,
      canCheckIn: false,
      custodyFingerprint: null,
      duplicateTracking: false,
      issueNote: 'Shipment is in an open register cart — complete checkout before buying or printing labels.',
      trackingStatus: '',
      trackingStatusLabel: '',
      trackingDetail: '',
      trackingException: false,
      trackingObservedAt: null,
      createdAt: stamp(cart.createdAt || updated),
      updatedAt: updated,
      handedOverAt: null,
      handledBy: text(cart.staffName || '', 80),
      paperworkCount: 0,
      timeline: [
        { id: 'created', label: 'Created', done: true },
        { id: 'paid', label: 'Paid', done: false },
        { id: 'labeled', label: 'Labeled', done: false },
        { id: 'custody', label: 'In store', done: false },
        { id: 'completed', label: 'Handed off', done: false }
      ]
    });
  }

  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const todayCutoff = startOfToday.getTime();

  const byCarrier = { fedex: 0, ups: 0, usps: 0, dhl: 0 };
  const summary = {
    totalRecords: items.length,
    totalActive: 0,
    totalInStoreBoxes: 0,
    actionNeeded: { total: 0, needsPacking: 0, needsLabel: 0, unconfirmedLabels: 0, unpaidCarts: 0, attention: 0 },
    readyForCarrier: { total: 0, boxes: 0, byCarrier },
    customerPickup: { total: 0, boxes: 0, agedOver7Days: 0 },
    completed: { total: 0, todayCount: 0 },
    tracking: { tracked: 0, inTransit: 0, delivered: 0, exceptions: 0 }
  };

  for (const item of items) {
    if (item.inStore) summary.totalInStoreBoxes += item.packageCount;
    if (item.stageGroup !== 'completed') summary.totalActive++;
    if (item.trackingStatus) {
      summary.tracking.tracked++;
      if (item.trackingException) summary.tracking.exceptions++;
      else if (item.trackingStatus === 'delivered') summary.tracking.delivered++;
      else if (item.trackingStatus === 'in_transit' || item.trackingStatus === 'out_for_delivery') summary.tracking.inTransit++;
    }
    if (item.stageGroup === 'action_needed') {
      summary.actionNeeded.total++;
      if (item.stage === 'needs_packing') summary.actionNeeded.needsPacking++;
      else if (item.stage === 'needs_label') summary.actionNeeded.needsLabel++;
      else if (item.stage === 'not_checked_in') summary.actionNeeded.unconfirmedLabels++;
      else if (item.stage === 'unpaid_cart') summary.actionNeeded.unpaidCarts++;
      else summary.actionNeeded.attention++;
    } else if (item.stageGroup === 'ready_pickup') {
      summary.readyForCarrier.total++;
      summary.readyForCarrier.boxes += item.packageCount;
      if (CARRIERS.includes(item.carrier)) byCarrier[item.carrier] += item.packageCount;
    } else if (item.stageGroup === 'customer_pickup') {
      summary.customerPickup.total++;
      summary.customerPickup.boxes += item.packageCount;
      if ((item.ageDays ?? 0) >= 7) summary.customerPickup.agedOver7Days++;
    } else {
      summary.completed.total++;
      if ((item.handedOverAt || item.updatedAt) >= todayCutoff) summary.completed.todayCount++;
    }
  }

  const q = query.trim().toLocaleLowerCase('en-US');
  const filtered = items
    .filter(item => {
      if (stageGroup === 'exceptions') {
        if (!item.trackingException) return false;
      } else if (stageGroup === 'active' && item.stageGroup === 'completed') return false;
      else if (stageGroup !== 'active' && stageGroup !== 'all' && item.stageGroup !== stageGroup) return false;
      if (carrier && item.carrier !== carrier) return false;
      if (kind && item.kind !== kind) return false;
      if (!q) return true;
      const haystack = [
        item.customerName,
        item.recipientName,
        item.destination,
        item.carrier,
        item.service,
        item.reference,
        item.shelf,
        item.stageLabel,
        item.kindLabel,
        ...item.pieces.map(p => p.trackingNumber || '')
      ]
        .join(' ')
        .toLocaleLowerCase('en-US');
      return haystack.includes(q);
    })
    .sort((a, b) => a.priority - b.priority || b.updatedAt - a.updatedAt || a.key.localeCompare(b.key));

  return {
    version: 1,
    checkedAt: now,
    stageGroup,
    carrier,
    kind,
    summary,
    records: filtered.slice(offset, offset + limit),
    total: filtered.length,
    offset,
    limit,
    hasMore: offset + limit < filtered.length,
    incompleteShipmentHistory
  };
}

export function shipmentHubCsv(records = []) {
  const header = [
    'Status',
    'Stage',
    'Type',
    'Customer',
    'Recipient',
    'Destination',
    'Carrier',
    'Service',
    'Boxes',
    'Weight',
    'Price USD',
    'Tracking Numbers',
    'Shelf',
    'Reference',
    'Next Action',
    'Updated At'
  ];
  const lines = [header.map(csvCell).join(',')];
  for (const r of records) {
    lines.push(
      [
        r.stageLabel,
        r.stageGroup,
        r.kindLabel,
        r.customerName,
        r.recipientName,
        r.destination,
        (r.carrier || '').toUpperCase(),
        r.service,
        r.packageCount,
        r.weightLabel,
        Number.isSafeInteger(r.priceCents) ? (r.priceCents / 100).toFixed(2) : '',
        (r.pieces || []).map(p => p.trackingNumber).filter(Boolean).join(' | '),
        r.shelf,
        r.reference,
        r.nextAction,
        r.updatedAt ? new Date(r.updatedAt).toISOString() : ''
      ]
        .map(csvCell)
        .join(',')
    );
  }
  return lines.join('\r\n') + '\r\n';
}

export function buildCarrierManifest({
  records = [],
  carrier = '',
  businessName = 'ShipSimple Counter',
  staffName = '',
  generatedAt = Date.now()
} = {}) {
  const ready = (records || []).filter(r => {
    if (!r) return false;
    if (r.stageGroup && r.stageGroup !== 'ready_pickup') return false;
    if (carrier && r.carrier !== carrier) return false;
    return true;
  });

  const groupsMap = new Map();
  for (const row of ready) {
    const key = CARRIERS.includes(row.carrier) ? row.carrier : 'other';
    if (!groupsMap.has(key)) {
      groupsMap.set(key, {
        carrier: key,
        carrierName: CARRIER_DISPLAY[key] || (key === 'other' ? 'Other Carrier' : key.toUpperCase()),
        shipmentCount: 0,
        boxCount: 0,
        entries: []
      });
    }
    const group = groupsMap.get(key);
    const trackingNumbers = (row.pieces || []).map(p => p.trackingNumber).filter(Boolean);
    const boxCount = Math.max(1, Number(row.packageCount) || trackingNumbers.length || 1);
    group.shipmentCount += 1;
    group.boxCount += boxCount;
    group.entries.push({
      key: row.key,
      customerName: row.customerName || 'Walk-in customer',
      recipientName: row.recipientName || '',
      destination: row.destination || '',
      service: row.service || row.kindLabel || 'Standard',
      kindLabel: row.kindLabel || 'Outbound',
      boxCount,
      weightLabel: row.weightLabel || '',
      trackingNumbers,
      reference: row.reference || ''
    });
  }

  const order = ['ups', 'fedex', 'usps', 'dhl', 'other'];
  const groups = order.filter(k => groupsMap.has(k)).map(k => groupsMap.get(k));
  const totalShipments = groups.reduce((s, g) => s + g.shipmentCount, 0);
  const totalBoxes = groups.reduce((s, g) => s + g.boxCount, 0);

  return {
    format: 'shipsimple-carrier-manifest-v1',
    businessName: text(businessName, 120) || 'ShipSimple Counter',
    staffName: text(staffName, 80),
    carrierFilter: carrier || 'all',
    generatedAt,
    manifestNumber: `EOD-${new Date(generatedAt).toISOString().slice(0, 10).replace(/-/g, '')}-${String(totalBoxes).padStart(2, '0')}`,
    totalShipments,
    totalBoxes,
    groups
  };
}
