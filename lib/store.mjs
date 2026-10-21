import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir, readFile, open, rename, unlink} from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_SETTINGS = Object.freeze({
  businessName: '',
  origin: {streetLines: [], city: '', state: '', postalCode: '', countryCode: 'US', timeZone: 'America/Los_Angeles'},
  pickupMethod: 'dropoff', markupPercent: '20', flatFee: '0.00', configured: false,
});

function initialData() {
  return {settings: structuredClone(DEFAULT_SETTINGS), carriers: {}, managerPinHash: null,
    managerAuth: {failedAttempts: 0, lockedUntil: 0}};
}

function runPowerShell(script, input, {maxOutputBytes = 1024 * 1024} = {}) {
  return new Promise((resolve, reject) => {
    const systemDirectory = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0');
    const child = spawn(path.join(systemDirectory, 'powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', '[Console]::InputEncoding=[Text.Encoding]::UTF8; ' + script],
      {windowsHide: true, env: {...process.env, PSModulePath: path.join(systemDirectory, 'Modules')}, stdio: ['pipe', 'pipe', 'pipe']});
    const chunks = [];
    let size = 0;
    const timer = setTimeout(() => { child.kill(); reject(new Error('Windows secure storage timed out. Please try again.')); }, 15000);
    child.stdout.on('data', data => {size += data.length; if (size > maxOutputBytes) child.kill(); else chunks.push(data);});
    // Never forward PowerShell diagnostics: they may contain values supplied to Windows secure storage.
    child.stderr.resume();
    child.on('error', () => {clearTimeout(timer); reject(new Error('Windows secure storage could not start.'));});
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0 || size > maxOutputBytes) reject(new Error('Windows could not protect the ShipSimple settings for this user.'));
      else resolve(Buffer.concat(chunks).toString('utf8').trim());
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

export function createWindowsCipher({maxBytes = 1024 * 1024} = {}) {
  if (process.platform !== 'win32') throw new Error('Persistent credential storage requires Windows. Supply an explicit test cipher for tests.');
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1024 || maxBytes > 16 * 1024 * 1024) throw new Error('Secure storage has an invalid size limit.');
  const options = {maxOutputBytes: Math.min(32 * 1024 * 1024, Math.ceil(maxBytes * 4 / 3) + 65536)};
  const prefix = "$ErrorActionPreference='Stop'; try { Add-Type -AssemblyName System.Security; $inputValue=[Console]::In.ReadToEnd(); $bytes=[Convert]::FromBase64String($inputValue); $entropy=[Text.Encoding]::UTF8.GetBytes('ShipSimple.local.credentials.v1');";
  return {
    id: 'windows-dpapi-current-user-v1',
    async encrypt(plaintext) {
      if (typeof plaintext !== 'string' || Buffer.byteLength(plaintext, 'utf8') > maxBytes) throw new Error('Protected data is too large.');
      return runPowerShell(prefix + "$protected=[Security.Cryptography.ProtectedData]::Protect($bytes,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($protected)) } catch { [Console]::Error.Write('Secure storage failed'); exit 1 }", Buffer.from(plaintext, 'utf8').toString('base64'), options);
    },
    async decrypt(ciphertext) {
      if (typeof ciphertext !== 'string' || ciphertext.length > options.maxOutputBytes) throw new Error('Protected data is too large.');
      const result = await runPowerShell(prefix + "$clear=[Security.Cryptography.ProtectedData]::Unprotect($bytes,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($clear)) } catch { [Console]::Error.Write('Secure storage failed'); exit 1 }", ciphertext, options);
      const bytes = Buffer.from(result, 'base64');
      if (bytes.length > maxBytes) throw new Error('Protected data is too large.');
      return bytes.toString('utf8');
    },
  };
}

export async function restrictWindowsDirectory(directory) {
  if (process.platform !== 'win32') return;
  const script = "$ErrorActionPreference='Stop'; try { $directory=[Console]::In.ReadToEnd(); $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User; $acl=New-Object Security.AccessControl.DirectorySecurity; $acl.SetOwner($sid); $acl.SetAccessRuleProtection($true,$false); $inherit=[Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'; $rule=New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl',$inherit,[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow); $acl.AddAccessRule($rule); [IO.Directory]::SetAccessControl($directory,$acl) } catch { [Console]::Error.Write('Secure storage permissions failed'); exit 1 }";
  await runPowerShell(script, directory);
}

export async function createStore({directory, cipher, restrictPermissions = true} = {}) {
  if (!directory) {
    if (!process.env.LOCALAPPDATA) throw new Error('Windows local application data is unavailable.');
    directory = path.join(process.env.LOCALAPPDATA, 'ShipSimple');
  }
  directory = path.resolve(directory);
  cipher ??= createWindowsCipher();
  if (!cipher.id || typeof cipher.encrypt !== 'function' || typeof cipher.decrypt !== 'function') throw new Error('An explicit secure storage cipher is required.');
  await mkdir(directory, {recursive: true, mode: 0o700});
  if (restrictPermissions) await restrictWindowsDirectory(directory);
  const filename = path.join(directory, 'settings.protected.json');
  let data = initialData();
  try {
    const envelope = JSON.parse(await readFile(filename, 'utf8'));
    if (envelope.format !== 'shipsimple-secure-store-v1' || envelope.cipher !== cipher.id || typeof envelope.ciphertext !== 'string') throw new Error('Unsupported storage format');
    const loaded = JSON.parse(await cipher.decrypt(envelope.ciphertext));
    if (!loaded || typeof loaded !== 'object' || !loaded.settings || !loaded.carriers) throw new Error('Invalid settings');
    data = {...initialData(), ...loaded};
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('ShipSimple could not open its protected settings. Sign in with the Windows account that set up this store. Your settings have not been replaced.');
  }
  let queue = Promise.resolve();
  return {
    directory,
    read() {return structuredClone(data);},
    update(mutator) {
      const operation = queue.then(async () => {
        const next = structuredClone(data);
        const result = await mutator(next);
        const value = result === undefined ? next : result;
        const ciphertext = await cipher.encrypt(JSON.stringify(value));
        const temp = path.join(directory, `.settings-${randomUUID()}.tmp`);
        let file;
        try {
          file=await open(temp,'wx',0o600);
          await file.writeFile(JSON.stringify({format: 'shipsimple-secure-store-v1', cipher: cipher.id, ciphertext}),'utf8');
          await file.sync();await file.close();file=null;
          await rename(temp, filename);
        } finally {await file?.close().catch(()=>{});await unlink(temp).catch(() => {});}
        data = structuredClone(value);
        return structuredClone(data);
      });
      queue = operation.catch(() => {});
      return operation;
    },
  };
}

// No disk persistence. Intended for tests and explicitly selected preview mode only.
export function createMemoryStore(initial = {}) {
  let data = {...initialData(), ...structuredClone(initial)};
  let queue = Promise.resolve();
  return {
    read() {return structuredClone(data);},
    update(mutator) {
      const operation = queue.then(async () => {
        const next = structuredClone(data);
        const result = await mutator(next);
        data = structuredClone(result === undefined ? next : result);
        return structuredClone(data);
      });
      queue = operation.catch(() => {});
      return operation;
    },
  };
}
