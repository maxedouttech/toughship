import {classifyPrinter} from './printer-hardware-core.mjs';

/** Explain every installed Windows queue across Zebra, Star, Epson, Rollo, DYMO, Brother and generic hardware. */
export function printerChoice(printer = {}) {
  const name = typeof printer.name === 'string' && printer.name.trim() ? printer.name : 'Unnamed printer';
  const info = classifyPrinter(printer);
  const usable = info.labelUsable;
  const reason = info.labelReason;
  const dpiTag = info.dpi ? `${info.dpi} DPI` : `${info.effectiveDpi} DPI (driver scaled)`;
  const modeTag = info.vendor === 'zebra' && info.labelProtocol === 'zpl'
    ? dpiTag
    : `${info.vendorName} · ${info.protocolLabel} · ${dpiTag}`;
  const portTag = printer.portName || 'Windows printer';
  return {
    name,
    usable,
    reason,
    vendor: info.vendor,
    vendorName: info.vendorName,
    labelProtocol: info.labelProtocol,
    effectiveDpi: info.effectiveDpi,
    label: `${name} — ${reason || `${modeTag} · ${portTag}`}`,
  };
}
