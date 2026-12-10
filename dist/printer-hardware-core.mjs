// Universal Printer Hardware Detection & Capability Classification
// Shared by Node backend (lib/) and browser UI (dist/) with zero dependencies.

export const LABEL_PROTOCOLS = Object.freeze([
  'auto',
  'zpl',
  'windows-gdi',
  'star-raster',
  'escpos-raster',
  'tspl',
]);

export const RECEIPT_PROTOCOLS = Object.freeze([
  'auto',
  'escpos',
  'star-line',
  'star-graphic',
  'windows-gdi',
]);

export const RECEIPT_PAPER_WIDTHS = Object.freeze([
  'auto',
  '80mm',
  '58mm',
]);

export const DRAWER_PROTOCOLS = Object.freeze([
  'auto',
  'escpos',
  'star',
]);

const VIRTUAL_RE = /\b(?:microsoft\s+print\s+to\s+pdf|microsoft\s+xps|onenote|send\s+to\s+onenote|fax\b|adobe\s+pdf|foxit(?:\s+reader)?\s+pdf|cutepdf|bullzip|pdfcreator|primopdf|dopdf|novapdf|snagit|webex\s+document|pdf\s+writer|pdf\s+printer|xps\s+document)\b/i;
const VIRTUAL_PORT_RE = /^(?:PORTPROMPT:|NUL:|SHRFAX:|FILE:|PDF|XPS)/i;
const GENERIC_TEXT_RE = /\bgeneric\s*\/\s*text\s+only\b|\btext\s+only\b/i;

const ZEBRA_RE = /zebra|zdesigner|\bztc\b|\bzpl\b/i;
const ZEBRA_BRAND_RE = /zebra|zdesigner|\bztc\b/i;
const ZPL_DRIVER_RE = /\bZPL(?:2|II)?\b|ESC\/Label\s*ZPL/i;
const EPL_DRIVER_RE = /\bEPL(?:2)?\b/i;

const SEIKO_MP_MODEL_RE = /\bMP[- ]?B(20|21L|30L?)\b/i;

const STAR_RE = /\bstar\b|futureprnt|starprnt|\btsp\s*(?:100|143|650|654|700|743|800|847)|mc-?print|mc-?label|\bmpop\b|\bsp700\b|\bbsc10\b|\bsm-[lst]\d{3}/i;
const STAR_GRAPHIC_ONLY_RE = /\btsp\s*(?:100(?:II|III)?(?:U|LAN|BI|W|ECO|GT)?|143(?:II|III)?(?:U|LAN|BI|W|ECO|GT)?)\b(?!\s*IV)|futureprnt/i;
const STAR_LINE_RE = /\btsp\s*(?:143IV|650|654|700|743|800|847)|mc-?print[23]|mc-?label[23]|\bmpop\b|\bsp700\b|\bsm-[lst]\d{3}|starprnt/i;
const STAR_LABEL_RE = /mc-?label[23]|\btsp\s*(?:700|743|800|847)|\bsm-l300/i;
const STAR_ESCPOS_RE = /\bbsc10\b|\besc\/?pos\b/i;
const STAR_58MM_RE = /mc-?print2|mc-?label2|\bmpop\b|\bsm-l200|\bsm-s230|\b58\s*mm\b/i;

const EPSON_RE = /\bepson\b|\btm-[tmluphc]\d{2,4}|\bcw-c\d{4}|colorworks|labelworks|\blw-(?:px|z)/i;
const EPSON_COLORWORKS_RE = /colorworks|\bcw-c\d{4}|\btm-c\d{4}/i;
const EPSON_HYBRID_LABEL_RE = /\btm-l(?:90|100)\b/i;
const EPSON_LABELWORKS_RE = /labelworks|\blw-(?:px|z)/i;
const EPSON_RECEIPT_RE = /\btm-(?:t88|t20|t70|t90|m30|m10|m50|u220|u295|h6000|p20|p80|l90|l100)|ba-t500|epson\s+tm/i;
const EPSON_58MM_RE = /\btm-(?:m10|p20)|\b58\s*mm\b/i;

const ROLLO_RE = /\brollo\b|\bx1038\b|\bx1040\b/i;
const DYMO_RE = /\bdymo\b|labelwriter/i;
const BROTHER_RE = /\bbrother\b|\bql-\d{3,4}|\btd-4\d{3}|\brj-\d{4}/i;
const BROTHER_LABEL_RE = /\bql-\d{3,4}|\btd-\d{3,4}|\brj-\d{3,4}|\bpt-[a-z0-9]/i;
const BIXOLON_RE = /\bbixolon\b|\bxd[35]-|\bslp-d|\bsrp-\d{3}|\bspp-[lr]/i;
const BIXOLON_LABEL_RE = /\bxd[35]-|\bslp-|\bspp-l/i;
const TSC_RE = /\btsc\b|printronix|\bda2[12]0|\bte200|\btdp-247|\btc200/i;
const HONEYWELL_RE = /\bhoneywell\b|\bintermec\b|\bdatamax\b|\bpc4[23][dt]|\bpm42\b/i;
const SATO_RE = /\bsato\b|\bws4\b|\bct4-lx|\bcl4nx/i;
const CITIZEN_RE = /\bcitizen\b|\bcl-[se]\d{3}|\bct-s\d{3}/i;
const CITIZEN_LABEL_RE = /\bcl-[se]\d{3}/i;
const MUNBYN_RE = /\bmunbyn\b|\bitpp(?:941|130|047)|\brw402/i;
const MUNBYN_RECEIPT_RE = /\bitpp047|\bp068/i;
const THERMAL_LABEL_BRANDS_RE = /\bjadens\b|\bnelko\b|\bpolono\b|\bphomemo\b|\barkscan\b|\bidprt\b|\bhprt\b|\bvevor\b|\bgodex\b|\bargox\b|\bniimbot\b|\blogia\b|\bbeeprt\b|\b4barcode\b|\blabel\s*printer\b|\b4x6\b|\b4×6\b/i;
const POS_RECEIPT_BRANDS_RE = /\bposiflex\b|\bsnbc\b|\brongta\b|\bxprinter\b|\bzywell\b|\bnetum\b|\bsewoo\b|\bcustom\s+(?:vkp|tg|k3)|\bbtp-[rs]\d|\bpos-?(?:58|80)\b|\breceipt\b|\bthermal\s*receipt\b/i;
const GENERIC_58MM_RE = /\b58\s*mm\b|\bpos-?58\b|\b58\b(?=.*(?:thermal|receipt|pos))/i;
const TSPL_DRIVER_RE = /\btspl\b|\btsc\b/i;

function detectZebraModel(combined) {
  const zd421 = /\b(ZD421)(?:[DTC])?(?=\b|[-_])/i.exec(combined);
  if (zd421) return 'ZD421';
  const match = /\b(ZD\s*(?:220|230|410|411|420|500|611|620|621)|GK\s*420[dt]?|GX\s*420[dt]?|GX\s*430t|ZP\s*(?:450|500|505)|T?LP\s*2844(?:-Z)?|ZT\s*(?:111|220|230|231|410|411|420|421|510|610|620)|ZQ\s*(?:320|510|520|521|610|620|630)|ZM400|S4M)\b/i.exec(combined);
  return match ? match[1].replace(/\s+/g, '').toUpperCase() : null;
}

function detectStarModel(combined) {
  const match = /\b(mC-?Label[23]|mC-?Print[23]|mPOP|TSP\s*143IV|TSP\s*143III[A-Z]*|TSP\s*143II[A-Z]*|TSP\s*143[A-Z]*|TSP\s*100III[A-Z]*|TSP\s*100II[A-Z]*|TSP\s*100[A-Z]*|TSP\s*65[04]II?|TSP\s*700II?|TSP\s*743II?|TSP\s*800II?|TSP\s*847II?|SP700|BSC10|SM-[LST]\d{3}i?)\b/i.exec(combined);
  if (!match) return null;
  const raw = match[1].replace(/\s+/g, '');
  if (/^mc-?label/i.test(raw)) return 'mC-Label' + raw.slice(-1);
  if (/^mc-?print/i.test(raw)) return 'mC-Print' + raw.slice(-1);
  if (/^mpop$/i.test(raw)) return 'mPOP';
  return raw.toUpperCase();
}

function detectEpsonModel(combined) {
  const match = /\b(CW-C\d{4}[A-Z]*|TM-C\d{4}[A-Z]*|TM-L(?:90|100)[A-Z0-9-]*|TM-T88[A-Z0-9]*|TM-T20[A-Z0-9]*|TM-T70[A-Z0-9]*|TM-T90[A-Z0-9]*|TM-m(?:10|30|50)[A-Z0-9-]*|TM-U(?:220|295)[A-Z0-9]*|TM-H6000[A-Z0-9]*|TM-P(?:20|80)[A-Z0-9]*|LW-(?:PX|Z)\d+[A-Z]*|BA-T500)\b/i.exec(combined);
  return match ? match[1].toUpperCase() : null;
}

function detectOtherModel(combined) {
  const match = /\b(X1038|X1040|LabelWriter\s*[45]XL|LabelWriter\s*(?:450|550)|QL-\d{3,4}[A-Z]*|TD-\d{4}[A-Z]*|XD[35]-40[dt]?|SLP-DX\d{3}|SRP-\d{3}[A-Z]*|ITPP\d{3}[A-Z]*|RW402[A-Z]*|DA2[12]0|TE200|TDP-247|PC4[23][dt]|PM42|CL-[SE]\d{3}|CT-S\d{3}|WS4|CT4-LX|CL4NX)\b/i.exec(combined);
  return match ? match[1] : null;
}

function parseDpi(raw, combined, driverName) {
  const hasWmiFields = ['horizontalResolution', 'verticalResolution', 'printQuality', 'yResolution']
    .some(k => raw[k] !== undefined && raw[k] !== null);

  // If this is an already-classified backend record (no raw WMI resolution fields) and explicitly sets `dpi`:
  // honor explicit `dpi: null` (unknown/conflicting) or explicit `203`/`300` without re-inferring from driverName.
  if (!hasWmiFields && Object.hasOwn(raw, 'dpi')) {
    if (raw.dpi === null) {
      const reported = Number.isFinite(raw.reportedDpi) ? raw.reportedDpi : null;
      return {dpi: null, reportedDpi: reported, hasDpiConflict: false};
    }
    if ([203, 300].includes(raw.dpi)) {
      const reported = Number.isFinite(raw.reportedDpi) ? raw.reportedDpi : raw.dpi;
      return {dpi: raw.dpi, reportedDpi: reported, hasDpiConflict: false};
    }
  }

  const driverDpi = [...String(driverName || '').matchAll(/\b(203|300)\s*dpi\b/gi)].map(m => Number(m[1]));
  const explicitThermal = [raw.horizontalResolution, raw.verticalResolution, raw.printQuality, raw.yResolution]
    .map(Number)
    .filter(v => [203, 300].includes(v));
  const thermalSet = new Set([...driverDpi, ...explicitThermal]);
  const dpi = thermalSet.size === 1 ? [...thermalSet][0] : null;

  const allReported = [raw.horizontalResolution, raw.verticalResolution, raw.printQuality, raw.yResolution]
    .map(Number)
    .filter(v => Number.isFinite(v) && v >= 150 && v <= 2400);
  const reportedDpi = dpi ?? (allReported.length ? Math.max(...allReported) : null);

  // If thermalSet had conflicting 203 vs 300 entries, keep dpi = null so strict ZPL safety never guesses.
  const hasDpiConflict = thermalSet.size > 1;
  return {dpi, reportedDpi, hasDpiConflict};
}

function defaultEffectiveDpi(vendor, model, dpi, reportedDpi) {
  if (dpi === 203 || dpi === 300) return dpi;
  if (reportedDpi && reportedDpi >= 300) return 300;
  if (vendor === 'dymo' || vendor === 'epson' && /colorworks|^CW-C|^TM-C/i.test(model || '')) return 300;
  if (vendor === 'brother' && !/^TD-4410/i.test(model || '')) return 300;
  return 203;
}

/**
 * Classifies any Windows printer queue into vendor, model, capabilities, and recommended protocols.
 * Preserves legacy fields (`isZebra`, `model`, `dpi`) for backwards compatibility.
 */
export function classifyPrinter(raw = {}) {
  const name = typeof raw.name === 'string' ? raw.name : '';
  const driverName = typeof raw.driverName === 'string' ? raw.driverName : '';
  const portName = typeof raw.portName === 'string' ? raw.portName : '';
  const combined = `${name} ${driverName}`.trim();

  const seikoModel = SEIKO_MP_MODEL_RE.exec(combined);
  const isVirtual = VIRTUAL_RE.test(combined) || VIRTUAL_PORT_RE.test(portName);
  const isGenericText = GENERIC_TEXT_RE.test(driverName) || GENERIC_TEXT_RE.test(name);
  const {dpi, reportedDpi, hasDpiConflict} = parseDpi(raw, combined, driverName);

  const hasZplDriver = ZPL_DRIVER_RE.test(driverName) || (raw.labelProtocol === 'zpl');
  const hasEplDriver = EPL_DRIVER_RE.test(driverName) && !hasZplDriver;
  const isZebra = raw.isZebra === true || ZEBRA_BRAND_RE.test(combined);

  let vendor = 'generic';
  let vendorName = 'Windows Printer';
  let model = typeof raw.model === 'string' && raw.model ? raw.model : null;
  let category = 'document'; // 'label' | 'receipt' | 'hybrid' | 'document' | 'virtual'
  let labelProtocol = 'windows-gdi';
  let receiptProtocol = 'windows-gdi';
  let receiptPaperWidth = GENERIC_58MM_RE.test(combined) ? '58mm' : '80mm';
  let drawerProtocol = 'escpos';

  if (isVirtual) {
    vendor = 'virtual';
    vendorName = 'Virtual Queue';
    category = 'virtual';
  } else if (isZebra) {
    vendor = 'zebra';
    vendorName = 'Zebra';
    model = model || detectZebraModel(combined);
    category = 'label';
    labelProtocol = hasZplDriver ? 'zpl' : 'windows-gdi';
    receiptProtocol = 'windows-gdi';
  } else if (seikoModel) {
    vendor = 'seiko';
    vendorName = 'Seiko Instruments';
    model = 'MP-B' + seikoModel[1].toUpperCase();
    category = model.endsWith('L') ? 'hybrid' : 'receipt';
    if (model.startsWith('MP-B2')) receiptPaperWidth = '58mm';
  } else if (STAR_RE.test(combined)) {
    vendor = 'star';
    vendorName = 'Star Micronics';
    model = model || detectStarModel(combined);
    const isStarLabel = STAR_LABEL_RE.test(combined);
    const isStarGraphic = STAR_GRAPHIC_ONLY_RE.test(combined) && !STAR_LINE_RE.test(combined) && !STAR_ESCPOS_RE.test(combined);
    const isStarEscPos = STAR_ESCPOS_RE.test(combined);
    category = isStarLabel ? 'hybrid' : 'receipt';
    labelProtocol = hasZplDriver ? 'zpl' : 'windows-gdi';
    receiptProtocol = isStarEscPos ? 'escpos' : (isStarGraphic ? 'star-graphic' : 'star-line');
    receiptPaperWidth = STAR_58MM_RE.test(combined) ? '58mm' : '80mm';
    drawerProtocol = isStarEscPos ? 'escpos' : 'star';
  } else if (EPSON_RE.test(combined)) {
    vendor = 'epson';
    vendorName = 'Epson';
    model = model || detectEpsonModel(combined);
    if (EPSON_COLORWORKS_RE.test(combined) || EPSON_LABELWORKS_RE.test(combined)) {
      category = 'label';
      labelProtocol = hasZplDriver ? 'zpl' : 'windows-gdi';
      receiptProtocol = 'windows-gdi';
    } else if (EPSON_HYBRID_LABEL_RE.test(combined)) {
      category = 'hybrid';
      labelProtocol = hasZplDriver ? 'zpl' : 'windows-gdi';
      receiptProtocol = 'escpos';
      receiptPaperWidth = '80mm';
      drawerProtocol = 'escpos';
    } else if (EPSON_RECEIPT_RE.test(combined)) {
      category = 'receipt';
      labelProtocol = 'windows-gdi';
      receiptProtocol = 'escpos';
      receiptPaperWidth = EPSON_58MM_RE.test(combined) ? '58mm' : '80mm';
      drawerProtocol = 'escpos';
    } else {
      category = 'document';
      labelProtocol = 'windows-gdi';
      receiptProtocol = 'windows-gdi';
    }
  } else if (ROLLO_RE.test(combined)) {
    vendor = 'rollo';
    vendorName = 'Rollo';
    model = model || detectOtherModel(combined) || 'Rollo';
    category = 'label';
    labelProtocol = hasZplDriver ? 'zpl' : 'windows-gdi';
  } else if (DYMO_RE.test(combined)) {
    vendor = 'dymo';
    vendorName = 'DYMO';
    model = model || detectOtherModel(combined);
    category = 'label';
    labelProtocol = 'windows-gdi';
  } else if (BROTHER_RE.test(combined)) {
    vendor = 'brother';
    vendorName = 'Brother';
    model = model || detectOtherModel(combined);
    category = BROTHER_LABEL_RE.test(combined) ? 'label' : 'document';
    labelProtocol = hasZplDriver ? 'zpl' : 'windows-gdi';
  } else if (BIXOLON_RE.test(combined)) {
    vendor = 'bixolon';
    vendorName = 'Bixolon';
    model = model || detectOtherModel(combined);
    category = BIXOLON_LABEL_RE.test(combined) ? 'label' : 'receipt';
    labelProtocol = hasZplDriver ? 'zpl' : 'windows-gdi';
    receiptProtocol = 'escpos';
  } else if (TSC_RE.test(combined)) {
    vendor = 'tsc';
    vendorName = 'TSC';
    model = model || detectOtherModel(combined);
    category = 'label';
    labelProtocol = hasZplDriver ? 'zpl' : 'windows-gdi';
  } else if (HONEYWELL_RE.test(combined)) {
    vendor = 'honeywell';
    vendorName = 'Honeywell';
    model = model || detectOtherModel(combined);
    category = 'label';
    labelProtocol = hasZplDriver ? 'zpl' : 'windows-gdi';
  } else if (SATO_RE.test(combined)) {
    vendor = 'sato';
    vendorName = 'SATO';
    model = model || detectOtherModel(combined);
    category = 'label';
    labelProtocol = hasZplDriver ? 'zpl' : 'windows-gdi';
  } else if (CITIZEN_RE.test(combined)) {
    vendor = 'citizen';
    vendorName = 'Citizen';
    model = model || detectOtherModel(combined);
    category = CITIZEN_LABEL_RE.test(combined) ? 'label' : 'receipt';
    labelProtocol = hasZplDriver ? 'zpl' : 'windows-gdi';
    receiptProtocol = 'escpos';
  } else if (MUNBYN_RE.test(combined)) {
    vendor = 'munbyn';
    vendorName = 'MUNBYN';
    model = model || detectOtherModel(combined);
    category = MUNBYN_RECEIPT_RE.test(combined) ? 'receipt' : 'label';
    labelProtocol = hasZplDriver ? 'zpl' : 'windows-gdi';
    receiptProtocol = 'escpos';
  } else if (THERMAL_LABEL_BRANDS_RE.test(combined) || (hasZplDriver && !isGenericText)) {
    vendor = hasZplDriver ? 'zpl-compatible' : 'thermal-label';
    vendorName = hasZplDriver ? 'ZPL Label Printer' : 'Thermal Label Printer';
    model = model || detectOtherModel(combined);
    category = 'label';
    labelProtocol = hasZplDriver ? 'zpl' : 'windows-gdi';
  } else if (POS_RECEIPT_BRANDS_RE.test(combined)) {
    vendor = 'escpos-thermal';
    vendorName = 'Thermal Receipt Printer';
    model = model || detectOtherModel(combined);
    category = 'receipt';
    labelProtocol = 'windows-gdi';
    receiptProtocol = 'escpos';
  } else if (TSPL_DRIVER_RE.test(driverName)) {
    vendor = 'tspl-label';
    vendorName = 'Thermal Label Printer';
    category = 'label';
    labelProtocol = 'windows-gdi';
  }

  // Respect explicit non-auto labelProtocol override if already attached to a snapshot object.
  if (typeof raw.labelProtocol === 'string' && LABEL_PROTOCOLS.includes(raw.labelProtocol) && raw.labelProtocol !== 'auto') {
    labelProtocol = raw.labelProtocol;
  }

  const effectiveDpi = defaultEffectiveDpi(vendor, model, dpi, reportedDpi);

  // Determine label printing usability and clear human-readable reason if blocked.
  let labelUsable = true;
  let labelReason = '';
  if (!name.trim()) {
    labelUsable = false;
    labelReason = 'Unnamed Windows printer queue';
  } else if (isVirtual) {
    labelUsable = false;
    labelReason = 'Virtual or PDF queue — select a physical printer';
  } else if (isGenericText) {
    labelUsable = false;
    labelReason = 'Generic / Text Only driver cannot print labels safely';
  } else if (!driverName.trim()) {
    labelUsable = false;
    labelReason = 'Windows did not report a printer driver for this queue';
  } else if (isZebra && hasEplDriver) {
    labelUsable = false;
    labelReason = 'Install the Zebra ZPL driver instead of EPL';
  } else if (labelProtocol === 'zpl' && ![203, 300].includes(dpi)) {
    labelUsable = false;
    labelReason = hasDpiConflict
      ? 'Windows reported conflicting 203/300 DPI settings for this ZPL queue'
      : 'Windows did not confirm 203 or 300 DPI for this ZPL driver';
  } else if (isZebra && !hasZplDriver) {
    // A Zebra queue without ZPL in driver name (e.g., ZDesigner without ZPL/EPL):
    // still usable via Windows Driver (GDI), unless resolution explicitly conflicted.
    if (hasDpiConflict) {
      labelUsable = false;
      labelReason = 'Windows reported conflicting 203/300 DPI settings';
    }
  }

  const supportsZpl = labelProtocol === 'zpl' && labelUsable;

  // Determine receipt printing usability.
  const receiptUsable = !isVirtual && !isGenericText && Boolean(name.trim()) && Boolean(driverName.trim());

  const protocolLabel = ({
    'zpl': 'ZPL Direct',
    'windows-gdi': 'Windows Driver',
    'star-raster': 'Star Raster',
    'escpos-raster': 'ESC/POS Raster',
    'tspl': 'TSPL Direct',
  })[labelProtocol] || 'Windows Driver';

  const receiptProtocolLabel = ({
    'escpos': 'ESC/POS',
    'star-line': 'Star Line / StarPRNT',
    'star-graphic': 'Star Graphic (TSP100)',
    'windows-gdi': 'Windows Driver',
  })[receiptProtocol] || 'Windows Driver';

  return {
    vendor,
    vendorName,
    model,
    category,
    isZebra,
    isStar: vendor === 'star',
    isEpson: vendor === 'epson',
    isVirtual,
    isGenericText,
    supportsZpl,
    labelProtocol,
    protocolLabel,
    receiptProtocol,
    receiptProtocolLabel,
    receiptPaperWidth,
    drawerProtocol,
    dpi,
    reportedDpi,
    effectiveDpi,
    labelUsable,
    labelReason,
    receiptUsable,
  };
}

/**
 * Checks whether a printer metadata object is safe and usable for direct label printing.
 * Optionally verifies expected DPI (strict for ZPL queues; validates 203/300 for all queues).
 */
export function isUsableLabelPrinter(printer, expectedDpi) {
  if (!printer || typeof printer !== 'object') return false;
  const info = classifyPrinter(printer);
  if (!info.labelUsable) return false;
  if (expectedDpi !== undefined) {
    if (![203, 300].includes(expectedDpi)) return false;
    if (info.labelProtocol === 'zpl') {
      return info.dpi === expectedDpi;
    }
    // For Windows Driver / raster printers, either matching explicit DPI or flexible driver scaling works.
    if (info.dpi !== null && info.dpi !== expectedDpi && info.vendor === 'zebra') return false;
  }
  return true;
}

export function resolveReceiptProtocol(requested, printer) {
  if (typeof requested === 'string' && RECEIPT_PROTOCOLS.includes(requested) && requested !== 'auto') {
    return requested;
  }
  const info = classifyPrinter(printer || {});
  return info.receiptProtocol || 'escpos';
}

export function resolveReceiptPaperWidth(requested, printer) {
  if (requested === '58mm' || requested === '80mm') return requested;
  const info = classifyPrinter(printer || {});
  return info.receiptPaperWidth || '80mm';
}

export function resolveDrawerProtocol(requested, printer, receiptProtocol) {
  if (requested === 'escpos' || requested === 'star') return requested;
  if (receiptProtocol === 'star-line' || receiptProtocol === 'star-graphic') return 'star';
  const info = classifyPrinter(printer || {});
  return info.drawerProtocol || 'escpos';
}

export function resolveLabelProtocol(requested, printer) {
  if (typeof requested === 'string' && LABEL_PROTOCOLS.includes(requested) && requested !== 'auto') {
    return requested;
  }
  const info = classifyPrinter(printer || {});
  return info.labelProtocol || 'windows-gdi';
}
