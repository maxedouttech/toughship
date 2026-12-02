import {spawn} from 'node:child_process';
import path from 'node:path';
import {classifyPrinter, isUsableLabelPrinter, resolveLabelProtocol} from '../dist/printer-hardware-core.mjs';
import {
  renderZplToBitmap,
  encodeMonochromePng,
  decodeImageToMonochromeBitmap,
  encodeStarRaster,
  encodeEscPosRaster,
  encodeTsplBitmap,
  LabelRasterError,
} from './label-raster.mjs';

export const MAX_ZPL_BYTES = 4 * 1024 * 1024;
export const MAX_IMAGE_LABEL_BYTES = 6 * 1024 * 1024;
export const MAX_RAW_PRINTER_BYTES = 2 * 1024 * 1024;

export {classifyPrinter, isUsableLabelPrinter, resolveLabelProtocol};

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

const GDI_IMAGE_PRINT_SCRIPT = String.raw`
$ErrorActionPreference='Stop'
try {
  $request=[Console]::In.ReadToEnd() | ConvertFrom-Json
  Add-Type -AssemblyName System.Drawing
  Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.IO;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
public static class ShipSimpleGdiPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct DOCINFOW {
    public int cbSize;
    [MarshalAs(UnmanagedType.LPWStr)] public string lpszDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string lpszOutput;
    [MarshalAs(UnmanagedType.LPWStr)] public string lpszDatatype;
    public uint fwType;
  }
  public sealed class Result { public bool success; public bool started; public int jobId; public int errorCode; }
  [DllImport("winspool.drv", EntryPoint="OpenPrinterW", CharSet=CharSet.Unicode, SetLastError=true)]
  [return: MarshalAs(UnmanagedType.Bool)] public static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
  [DllImport("winspool.drv", SetLastError=true)]
  [return: MarshalAs(UnmanagedType.Bool)] public static extern bool ClosePrinter(IntPtr handle);
  [DllImport("winspool.drv", EntryPoint="DocumentPropertiesW", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern int DocumentProperties(IntPtr hwnd, IntPtr hPrinter, string pDeviceName, IntPtr pDevModeOutput, IntPtr pDevModeInput, uint fMode);
  [DllImport("gdi32.dll", EntryPoint="CreateDCW", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern IntPtr CreateDC(string driver, string device, string output, IntPtr initData);
  [DllImport("gdi32.dll", SetLastError=true)]
  [return: MarshalAs(UnmanagedType.Bool)] public static extern bool DeleteDC(IntPtr hdc);
  [DllImport("gdi32.dll", EntryPoint="StartDocW", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern int StartDoc(IntPtr hdc, ref DOCINFOW di);
  [DllImport("gdi32.dll", SetLastError=true)] public static extern int EndDoc(IntPtr hdc);
  [DllImport("gdi32.dll", SetLastError=true)] public static extern int AbortDoc(IntPtr hdc);
  [DllImport("gdi32.dll", SetLastError=true)] public static extern int StartPage(IntPtr hdc);
  [DllImport("gdi32.dll", SetLastError=true)] public static extern int EndPage(IntPtr hdc);
  [DllImport("gdi32.dll")] public static extern int GetDeviceCaps(IntPtr hdc, int index);
  public static Result PrintImage(string printer, string document, byte[] imageBytes, double widthInches, double heightInches, int copies) {
    var result=new Result();
    if(copies < 1) copies = 1;
    if(copies > 100) copies = 100;
    IntPtr devMode = IntPtr.Zero;
    IntPtr hPrinter = IntPtr.Zero;
    IntPtr hdc = IntPtr.Zero;
    try {
      if(widthInches > 0 && heightInches > 0 && OpenPrinter(printer, out hPrinter, IntPtr.Zero)) {
        try {
          int size = DocumentProperties(IntPtr.Zero, hPrinter, printer, IntPtr.Zero, IntPtr.Zero, 0);
          if(size >= 100) {
            devMode = Marshal.AllocHGlobal(size);
            if(DocumentProperties(IntPtr.Zero, hPrinter, printer, devMode, IntPtr.Zero, 2) > 0) {
              uint fields = (uint)Marshal.ReadInt32(devMode, 72);
              fields |= 0x00000001u | 0x00000002u | 0x00000004u | 0x00000008u; // ORIENTATION | PAPERSIZE | PAPERLENGTH | PAPERWIDTH
              Marshal.WriteInt32(devMode, 72, unchecked((int)fields));
              Marshal.WriteInt16(devMode, 76, (short)(widthInches > heightInches ? 2 : 1));
              Marshal.WriteInt16(devMode, 78, 256); // DMPAPER_USER
              Marshal.WriteInt16(devMode, 80, (short)Math.Max(100, Math.Min(30000, Math.Round(heightInches * 254.0))));
              Marshal.WriteInt16(devMode, 82, (short)Math.Max(100, Math.Min(30000, Math.Round(widthInches * 254.0))));
              if(DocumentProperties(IntPtr.Zero, hPrinter, printer, devMode, devMode, 10) < 0) {
                Marshal.FreeHGlobal(devMode);
                devMode = IntPtr.Zero;
              }
            } else {
              Marshal.FreeHGlobal(devMode);
              devMode = IntPtr.Zero;
            }
          }
        } finally { ClosePrinter(hPrinter); hPrinter = IntPtr.Zero; }
      }
      hdc = CreateDC("WINSPOOL", printer, null, devMode);
      if(hdc == IntPtr.Zero && devMode != IntPtr.Zero) {
        hdc = CreateDC("WINSPOOL", printer, null, IntPtr.Zero);
      }
      if(hdc == IntPtr.Zero) { result.errorCode = Marshal.GetLastWin32Error(); return result; }
      using (var ms = new MemoryStream(imageBytes))
      using (var img = Image.FromStream(ms)) {
        int dpiX = Math.Max(72, GetDeviceCaps(hdc, 88));
        int dpiY = Math.Max(72, GetDeviceCaps(hdc, 90));
        int horzRes = Math.Max(1, GetDeviceCaps(hdc, 8));
        int vertRes = Math.Max(1, GetDeviceCaps(hdc, 10));
        float targetW = widthInches > 0 ? (float)(widthInches * dpiX) : img.Width;
        float targetH = heightInches > 0 ? (float)(heightInches * dpiY) : img.Height;
        float scale = Math.Min(1.0f, Math.Min(horzRes / targetW, vertRes / targetH));
        float drawW = targetW * scale;
        float drawH = targetH * scale;
        var di = new DOCINFOW { cbSize = Marshal.SizeOf(typeof(DOCINFOW)), lpszDocName = document, lpszOutput = null, lpszDatatype = null, fwType = 0 };
        result.started = true;
        result.jobId = StartDoc(hdc, ref di);
        if(result.jobId <= 0) { result.errorCode = Marshal.GetLastWin32Error(); return result; }
        for(int c = 0; c < copies; c++) {
          if(StartPage(hdc) <= 0) { result.errorCode = Marshal.GetLastWin32Error(); AbortDoc(hdc); return result; }
          using (var g = Graphics.FromHdc(hdc)) {
            g.PageUnit = GraphicsUnit.Pixel;
            g.InterpolationMode = InterpolationMode.NearestNeighbor;
            g.PixelOffsetMode = PixelOffsetMode.Half;
            g.SmoothingMode = SmoothingMode.None;
            g.DrawImage(img, 0f, 0f, drawW, drawH);
          }
          if(EndPage(hdc) <= 0) { result.errorCode = Marshal.GetLastWin32Error(); AbortDoc(hdc); return result; }
        }
        if(EndDoc(hdc) <= 0) { result.errorCode = Marshal.GetLastWin32Error(); AbortDoc(hdc); return result; }
        result.success = true;
        return result;
      }
    } finally {
      if(hdc != IntPtr.Zero) DeleteDC(hdc);
      if(devMode != IntPtr.Zero) Marshal.FreeHGlobal(devMode);
    }
  }
}
'@
  $bytes=[Convert]::FromBase64String([string]$request.imageBase64)
  $result=[ShipSimpleGdiPrinter]::PrintImage([string]$request.printerName,[string]$request.documentName,$bytes,[double]$request.widthInches,[double]$request.heightInches,[int]$request.copies)
  [Console]::Out.Write((ConvertTo-Json -InputObject $result -Compress))
} catch { [Console]::Error.Write('Printer GDI helper failed'); exit 1 }
`;

async function windowsRunner({operation, script, input = '', timeoutMs = 20000, maxOutputBytes = 1024 * 1024}) {
  if (process.platform !== 'win32') throw new PrintError('WINDOWS_REQUIRED', 'Direct Windows printing requires Windows.', {status: 503});
  return new Promise((resolve, reject) => {
    const systemDirectory = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0');
    let launched = false, size = 0;
    const chunks = [];
    const child = spawn(path.join(systemDirectory, 'powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', '[Console]::InputEncoding=[Text.Encoding]::UTF8; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); ' + script], {windowsHide: true, env: {...process.env, PSModulePath: path.join(systemDirectory, 'Modules')}, stdio: ['pipe', 'pipe', 'pipe']});
    const isPrintOp = operation === 'print' || operation === 'print-gdi' || operation === 'print-raw';
    const failure = () => new PrintError('PRINTER_HELPER_FAILED', isPrintOp ? 'The printer response could not be confirmed. Check the Windows print queue and the printer before choosing Reprint.' : 'Windows could not list installed printers. Check that the Windows print service is available.', {needsManualCheck: isPrintOp && launched, status: 503});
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
  const classified = classifyPrinter({...raw, name, driverName, portName});
  return {
    name,
    driverName,
    portName,
    status: safeText(String(raw.status ?? 'unknown'), 80),
    dpi: classified.dpi,
    effectiveDpi: classified.effectiveDpi,
    reportedDpi: classified.reportedDpi,
    isZebra: classified.isZebra,
    isStar: classified.isStar,
    isEpson: classified.isEpson,
    isVirtual: classified.isVirtual,
    model: classified.model,
    vendor: classified.vendor,
    vendorName: classified.vendorName,
    category: classified.category,
    supportsZpl: classified.supportsZpl,
    labelProtocol: classified.labelProtocol,
    protocolLabel: classified.protocolLabel,
    receiptProtocol: classified.receiptProtocol,
    receiptProtocolLabel: classified.receiptProtocolLabel,
    receiptPaperWidth: classified.receiptPaperWidth,
    drawerProtocol: classified.drawerProtocol,
    labelUsable: classified.labelUsable,
    labelReason: classified.labelReason,
    receiptUsable: classified.receiptUsable,
  };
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
  if (typeof dataBase64 !== 'string' || dataBase64.length > Math.ceil(MAX_ZPL_BYTES / 3) * 4 || dataBase64.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(dataBase64)) throw new PrintError('INVALID_LABEL', 'This carrier label is not supported for direct thermal printing.');
  const data = Buffer.from(dataBase64, 'base64');
  if (!data.length || data.length > MAX_ZPL_BYTES || data.toString('base64') !== dataBase64) throw new PrintError('INVALID_LABEL', 'This carrier label is not supported for direct thermal printing.');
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

export function validateLabelImageBase64(imageBase64) {
  if (typeof imageBase64 !== 'string' || !imageBase64.length || imageBase64.length > Math.ceil(MAX_IMAGE_LABEL_BYTES / 3) * 4 || imageBase64.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(imageBase64)) {
    throw new PrintError('INVALID_LABEL', 'The carrier label image is invalid or too large.');
  }
  const bytes = Buffer.from(imageBase64, 'base64');
  if (!bytes.length || bytes.length > MAX_IMAGE_LABEL_BYTES || bytes.toString('base64') !== imageBase64) {
    throw new PrintError('INVALID_LABEL', 'The carrier label image is incomplete.');
  }
  const isPng = bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isGif = bytes.length >= 20 && ['GIF87a', 'GIF89a'].includes(bytes.toString('ascii', 0, 6));
  if (!isPng && !isGif) {
    throw new PrintError('INVALID_LABEL', 'Only verified PNG or GIF carrier label images are accepted for direct printing.');
  }
  return bytes;
}

function parseSpoolResult(rawText) {
  let result;
  try {
    result = JSON.parse(rawText);
  } catch {
    throw new PrintError('PRINT_UNCONFIRMED', 'The print response was interrupted. Check the Windows queue and physical label before choosing Reprint.', {needsManualCheck: true, status: 503});
  }
  if (!result || typeof result.success !== 'boolean' || typeof result.started !== 'boolean' || !Number.isSafeInteger(result.jobId) || result.jobId < 0 || (result.success && !result.started)) {
    throw new PrintError('PRINT_UNCONFIRMED', 'The print response was incomplete. Check the Windows print queue and physical label before choosing Reprint.', {needsManualCheck: true, status: 503});
  }
  const windowsJobId = Number.isSafeInteger(result?.jobId) && result.jobId > 0 ? result.jobId : null;
  if (result?.success !== true || !windowsJobId) {
    throw new PrintError(
      result?.started ? 'PRINT_UNCONFIRMED' : 'PRINTER_OPEN_FAILED',
      result?.started
        ? 'The label may have reached the printer. Check the Windows print queue and physical label before choosing Reprint.'
        : 'Windows could not open the selected printer. Check its connection and print queue.',
      {needsManualCheck: !!result?.started, windowsJobId, status: 503}
    );
  }
  return {status: 'queued', windowsJobId};
}

function checkExpectedPrinterIdentity(printer, expectedPrinter) {
  if (expectedPrinter === undefined) return;
  if (!expectedPrinter || ['name', 'driverName', 'portName', 'isZebra', 'model'].some(key => printer[key] !== expectedPrinter[key])) {
    throw new PrintError('PRINTER_IDENTITY_CHANGED', 'This register’s selected printer or connection changed. Check its setup before printing this saved label.', {status: 409, needsManualCheck: false});
  }
  // For ZPL printers, exact DPI identity must remain unchanged; for GDI/raster printers, compare effectiveDpi when explicit dpi is absent.
  if (expectedPrinter.dpi !== undefined && printer.dpi !== expectedPrinter.dpi) {
    const gdiCompatible = printer.labelProtocol !== 'zpl' && printer.dpi === null && expectedPrinter.dpi === printer.effectiveDpi;
    if (!gdiCompatible) {
      throw new PrintError('PRINTER_IDENTITY_CHANGED', 'This register’s selected printer or connection changed. Check its setup before printing this saved label.', {status: 409, needsManualCheck: false});
    }
  }
}

function checkSyncAuth(assertCurrent) {
  if (assertCurrent === undefined) return;
  if (typeof assertCurrent !== 'function') {
    throw new PrintError('PRINT_AUTHORIZATION_REQUIRED', 'The saved payment and operator must be checked immediately before printing.');
  }
  const current = assertCurrent();
  if (current && typeof current.then === 'function') {
    Promise.resolve(current).catch(() => {});
    throw new PrintError('PRINT_AUTHORIZATION_REQUIRED', 'The final print check must finish before postage enters the Windows queue.');
  }
}

/**
 * Direct Win32 GDI image printing to ANY installed Windows printer (Star, Epson, Rollo, DYMO, Brother,
 * MUNBYN, HP/Canon laser, etc.) with exact physical inch sizing and NearestNeighbor crisp barcodes.
 */
export async function printImageToWindowsPrinter(
  {printerName, imageBase64, documentName = 'ToughShip label', widthInches = 4, heightInches = 6, copies = 1},
  {runner = windowsRunner, assertCurrent, verifyInstalled = true} = {}
) {
  if (typeof printerName !== 'string' || printerName !== safeText(printerName) || !printerName.trim()) {
    throw new PrintError('INVALID_PRINTER', 'Choose an installed Windows printer first.');
  }
  if (typeof documentName !== 'string' || documentName !== safeText(documentName, 120) || !documentName.trim()) {
    throw new PrintError('INVALID_DOCUMENT_NAME', 'The print document name is invalid.');
  }
  if (!Number.isFinite(widthInches) || widthInches <= 0 || widthInches > 24 || !Number.isFinite(heightInches) || heightInches <= 0 || heightInches > 48) {
    throw new PrintError('INVALID_LABEL', 'The physical label or receipt size is out of safe bounds.');
  }
  if (!Number.isSafeInteger(copies) || copies < 1 || copies > 100) {
    throw new PrintError('INVALID_RETAIL_QUANTITY', 'Choose a whole number from 1 to 100 copies.');
  }
  validateLabelImageBase64(imageBase64);
  if (verifyInstalled) {
    const printers = await listPrinters({runner});
    const printer = printers.find(item => item.name === printerName);
    if (!printer || printer.isVirtual) {
      throw new PrintError('PRINTER_NOT_FOUND', 'That physical Windows printer is not currently installed. Refresh printers and choose an active queue.', {status: 409});
    }
  }
  checkSyncAuth(assertCurrent);
  let rawOut;
  try {
    rawOut = await runner({
      operation: 'print-gdi',
      script: GDI_IMAGE_PRINT_SCRIPT,
      input: JSON.stringify({printerName, imageBase64, documentName, widthInches, heightInches, copies}),
      timeoutMs: 30000,
      maxOutputBytes: 8192,
    });
  } catch (error) {
    if (error instanceof PrintError) throw error;
    throw new PrintError('PRINT_UNCONFIRMED', 'The print response was interrupted. Check the Windows queue and physical printer before retrying.', {needsManualCheck: true, status: 503});
  }
  return {...parseSpoolResult(rawOut), printerName, protocol: 'windows-gdi'};
}

/**
 * Universal Label Printing Entrypoint (exported as both `printZpl` for full backwards compatibility and `printLabel`).
 * - Zebra & ZPL-emulation queues -> sends exact unchanged raw ZPL via Win32 RAW spooler.
 * - Star, Epson, Rollo, DYMO, Brother, MUNBYN & generic Windows queues -> prints carrier PNGs directly or
 *   renders ToughShip ZPL templates (`^GFA`, `^GB`, `^A0N`, `^BCN`) losslessly via Windows GDI, Star Raster,
 *   ESC/POS Raster (`GS v 0`), or TSPL2!
 */
export async function printZpl(
  {
    printerName,
    dataBase64,
    imageBase64,
    labelFormat = 'ZPL',
    documentName = 'ShipSimple shipping label',
    widthInches = 4,
    heightInches = 6,
  },
  {runner = windowsRunner, assertCurrent, expectedDpi, expectedPrinter, retailQuantity, labelProtocol} = {}
) {
  if (typeof printerName !== 'string' || printerName !== safeText(printerName) || !printerName.trim()) {
    throw new PrintError('INVALID_PRINTER', 'Choose an installed label printer in Store setup.');
  }
  if (typeof documentName !== 'string' || documentName !== safeText(documentName, 120) || !documentName.trim()) {
    throw new PrintError('INVALID_DOCUMENT_NAME', 'The print document name is invalid.');
  }
  if (expectedDpi !== undefined && ![203, 300].includes(expectedDpi)) {
    throw new PrintError('INVALID_DPI', 'Use the saved label’s confirmed 203 or 300 dpi resolution.');
  }
  if (retailQuantity !== undefined && (!Number.isSafeInteger(retailQuantity) || retailQuantity < 1 || retailQuantity > 100)) {
    throw new PrintError('INVALID_RETAIL_QUANTITY', 'Choose a whole number from 1 to 100 retail stickers.');
  }

  const isImageInput = Boolean(imageBase64) || labelFormat === 'PNG' || labelFormat === 'GIF';
  let zplBytes = null;
  let imageBytes = null;
  if (isImageInput) {
    imageBytes = validateLabelImageBase64(imageBase64 || dataBase64);
  } else {
    zplBytes = validateZpl(dataBase64, {retailQuantity});
  }

  const printers = await listPrinters({runner});
  const printer = printers.find(item => item.name === printerName);
  if (!printer || !printer.labelUsable) {
    throw new PrintError(
      'PRINTER_NOT_READY',
      printer?.labelReason
        ? `${printer.labelReason}. Check your label printer setup before printing.`
        : 'Select an installed physical label printer (Zebra, Star, Epson, Rollo, DYMO, Brother, or Windows label queue) before printing.'
    );
  }

  const protocol = resolveLabelProtocol(labelProtocol, printer);

  // Strict DPI check for ZPL queues; GDI/raster printers scale cleanly by physical inches.
  if (protocol === 'zpl') {
    if (![203, 300].includes(printer.dpi)) {
      throw new PrintError('PRINTER_NOT_READY', 'Confirm this ZPL printer’s 203 or 300 dpi driver resolution before printing.');
    }
    if (expectedDpi !== undefined && printer.dpi !== expectedDpi) {
      throw new PrintError('PRINTER_DPI_CHANGED', 'The ZPL driver resolution changed. Check its setup before printing this saved label.', {status: 409, needsManualCheck: false});
    }
  } else if (expectedDpi !== undefined && printer.dpi !== null && printer.dpi !== expectedDpi && printer.isZebra) {
    throw new PrintError('PRINTER_DPI_CHANGED', 'The printer driver resolution changed. Check its setup before printing this saved label.', {status: 409, needsManualCheck: false});
  }

  checkExpectedPrinterIdentity(printer, expectedPrinter);
  checkSyncAuth(assertCurrent);

  // Path 1: Native RAW ZPL (Zebra & ZPL-emulation Epson/Star/TSC/Bixolon/Honeywell/SATO/Citizen queues)
  if (protocol === 'zpl') {
    if (isImageInput) {
      throw new PrintError('INVALID_LABEL', 'This ZPL queue requires a ZPL label payload.');
    }
    let rawOut;
    try {
      rawOut = await runner({operation: 'print', script: PRINT_SCRIPT, input: JSON.stringify({printerName, dataBase64, documentName}), timeoutMs: 30000, maxOutputBytes: 8192});
    } catch (error) {
      if (error instanceof PrintError) throw error;
      throw new PrintError('PRINT_UNCONFIRMED', 'The print response was interrupted. Check the Windows queue and physical label before choosing Reprint.', {needsManualCheck: true, status: 503});
    }
    return parseSpoolResult(rawOut);
  }

  // Path 2: Non-ZPL printers (Star, Epson ColorWorks/TM-L90/TM-L100, Rollo, DYMO, Brother, MUNBYN, generic Windows)
  const targetDpi = expectedDpi || printer.dpi || printer.effectiveDpi || 203;
  const copies = retailQuantity ?? 1;

  // Path 2A: Windows Driver (GDI) — crisp 1:1 physical inches on ANY Windows printer!
  if (protocol === 'windows-gdi') {
    let pngBase64;
    let physW = widthInches;
    let physH = heightInches;
    let printCopies = copies;
    if (isImageInput) {
      // Carrier-native PNG prints directly with zero re-encoding; GIF is decoded to lossless 1-bit PNG.
      const isPng = imageBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      if (isPng) {
        pngBase64 = imageBytes.toString('base64');
      } else {
        try {
          const bmp = decodeImageToMonochromeBitmap(imageBytes, {targetDpi});
          pngBase64 = encodeMonochromePng(bmp).toString('base64');
        } catch (err) {
          throw new PrintError(err?.code || 'INVALID_LABEL', err?.message || 'Could not prepare this label image for Windows printing.');
        }
      }
    } else {
      try {
        const bmp = renderZplToBitmap(zplBytes, {dpi: targetDpi});
        pngBase64 = encodeMonochromePng(bmp).toString('base64');
        physW = bmp.widthInches;
        physH = bmp.heightInches;
        printCopies = retailQuantity ?? bmp.copies ?? 1;
      } catch (err) {
        throw new PrintError(
          err instanceof LabelRasterError ? err.code : 'ZPL_CONVERSION_UNSUPPORTED',
          err?.message || 'This ZPL label could not be converted for a non-ZPL printer.'
        );
      }
    }
    let rawOut;
    try {
      rawOut = await runner({
        operation: 'print-gdi',
        script: GDI_IMAGE_PRINT_SCRIPT,
        input: JSON.stringify({printerName, imageBase64: pngBase64, documentName, widthInches: physW, heightInches: physH, copies: printCopies}),
        timeoutMs: 30000,
        maxOutputBytes: 8192,
      });
    } catch (error) {
      if (error instanceof PrintError) throw error;
      throw new PrintError('PRINT_UNCONFIRMED', 'The print response was interrupted. Check the Windows queue and physical label before choosing Reprint.', {needsManualCheck: true, status: 503});
    }
    return parseSpoolResult(rawOut);
  }

  // Path 2B: Raw thermal raster protocols (Star Raster, ESC/POS Raster GS v 0, TSPL2)
  let bitmapInfo;
  try {
    if (isImageInput) {
      bitmapInfo = decodeImageToMonochromeBitmap(imageBytes, {targetDpi});
      bitmapInfo.copies = copies;
    } else {
      bitmapInfo = renderZplToBitmap(zplBytes, {dpi: targetDpi});
      if (retailQuantity !== undefined) bitmapInfo.copies = retailQuantity;
    }
  } catch (err) {
    throw new PrintError(
      err instanceof LabelRasterError ? err.code : 'LABEL_RASTER_FAILED',
      err?.message || 'Could not convert this label into thermal raster data.'
    );
  }

  let rawBuffer;
  if (protocol === 'star-raster') {
    rawBuffer = encodeStarRaster(bitmapInfo, {mode: 'label', cut: false});
  } else if (protocol === 'escpos-raster') {
    rawBuffer = encodeEscPosRaster(bitmapInfo, {mode: 'label', cut: false});
  } else if (protocol === 'tspl') {
    rawBuffer = encodeTsplBitmap(bitmapInfo);
  } else {
    throw new PrintError('UNSUPPORTED_PROTOCOL', `Unsupported label protocol: ${protocol}`);
  }

  let rawOut;
  try {
    rawOut = await runner({
      operation: 'print',
      script: PRINT_SCRIPT,
      input: JSON.stringify({printerName, dataBase64: rawBuffer.toString('base64'), documentName}),
      timeoutMs: 30000,
      maxOutputBytes: 8192,
    });
  } catch (error) {
    if (error instanceof PrintError) throw error;
    throw new PrintError('PRINT_UNCONFIRMED', 'The print response was interrupted. Check the Windows queue and physical label before choosing Reprint.', {needsManualCheck: true, status: 503});
  }
  return parseSpoolResult(rawOut);
}

export const printLabel = printZpl;

export function createTestLabel({dpi = 203} = {}) {
  if (![203, 300].includes(dpi)) throw new PrintError('INVALID_DPI', 'Choose the printer’s confirmed 203 or 300 dpi resolution.');
  const unit = value => Math.round(value * dpi), font = unit(0.17);
  const zpl = `^XA\n^PW${unit(4)}\n^LL${unit(6)}\n^LH0,0\n^FO${unit(0.2)},${unit(0.2)}^GB${unit(3.6)},${unit(5.6)},${unit(0.015)}^FS\n^FO${unit(0.4)},${unit(0.6)}^A0N,${font},${font}^FDSHIPSIMPLE PRINTER TEST^FS\n^FO${unit(0.4)},${unit(1.2)}^A0N,${font},${font}^FDTEST ONLY - NOT POSTAGE^FS\n^FO${unit(0.4)},${unit(2)}^A0N,${font},${font}^FD4 x 6 inches / ${dpi} dpi^FS\n^FO${unit(0.4)},${unit(2.6)}^A0N,${font},${font}^FDCheck border, size and clarity.^FS\n^FO${unit(0.4)},${unit(3.2)}^A0N,${font},${font}^FDNo carrier shipment purchased.^FS\n^PQ1\n^XZ`;
  return Buffer.from(zpl, 'ascii').toString('base64');
}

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
  if (!buf.length || buf.length > MAX_RAW_PRINTER_BYTES) {
    throw new PrintError('INVALID_RAW_PAYLOAD', 'The raw printer payload exceeds the 2 MB safety limit.');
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
