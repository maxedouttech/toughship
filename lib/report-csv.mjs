// Customer-entered text may start a spreadsheet formula even inside a quoted cell.
// Accounting exports and editable import templates have separate numeric and round-trip rules.
function protectedText(value) {
  const text = String(value ?? '');
  return /^\s*[=+@-]/u.test(text) ? "'" + text : text;
}

function quote(text) {
  return '"' + text.replaceAll('"', '""') + '"';
}

/** Reports that always quote every field, including empty cells. */
export function quotedReportCell(value) {
  return quote(protectedText(value));
}

/** Compact reports quote only fields with delimiters, quotes or line breaks. */
export function reportCell(value) {
  let text = protectedText(value);
  if (/^\s*[\t\r]/u.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? quote(text) : text;
}

/** Keep one physical line per row for shipment and activity reports. */
export function singleLineReportCell(value) {
  return reportCell(String(value ?? '').replace(/\r\n?|\n/g, ' '));
}
