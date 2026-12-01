import {spawn} from 'node:child_process';
import path from 'node:path';

export const MAX_ZPL_BYTES = 4 * 1024 * 1024;

export class PrintError extends Error {
  constructor(code, message, {needsManualCheck = false, windowsJobId = null, status = 400} = {}) {
    super(message); this.name = 'PrintError'; this.code = code; this.status = status;
    this.needsManualCheck = needsManualCheck; this.ambiguous = needsManualCheck; this.windowsJobId = windowsJobId;
  }
}

const INVENTORY_SCRIPT = String.raw`
$ErrorActionPreference='Stop'
try {
  $printers=@(); $modern=@(); $inventoryRead=$false
  try { $printers=@(Get-CimInstance -ClassName Win32_Printer -ErrorAction Stop); $inventoryRead=$true } catch {}
  try { $modern=@(Get-Printer -ErrorAction Stop); $inventoryRead=$true } catch {}
  if(-not $inventoryRead){throw 'No Windows printer inventory is available'}
  $configs=@(); try { $configs=@(Get-CimInstance -ClassName Win32_PrinterConfiguration -ErrorAction Stop) } catch {}
  $names=@(@($printers | ForEach-Object {$_.Name}) + @($modern | ForEach-Object {$_.Name}) | Sort-Object -Unique)
  $result=@(foreach($name in $names) {
    $printer=$printers | Where-Object {$_.Name -eq $name} | Select-Object -First 1
    $queue=$modern | Where-Object {$_.Name -eq $name} | Select-Object -First 1
    $config=$configs | Where-Object { $_.Name -eq $name } | Select-Object -First 1
    $driver=if($queue.DriverName){$queue.DriverName}else{$printer.DriverName}
    $port=if($queue.PortName){$queue.PortName}else{$printer.PortName}
    $status=if($queue){[string]$queue.PrinterStatus}else{[string]$printer.PrinterStatus}
    [pscustomobject]@{ name=[string]$name; driverName=[string]$driver; portName=[string]$port; status=$status; horizontalResolution=$printer.HorizontalResolution; verticalResolution=$printer.VerticalResolution; printQuality=$config.PrintQuality; yResolution=$config.YResolution }
  })
  [Console]::Out.Write((ConvertTo-Json -InputObject $result -Compress -Depth 3))
} catch { [Console]::Error.Write('Printer inventory unavailable'); exit 1 }
`;

const PRINT_SCRIPT = String.raw`
$ErrorActionPreference='Stop'
try {
  $request=[Console]::In.ReadToEnd() | ConvertFrom-Json
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class ShipSimpleRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct DOC_INFO_1 {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDatatype;
  }
  public sealed class Result { public bool success; public bool started; public uint jobId; public int errorCode; }
  [DllImport("winspool.drv", EntryPoint="OpenPrinterW", CharSet=CharSet.Unicode, SetLastError=true)]
  [return: MarshalAs(UnmanagedType.Bool)] public static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
  [DllImport("winspool.drv", EntryPoint="StartDocPrinterW", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern uint StartDocPrinter(IntPtr handle, uint level, ref DOC_INFO_1 info);
  [DllImport("winspool.drv", SetLastError=true)] [return: MarshalAs(UnmanagedType.Bool)] public static extern bool StartPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError=true)] [return: MarshalAs(UnmanagedType.Bool)] public static extern bool WritePrinter(IntPtr handle, [In] byte[] bytes, uint count, out uint written);
  [DllImport("winspool.drv", SetLastError=true)] [return: MarshalAs(UnmanagedType.Bool)] public static extern bool EndPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError=true)] [return: MarshalAs(UnmanagedType.Bool)] public static extern bool EndDocPrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError=true)] [return: MarshalAs(UnmanagedType.Bool)] public static extern bool AbortPrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError=true)] [return: MarshalAs(UnmanagedType.Bool)] public static extern bool ClosePrinter(IntPtr handle);
  public static Result Send(string printer, string document, byte[] data) {
    var result=new Result(); IntPtr handle=IntPtr.Zero;
    if (!OpenPrinter(printer,out handle,IntPtr.Zero)) { result.errorCode=Marshal.GetLastWin32Error(); return result; }
    try {
      var info=new DOC_INFO_1 { pDocName=document, pOutputFile=null, pDatatype="RAW" };
      result.started=true;
      result.jobId=StartDocPrinter(handle,1,ref info);
      if(result.jobId==0) { result.errorCode=Marshal.GetLastWin32Error(); return result; }
      if(!StartPagePrinter(handle)) { result.errorCode=Marshal.GetLastWin32Error(); AbortPrinter(handle); return result; }
      uint written;
      if(!WritePrinter(handle,data,(uint)data.Length,out written) || written!=(uint)data.Length) { result.errorCode=Marshal.GetLastWin32Error(); AbortPrinter(handle); return result; }
      if(!EndPagePrinter(handle)) { result.errorCode=Marshal.GetLastWin32Error(); AbortPrinter(handle); return result; }
      if(!EndDocPrinter(handle)) { result.errorCode=Marshal.GetLastWin32Error(); AbortPrinter(handle); return result; }
      result.success=true; return result;
    } finally { ClosePrinter(handle); }
  }
}
'@
  $bytes=[Convert]::FromBase64String([string]$request.dataBase64)
  $result=[ShipSimpleRawPrinter]::Send([string]$request.printerName,[string]$request.documentName,$bytes)
  [Console]::Out.Write((ConvertTo-Json -InputObject $result -Compress))
} catch { [Console]::Error.Write('Printer helper failed'); exit 1 }
`;

async function windowsRunner({operation, script, input = '', timeoutMs = 20000, maxOutputBytes = 1024 * 1024}) {
  if (process.platform !== 'win32') throw new PrintError('WINDOWS_REQUIRED', 'Direct Zebra printing requires Windows.', {status: 503});
  return new Promise((resolve, reject) => {
    const systemDirectory = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0');
    let launched = false, size = 0;
    const chunks = [];
    const child = spawn(path.join(systemDirectory, 'powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', '[Console]::InputEncoding=[Text.Encoding]::UTF8; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); ' + script], {windowsHide: true, env: {...process.env, PSModulePath: path.join(systemDirectory, 'Modules')}, stdio: ['pipe', 'pipe', 'pipe']});
    const failure = () => new PrintError('PRINTER_HELPER_FAILED', operation === 'print' ? 'The printer response could not be confirmed. Check the Windows print queue and the printer before choosing Reprint.' : 'Windows could not list installed printers. Check that the Windows print service is available.', {needsManualCheck: operation === 'print' && launched, status: 503});
    const timer = setTimeout(() => {child.kill(); reject(failure());}, timeoutMs);
    child.on('spawn', () => {launched = true;});
    child.stdout.on('data', data => {size += data.length; if (size > maxOutputBytes) child.kill(); else chunks.push(data);});
    child.stderr.resume();
    child.on('error', () => {clearTimeout(timer); reject(failure());});
    child.on('close', code => {clearTimeout(timer); if (code !== 0 || size > maxOutputBytes) reject(failure()); else resolve(Buffer.concat(chunks).toString('utf8').trim());});
    child.stdin.on('error', () => {}); child.stdin.end(input);
  });
}

const safeText = (value, max = 256) => typeof value === 'string' && !/[\u0000-\u001f\u007f]/.test(value) ? value.slice(0, max) : '';
function printerInfo(raw) {
  const name = safeText(raw.name), driverName = safeText(raw.driverName), portName = safeText(raw.portName);
  if (!name) return null;
  const isZebra = /zebra|zdesigner|\bztc\b/i.test(`${name} ${driverName}`);
  const model = /\bZD421(?:[DTC])?(?=\b|[-_])/i.test(`${name} ${driverName}`) ? 'ZD421' : null;
  const driverDpi = [...driverName.matchAll(/\b(203|300)\s*dpi\b/gi)].map(match => Number(match[1]));
  const explicitDpi = [raw.horizontalResolution, raw.verticalResolution, raw.printQuality, raw.yResolution].map(Number).filter(value => [203, 300].includes(value));
  const resolutions = new Set([...driverDpi, ...explicitDpi]);
  return {name, driverName, portName, status: safeText(String(raw.status ?? 'unknown'), 80), dpi: resolutions.size === 1 ? [...resolutions][0] : null, isZebra, model};
}

export async function listPrinters({runner = windowsRunner} = {}) {
  let raw;
  try {raw = JSON.parse(await runner({operation: 'list', script: INVENTORY_SCRIPT, timeoutMs: 15000, maxOutputBytes: 1024 * 1024}));}
  catch (error) {if (error instanceof PrintError) throw error; throw new PrintError('PRINTER_INVENTORY_FAILED', 'Windows could not list installed printers. Check the printer setup and try again.', {status: 503});}
  if (!Array.isArray(raw) || raw.length > 200) throw new PrintError('PRINTER_INVENTORY_FAILED', 'The installed printer list could not be read.', {status: 503});
  return raw.map(printerInfo).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
}

export function validateZpl(dataBase64, {retailQuantity} = {}) {
  if (retailQuantity !== undefined && (!Number.isSafeInteger(retailQuantity) || retailQuantity < 1 || retailQuantity > 100)) throw new PrintError('INVALID_RETAIL_QUANTITY', 'Choose a whole number from 1 to 100 retail stickers.');
  if (typeof dataBase64 !== 'string' || dataBase64.length > Math.ceil(MAX_ZPL_BYTES / 3) * 4 || dataBase64.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(dataBase64)) throw new PrintError('INVALID_LABEL', 'This carrier label is not supported for direct Zebra printing.');
  const data = Buffer.from(dataBase64, 'base64');
  if (!data.length || data.length > MAX_ZPL_BYTES || data.toString('base64') !== dataBase64) throw new PrintError('INVALID_LABEL', 'This carrier label is not supported for direct Zebra printing.');
  const text = data.toString('latin1').trim();
  const starts = [...text.matchAll(/\^XA/g)].length, ends = [...text.matchAll(/\^XZ/g)].length;
  if (!(text.startsWith('^XA') || text.startsWith('~DG')) || !text.endsWith('^XZ') || starts === 0 || starts !== ends || starts > 8 || text.indexOf('^XA') >= text.lastIndexOf('^XZ') || data.includes(0)) throw new PrintError('INVALID_LABEL', 'The carrier did not provide a complete ZPL label. Use its original label download.');
  // Carrier graphic downloads to RAM are legitimate. Reject maintenance, firmware,
  // network and delimiter changes; never rewrite a shipping label to make it pass.
  if (/(?:\^|~)(?:CC|CT|CD|JU|J[ABDFIKLORSTUWXZ]|KN|KP|NC|ND|NI|NN|NP|NS|NT|WI|WP|WL|WA|WX|EG)/i.test(text) || /(?:~D[GYTU]|\^DF)\s*[EB]:/i.test(text) || /\^ID(?!\s*R:)/i.test(text) || /(?:^|[\r\n])\s*!\s+U1\b/i.test(text) || /\^JM(?!A)/i.test(text)) throw new PrintError('UNSAFE_LABEL_COMMAND', 'This label contains printer maintenance commands. Use the carrier download and ask the setup person to review it.');
  const quantities = [...text.matchAll(/\^PQ\s*([^\^~\r\n]*)/gi)];
  if (retailQuantity !== undefined) {
    if (!text.startsWith('^XA') || starts !== 1 || ends !== 1 || quantities.length !== 1 || quantities[0][1].trim() !== String(retailQuantity) || /\^(?:SN|SF)/i.test(text)) throw new PrintError('RETAIL_QUANTITY_MISMATCH', 'The retail sticker count changed. Prepare a new preview before printing.');
  } else for (const match of quantities) {
    if (!/^1(?:\s*,|\s*$)/.test(match[1])) throw new PrintError('MULTIPLE_COPIES_REJECTED', 'Direct printing accepts one copy at a time. Use the saved label and the Reprint action for another copy.');
  }
  return data;
}

export async function printZpl({printerName, dataBase64, documentName = 'ShipSimple shipping label'}, {runner = windowsRunner, assertCurrent, expectedDpi,expectedPrinter,retailQuantity} = {}) {
  if (typeof printerName !== 'string' || printerName !== safeText(printerName) || !printerName.trim()) throw new PrintError('INVALID_PRINTER', 'Choose an installed Zebra ZD421 ZPL printer in Store setup.');
  if (typeof documentName !== 'string' || documentName !== safeText(documentName, 120) || !documentName.trim()) throw new PrintError('INVALID_DOCUMENT_NAME', 'The print document name is invalid.');
  if(expectedDpi!==undefined&&![203,300].includes(expectedDpi))throw new PrintError('INVALID_DPI','Use the saved label’s confirmed 203 or 300 dpi resolution.');
  validateZpl(dataBase64,{retailQuantity});
  const printers = await listPrinters({runner});
  const printer = printers.find(item => item.name === printerName);
  if (!printer || !printer.isZebra || printer.model !== 'ZD421' || !/\bZPL\b/i.test(printer.driverName) || ![203, 300].includes(printer.dpi)) throw new PrintError('PRINTER_NOT_READY', 'Select the installed Zebra ZD421 ZPL queue and confirm its 203 or 300 dpi setup before printing.');
  if(expectedDpi!==undefined&&printer.dpi!==expectedDpi)throw new PrintError('PRINTER_DPI_CHANGED','The Zebra driver resolution changed. Check its setup before printing this saved label.',{status:409,needsManualCheck:false});
  if(expectedPrinter!==undefined&&(!expectedPrinter||['name','driverName','portName','dpi','isZebra','model'].some(key=>printer[key]!==expectedPrinter[key])))throw new PrintError('PRINTER_IDENTITY_CHANGED','This register’s selected printer or connection changed. Check its setup before printing this saved label.',{status:409,needsManualCheck:false});
  if(assertCurrent!==undefined){if(typeof assertCurrent!=='function')throw new PrintError('PRINT_AUTHORIZATION_REQUIRED','The saved payment and operator must be checked immediately before printing.');const current=assertCurrent();if(current&&typeof current.then==='function'){Promise.resolve(current).catch(()=>{});throw new PrintError('PRINT_AUTHORIZATION_REQUIRED','The final print check must finish before postage enters the Windows queue.');}}
  let result;
  try {
    result = JSON.parse(await runner({operation: 'print', script: PRINT_SCRIPT, input: JSON.stringify({printerName, dataBase64, documentName}), timeoutMs: 30000, maxOutputBytes: 8192}));
  } catch (error) {
    if (error instanceof PrintError) throw error;
    throw new PrintError('PRINT_UNCONFIRMED', 'The print response was interrupted. Check the Windows queue and physical label before choosing Reprint.', {needsManualCheck: true, status: 503});
  }
  if (!result || typeof result.success !== 'boolean' || typeof result.started !== 'boolean' || !Number.isSafeInteger(result.jobId) || result.jobId < 0 || (result.success && !result.started)) throw new PrintError('PRINT_UNCONFIRMED', 'The print response was incomplete. Check the Windows print queue and physical label before choosing Reprint.', {needsManualCheck: true, status: 503});
  const windowsJobId = Number.isSafeInteger(result?.jobId) && result.jobId > 0 ? result.jobId : null;
  if (result?.success !== true || !windowsJobId) throw new PrintError(result?.started ? 'PRINT_UNCONFIRMED' : 'PRINTER_OPEN_FAILED', result?.started ? 'The label may have reached the printer. Check the Windows print queue and physical label before choosing Reprint.' : 'Windows could not open the selected printer. Check its connection and print queue.', {needsManualCheck: !!result?.started, windowsJobId, status: 503});
  return {status: 'queued', windowsJobId};
}

export function createTestLabel({dpi = 203} = {}) {
  if (![203, 300].includes(dpi)) throw new PrintError('INVALID_DPI', 'Choose the printer’s confirmed 203 or 300 dpi resolution.');
  const unit = value => Math.round(value * dpi), font = unit(0.17);
  const zpl = `^XA\n^PW${unit(4)}\n^LL${unit(6)}\n^LH0,0\n^FO${unit(0.2)},${unit(0.2)}^GB${unit(3.6)},${unit(5.6)},${unit(0.015)}^FS\n^FO${unit(0.4)},${unit(0.6)}^A0N,${font},${font}^FDSHIPSIMPLE PRINTER TEST^FS\n^FO${unit(0.4)},${unit(1.2)}^A0N,${font},${font}^FDTEST ONLY - NOT POSTAGE^FS\n^FO${unit(0.4)},${unit(2)}^A0N,${font},${font}^FD4 x 6 inches / ${dpi} dpi^FS\n^FO${unit(0.4)},${unit(2.6)}^A0N,${font},${font}^FDCheck border, size and clarity.^FS\n^FO${unit(0.4)},${unit(3.2)}^A0N,${font},${font}^FDNo carrier shipment purchased.^FS\n^PQ1\n^XZ`;
  return Buffer.from(zpl, 'ascii').toString('base64');
}

const MAX_RAW_ESC_POS_BYTES = 64 * 1024;
export async function sendRawPrinterBytes({printerName, dataBase64, documentName = 'ShipSimple receipt'}, {runner = windowsRunner} = {}) {
  if (typeof printerName !== 'string' || printerName !== safeText(printerName) || !printerName.trim()) {
    throw new PrintError('INVALID_PRINTER', 'Choose an installed Windows receipt printer first.');
  }
  if (typeof documentName !== 'string' || documentName !== safeText(documentName, 120) || !documentName.trim()) {
    throw new PrintError('INVALID_DOCUMENT_NAME', 'The print document name is invalid.');
  }
  if (typeof dataBase64 !== 'string' || !dataBase64.length || dataBase64.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(dataBase64)) {
    throw new PrintError('INVALID_RAW_PAYLOAD', 'The receipt or drawer command payload is invalid.');
  }
  const buf = Buffer.from(dataBase64, 'base64');
  if (!buf.length || buf.length > MAX_RAW_ESC_POS_BYTES) {
    throw new PrintError('INVALID_RAW_PAYLOAD', 'The raw printer payload exceeds the 64 KB safety limit.');
  }
  const printers = await listPrinters({runner});
  const printer = printers.find(item => item.name === printerName);
  if (!printer) {
    throw new PrintError('PRINTER_NOT_FOUND', 'That Windows printer is not currently installed. Refresh printers and choose an active queue.', {status: 409});
  }
  let result;
  try {
    result = JSON.parse(await runner({operation: 'print-raw', script: PRINT_SCRIPT, input: JSON.stringify({printerName, dataBase64, documentName}), timeoutMs: 20000, maxOutputBytes: 8192}));
  } catch (error) {
    if (error instanceof PrintError) throw error;
    throw new PrintError('PRINT_UNCONFIRMED', 'The printer response was interrupted. Check the receipt printer before retrying.', {needsManualCheck: true, status: 503});
  }
  const windowsJobId = Number.isSafeInteger(result?.jobId) && result.jobId > 0 ? result.jobId : null;
  if (result?.success !== true || !windowsJobId) {
    throw new PrintError('PRINTER_OPEN_FAILED', 'Windows could not open the selected receipt printer. Check its USB/network connection.', {needsManualCheck: !!result?.started, windowsJobId, status: 503});
  }
  return {status: 'queued', windowsJobId, printerName};
}
