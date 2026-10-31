/** Shared customer-receipt formats. Carrier label dimensions never use these settings. */
export const RECEIPT_PAPER_OPTIONS=Object.freeze([
  Object.freeze(['letter','Letter / PDF']),
  Object.freeze(['4x6','4 × 6 inches']),
  Object.freeze(['80mm','Wide receipt roll (80 mm)']),
  Object.freeze(['58mm','Narrow receipt roll (58 mm)'])
]);
const formats=Object.freeze({letter:{size:'letter',margin:'0.5in',thermal:false},'4x6':{size:'4in 6in',margin:'0.2in',thermal:false},'80mm':{size:'80mm 297mm',margin:'2mm',width:'76mm',thermal:true},'58mm':{size:'58mm 297mm',margin:'2mm',width:'54mm',thermal:true}});
export function receiptPaperFormat(paper){if(typeof paper!=='string'||!Object.hasOwn(formats,paper))throw new TypeError('Choose Letter, 4 × 6, 80 mm or 58 mm receipt paper.');return {...formats[paper]};}
export const isReceiptPaper=paper=>typeof paper==='string'&&Object.hasOwn(formats,paper);
/** Print-only CSS for standalone server-rendered receipts, under their existing CSP. */
export function receiptDocumentCss(paper){const f=receiptPaperFormat(paper);if(!f.thermal)return '';return `@media print{html,body{width:${f.width};max-width:${f.width};margin:0;padding:0;box-sizing:border-box;background:#fff;color:#000;font:10px/1.35 'Segoe UI',sans-serif}body *{box-sizing:border-box;min-width:0;max-width:100%;overflow-wrap:anywhere}h1,h2,h3{font-size:14px;line-height:1.25;margin:8px 0}p{margin:5px 0}table{table-layout:fixed;width:100%;margin:8px 0}td,th{font-size:10px;line-height:1.35;padding:5px 2px;vertical-align:top;white-space:normal}td:first-child{width:68%}td:last-child{width:32%}.total{font-size:14px}.note,.muted{font-size:9px}.receipt-logo{max-width:100%;max-height:18mm;width:auto}tr{break-inside:avoid}}`;}
const storageKey=stationId=>'shipsimple-receipt-paper-v1:'+((typeof stationId==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(stationId))?stationId:'local');
export function savedReceiptPaper(stationId){try{const paper=globalThis.localStorage?.getItem(storageKey(stationId));return isReceiptPaper(paper)?paper:'letter';}catch{return 'letter';}}
export function saveReceiptPaper(stationId,paper){receiptPaperFormat(paper);try{globalThis.localStorage?.setItem(storageKey(stationId),paper);}catch{}return paper;}
export function installReceiptPaperStyles(){if(typeof document==='undefined'||document.getElementById('receipt-paper-styles'))return;const link=document.createElement('link');link.id='receipt-paper-styles';link.rel='stylesheet';link.href='./receipt-paper.css';document.head.append(link);window.addEventListener('afterprint',clearReceiptPaper);}
export function prepareReceiptPaper(paper){receiptPaperFormat(paper);installReceiptPaperStyles();document.documentElement.dataset.receiptFormat=paper;}
export function clearReceiptPaper(){if(typeof document!=='undefined')delete document.documentElement.dataset.receiptFormat;}
