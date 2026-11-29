import {validateCounterWorkspaceLayouts} from './counter-workspace-layouts.mjs';
import {createAccountingSourceTracker,createAccountingPublicationGuard,accountingSettingsFacts} from './accounting-source-guard.mjs';
import {resolveStorageTarget} from './storage-target.mjs';
import {assertTestNativeEffect} from './test-storage-scope.mjs';
import {validateDirectoryIdentity,assertOriginalDirectoryProof,ORIGINAL_DIRECTORY_ACL_SCRIPT} from './directory-acl-proof.mjs';
import {validateInventoryMigrationMappings} from './inventory-migration-mappings.mjs';
import {createRecordHistoryStore} from './record-history-store.mjs';
import {assertSettingsCapacity} from './settings-capacity.mjs';
import {assertOwnerAuthorization} from './owner-authorization.mjs';
import {validateOwnerSecurity,ownerCredentialEpoch as epochOfOwner,ownerSecurityHistoryManifests,validateOwnerSecurityAuditRow,validateOwnerSecurityArchiveLinks,validateOwnerSecurityRestoreRow} from './owner-security-format.mjs';
import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,open,unlink,lstat} from './storage-fs.mjs';
import path from 'node:path';
import {createSessionWindowsCipher} from './dpapi-session.mjs';
import {validateSetupGuideSnapshot} from './setup-guide.mjs';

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

export function createWindowsCipher({maxBytes = 1024 * 1024,reuseProcess=true} = {}) {
  if (process.platform !== 'win32') throw new Error('Persistent credential storage requires Windows. Supply an explicit test cipher for tests.');
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1024 || maxBytes > 16 * 1024 * 1024) throw new Error('Secure storage has an invalid size limit.');
  if(reuseProcess)return createSessionWindowsCipher(maxBytes);
  const options = {maxOutputBytes: Math.min(32 * 1024 * 1024, Math.ceil(maxBytes * 4 / 3) + 65536)};
  const prefix = "$ErrorActionPreference='Stop'; try { Add-Type -AssemblyName System.Security; $inputValue=[Console]::In.ReadToEnd(); $bytes=[Convert]::FromBase64String($inputValue); $entropy=[Text.Encoding]::UTF8.GetBytes('ShipSimple.local.credentials.v1');";
  return {
    id: 'windows-dpapi-current-user-v1',
    async encrypt(plaintext) {
      if (typeof plaintext !== 'string' || Buffer.byteLength(plaintext, 'utf8') > maxBytes) throw new Error('Protected data is too large.');
      return runPowerShell(prefix + "$protected=[Security.Cryptography.ProtectedData]::Protect($bytes,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($protected)) } catch { [Console]::Error.Write('Secure storage failed'); exit 1 }", Buffer.from(plaintext, 'utf8').toString('base64'), options);
    },
    async encryptMany(plaintexts) {
      if(!Array.isArray(plaintexts)||plaintexts.length>128||plaintexts.some(value=>typeof value!=='string')||plaintexts.reduce((size,value)=>size+Buffer.byteLength(value,'utf8'),0)>maxBytes)throw new Error('Protected data is too large.');
      if(!plaintexts.length)return [];
      const script="$ErrorActionPreference='Stop'; try { Add-Type -AssemblyName System.Security; $values=ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd()); if($values.Count -gt 128){throw 'Size'}; $entropy=[Text.Encoding]::UTF8.GetBytes('ShipSimple.local.credentials.v1'); $result=New-Object 'System.Collections.Generic.List[string]'; $size=0; foreach($value in $values){if($value -isnot [string]){throw 'Type'}; $bytes=[Convert]::FromBase64String($value); $size+=$bytes.Length; if($size -gt "+maxBytes+"){throw 'Size'}; $protected=[Security.Cryptography.ProtectedData]::Protect($bytes,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser); $result.Add([Convert]::ToBase64String($protected)); [Array]::Clear($bytes,0,$bytes.Length) }; [Console]::Out.Write((ConvertTo-Json -InputObject ($result.ToArray()) -Compress)) } catch { [Console]::Error.Write('Secure storage failed'); exit 1 }";
      const raw=await runPowerShell(script,JSON.stringify(plaintexts.map(value=>Buffer.from(value,'utf8').toString('base64'))),options);let values;
      try{values=JSON.parse(raw);}catch{throw new Error('Windows could not protect the ShipSimple records.');}
      if(!Array.isArray(values)||values.length!==plaintexts.length||values.some(value=>typeof value!=='string'||!value.length||value.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(value))||values.reduce((size,value)=>size+value.length,0)>options.maxOutputBytes)throw new Error('Windows could not protect the ShipSimple records.');
      return values;
    },
    async decrypt(ciphertext) {
      if (typeof ciphertext !== 'string' || ciphertext.length > options.maxOutputBytes) throw new Error('Protected data is too large.');
      const result = await runPowerShell(prefix + "$clear=[Security.Cryptography.ProtectedData]::Unprotect($bytes,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($clear)) } catch { [Console]::Error.Write('Secure storage failed'); exit 1 }", ciphertext, options);
      const bytes = Buffer.from(result, 'base64');
      if (bytes.length > maxBytes) throw new Error('Protected data is too large.');
      return bytes.toString('utf8');
    },
    async decryptMany(ciphertexts) {
      if (!Array.isArray(ciphertexts) || ciphertexts.length > 128 || ciphertexts.some(value => typeof value !== 'string' || value.length%4!==0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) || ciphertexts.reduce((size,value) => size + value.length,0) > options.maxOutputBytes) throw new Error('Protected data is too large.');
      if (!ciphertexts.length) return [];
      // One bounded process uses the same DPAPI scope and entropy as individual
      // records. Values travel only on stdin/stdout, never in command arguments.
      const script = "$ErrorActionPreference='Stop'; try { Add-Type -AssemblyName System.Security; $values=ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd()); if($values.Count -gt 128){throw 'Size'}; $entropy=[Text.Encoding]::UTF8.GetBytes('ShipSimple.local.credentials.v1'); $result=New-Object 'System.Collections.Generic.List[string]'; $size=0; foreach($value in $values){if($value -isnot [string]){throw 'Type'}; $bytes=[Convert]::FromBase64String($value); $clear=[Security.Cryptography.ProtectedData]::Unprotect($bytes,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser); $size+=$clear.Length; if($size -gt " + maxBytes + "){throw 'Size'}; $result.Add([Convert]::ToBase64String($clear)); [Array]::Clear($clear,0,$clear.Length) }; [Console]::Out.Write((ConvertTo-Json -InputObject ($result.ToArray()) -Compress)) } catch { [Console]::Error.Write('Secure storage failed'); exit 1 }";
      const raw = await runPowerShell(script,JSON.stringify(ciphertexts),options);
      let values;
      try { values=JSON.parse(raw); } catch { throw new Error('Windows could not open the protected ShipSimple records.'); }
      if (!Array.isArray(values) || values.length !== ciphertexts.length || values.some(value => typeof value !== 'string' || value.length%4!==0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value))) throw new Error('Windows could not open the protected ShipSimple records.');
      const buffers=values.map(value=>Buffer.from(value,'base64'));
      try {
        if (buffers.reduce((size,value)=>size+value.length,0)>maxBytes) throw new Error('Protected data is too large.');
        return buffers.map(value=>value.toString('utf8'));
      } finally {for(const value of buffers)value.fill(0);}
    },
  };
}

// Keep batches small even when a caller supplies a cipher with a larger limit.
// Injected test ciphers may implement only the original single-record method.
export async function decryptProtectedValues(cipher,ciphertexts,{maxBytes=1024*1024}={}) {
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1024||maxBytes>16*1024*1024)throw new Error('Secure storage has an invalid size limit.');
  const budget=Math.ceil(maxBytes*4/3),maximum=budget+65536,result=[];
  let pending=[],size=0;
  async function flush() {
    if(!pending.length)return;
    let clear;
    if(typeof cipher.decryptMany==='function')clear=await cipher.decryptMany(pending);
    else{clear=[];for(const value of pending)clear.push(await cipher.decrypt(value));}
    if(!Array.isArray(clear)||clear.length!==pending.length||clear.some(value=>typeof value!=='string'||Buffer.byteLength(value)>maxBytes)||typeof cipher.decryptMany==='function'&&clear.reduce((total,value)=>total+Buffer.byteLength(value),0)>maxBytes)throw new Error('Protected records could not be opened.');
    result.push(...clear);pending=[];size=0;
  }
  if(!Array.isArray(ciphertexts))throw new Error('Protected records could not be opened.');
  for(const value of ciphertexts) {
    if(typeof value!=='string'||value.length>maximum)throw new Error('Protected data is too large.');
    if(pending.length>=128||size+value.length>budget)await flush();
    pending.push(value);size+=value.length;
  }
  await flush();return result;
}

export async function encryptProtectedValues(cipher,plaintexts,{maxBytes=1024*1024}={}) {
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1024||maxBytes>16*1024*1024)throw new Error('Secure storage has an invalid size limit.');
  if(!Array.isArray(plaintexts))throw new Error('Protected records could not be saved.');
  const maximum=Math.ceil(maxBytes*4/3)+65536,result=[];let pending=[],size=0;
  async function flush(){
    if(!pending.length)return;let encrypted;
    if(typeof cipher.encryptMany==='function')encrypted=await cipher.encryptMany(pending);else{encrypted=[];for(const value of pending)encrypted.push(await cipher.encrypt(value));}
    if(!Array.isArray(encrypted)||encrypted.length!==pending.length||encrypted.some(value=>typeof value!=='string'||value.length>maximum)||typeof cipher.encryptMany==='function'&&encrypted.reduce((total,value)=>total+value.length,0)>maximum)throw new Error('Protected records could not be saved.');
    result.push(...encrypted);pending=[];size=0;
  }
  for(const value of plaintexts){if(typeof value!=='string')throw new Error('Protected records could not be saved.');const bytes=Buffer.byteLength(value,'utf8');if(bytes>maxBytes)throw new Error('Protected data is too large.');if(pending.length>=128||size+bytes>maxBytes)await flush();pending.push(value);size+=bytes;}
  await flush();return result;
}

export async function restrictWindowsDirectory(directory,{expectedIdentity}={}) {
  const original=expectedIdentity===undefined?null:validateDirectoryIdentity(expectedIdentity);
  if(original)assertOriginalDirectoryProof(directory,original);
  assertTestNativeEffect('storage-acl',{target:directory});
  if (process.platform !== 'win32') return;
  if(original){assertOriginalDirectoryProof(directory,original);await runPowerShell(ORIGINAL_DIRECTORY_ACL_SCRIPT,JSON.stringify({directory,expectedIdentity:original}));assertOriginalDirectoryProof(directory,original);return;}
  const script = "$ErrorActionPreference='Stop'; try { $directory=[Console]::In.ReadToEnd(); $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User; $acl=New-Object Security.AccessControl.DirectorySecurity; $acl.SetOwner($sid); $acl.SetAccessRuleProtection($true,$false); $inherit=[Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'; $rule=New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl',$inherit,[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow); $acl.AddAccessRule($rule); [IO.Directory]::SetAccessControl($directory,$acl) } catch { [Console]::Error.Write('Secure storage permissions failed'); exit 1 }";
  await runPowerShell(script, directory);
}

export async function createStore(options = {}) {
  const {directory}=resolveStorageTarget(options,{name:'createStore',supportsMemory:false});
  let {cipher,restrictPermissions=true,requireExisting=false}=options;
  cipher ??= createWindowsCipher();
  if (!cipher.id || typeof cipher.encrypt !== 'function' || typeof cipher.decrypt !== 'function') throw new Error('An explicit secure storage cipher is required.');
  const missingExisting=()=>Object.assign(new Error('The original protected store is missing. Keep hosting stopped and review recovery; no new store was created.'),{code:'STORE_EXISTING_REQUIRED'});
  if(requireExisting){try{const folder=await lstat(directory),file=await lstat(path.join(directory,'settings.protected.json'));if(!folder.isDirectory()||folder.isSymbolicLink()||!file.isFile()||file.isSymbolicLink())throw missingExisting();}catch{throw missingExisting();}}
  else {try{const folder=await lstat(directory);if(folder.isSymbolicLink()||!folder.isDirectory())throw new Error('The protected store folder is invalid. Keep your original files and review recovery.');}catch(error){if(error.code!=='ENOENT')throw error;}await mkdir(directory, {recursive: true, mode: 0o700});}
  if (restrictPermissions) await restrictWindowsDirectory(directory);
  const filename = path.join(directory, 'settings.protected.json');
  const recordHistory=createRecordHistoryStore({directory,cipher,restrictDirectory:restrictPermissions?restrictWindowsDirectory:async()=>{}});
  let data = initialData();
  try {
    const envelope = JSON.parse(await readFile(filename, 'utf8'));
    if (envelope.format !== 'shipsimple-secure-store-v1' || envelope.cipher !== cipher.id || typeof envelope.ciphertext !== 'string') throw new Error('Unsupported storage format');
    const loaded = JSON.parse(await cipher.decrypt(envelope.ciphertext));
    if (!loaded || typeof loaded !== 'object' || !loaded.settings || !loaded.carriers) throw new Error('Invalid settings');
    validateSetupGuideSnapshot(loaded.setupGuide);validateOwnerSecurity(loaded);validateInventoryMigrationMappings(loaded.inventoryMigrationMappings);validateCounterWorkspaceLayouts(loaded.counterWorkspaceLayouts);assertSettingsCapacity(loaded,loaded);for(const manifest of ownerSecurityHistoryManifests(loaded)){const checked=await recordHistory.read({family:'owner-security',manifest,validateRecord:validateOwnerSecurityAuditRow,force:true});if(manifest===loaded.ownerSecurity?.history)validateOwnerSecurityArchiveLinks(loaded,checked.records);}if(loaded.ownerSecurityRestores?.history){const earlier=await recordHistory.read({family:'owner-security-restores',manifest:loaded.ownerSecurityRestores.history,validateRecord:validateOwnerSecurityRestoreRow,force:true}),ids=new Set();for(const row of [...earlier.records,...loaded.ownerSecurityRestores.records]){if(ids.has(row.id))throw Error('Repeated earlier owner restore');ids.add(row.id);if(row.sourceHistory){const checked=await recordHistory.read({family:'owner-security',manifest:row.sourceHistory,validateRecord:validateOwnerSecurityAuditRow,force:true});validateOwnerSecurityArchiveLinks({ownerSecurity:{audit:row.sourceAudit}},checked.records);}}}
    data = {...initialData(), ...loaded};
  } catch (error) {
    if(requireExisting&&error.code==='ENOENT')throw missingExisting();
    if (error.code !== 'ENOENT') throw new Error('ShipSimple could not open its protected settings. Sign in with the Windows account that set up this store. Your settings have not been replaced.');
  }
  let queue = Promise.resolve();
  const publication=createAccountingPublicationGuard({files:[{filename,maxBytes:4*1024*1024}]}),accounting=createAccountingSourceTracker({checkPublication:publication.assertCurrent}),shippingOverview=createAccountingSourceTracker({checkPublication:publication.assertCurrent});
  return {
    directory,recordHistory,
    captureAccountingReadGuard:accounting.capture,
    captureShippingOverviewReadGuard:shippingOverview.capture,
    read() {return structuredClone(data);},
    ownerCredentialEpoch() {return epochOfOwner(data);},
    update(mutator, {authorizeNow,ownerMaintenanceCheckNow}={}) {
      const finish=accounting.beginWrite(),finishOverview=shippingOverview.beginWrite();
      const operation = queue.then(async () => {let relevant=true,overviewRelevant=true;try{
        const guard=()=>{assertOwnerAuthorization(filename);if(ownerMaintenanceCheckNow!==undefined){if(typeof ownerMaintenanceCheckNow!=='function')throw new TypeError('Owner maintenance needs a current synchronous check.');const checked=ownerMaintenanceCheckNow();if(checked!==true)throw Object.assign(Error('Owner maintenance approval ended.'),{name:'SecurityError',code:'owner_approval_changed',status:401});}if(authorizeNow){const result=authorizeNow();if(result===false||result&&typeof result.then==='function'){result?.catch?.(()=>{});throw Object.assign(Error('Owner approval ended before saving.'),{name:'SecurityError',code:'owner_approval_changed',status:401});}}};guard();
        const next = structuredClone(data);
        const result = await mutator(next);
        const value = result === undefined ? next : result;
        validateSetupGuideSnapshot(value.setupGuide);validateOwnerSecurity(value);validateInventoryMigrationMappings(value.inventoryMigrationMappings);validateCounterWorkspaceLayouts(value.counterWorkspaceLayouts);assertSettingsCapacity(data,value,{ownerMaintenance:typeof ownerMaintenanceCheckNow==='function'});guard();
        const ciphertext = await cipher.encrypt(JSON.stringify(value));
        guard();
        const temp = path.join(directory, `.settings-${randomUUID()}.tmp`);
        let file;
        try {
          file=await open(temp,'wx',0o600);
          await file.writeFile(JSON.stringify({format: 'shipsimple-secure-store-v1', cipher: cipher.id, ciphertext}),'utf8');
          await file.sync();await file.close();file=null;
          await rename(temp, filename,{authorizeNow:guard});
        } finally {await file?.close().catch(()=>{});await unlink(temp).catch(() => {});}
        relevant=accountingSettingsFacts(data)!==accountingSettingsFacts(value);overviewRelevant=JSON.stringify(data.settings)!==JSON.stringify(value.settings);
        data = structuredClone(value);publication.refresh();
        return structuredClone(data);
      }finally{finish(relevant);finishOverview(overviewRelevant);}});
      queue = operation.catch(() => {});
      return operation;
    },
  };
}

// No disk persistence. Intended for tests and explicitly selected preview mode only.
export function createMemoryStore(initial = {}) {
  let data = {...initialData(), ...structuredClone(initial)};
  validateSetupGuideSnapshot(data.setupGuide);validateOwnerSecurity(data);validateInventoryMigrationMappings(data.inventoryMigrationMappings);validateCounterWorkspaceLayouts(data.counterWorkspaceLayouts);
  let queue = Promise.resolve();const recordHistory=createRecordHistoryStore({memory:true}),accounting=createAccountingSourceTracker(),shippingOverview=createAccountingSourceTracker();
  return {recordHistory,
    captureAccountingReadGuard:accounting.capture,
    captureShippingOverviewReadGuard:shippingOverview.capture,
    read() {return structuredClone(data);},
    ownerCredentialEpoch() {return epochOfOwner(data);},
    update(mutator, {authorizeNow,ownerMaintenanceCheckNow}={}) {
      const finish=accounting.beginWrite(),finishOverview=shippingOverview.beginWrite();
      const operation = queue.then(async () => {let relevant=true,overviewRelevant=true;try{
        const guard=()=>{assertOwnerAuthorization();if(ownerMaintenanceCheckNow!==undefined){if(typeof ownerMaintenanceCheckNow!=='function')throw new TypeError('Owner maintenance needs a current synchronous check.');const checked=ownerMaintenanceCheckNow();if(checked!==true)throw Object.assign(Error('Owner maintenance approval ended.'),{name:'SecurityError',code:'owner_approval_changed',status:401});}if(authorizeNow){const result=authorizeNow();if(result===false||result&&typeof result.then==='function'){result?.catch?.(()=>{});throw Object.assign(Error('Owner approval ended before saving.'),{name:'SecurityError',code:'owner_approval_changed',status:401});}}};guard();
        const next = structuredClone(data);
        const result = await mutator(next);
        validateSetupGuideSnapshot((result === undefined ? next : result).setupGuide);validateOwnerSecurity(result === undefined ? next : result);validateInventoryMigrationMappings((result === undefined ? next : result).inventoryMigrationMappings);validateCounterWorkspaceLayouts((result === undefined ? next : result).counterWorkspaceLayouts);assertSettingsCapacity(data,result===undefined?next:result,{ownerMaintenance:typeof ownerMaintenanceCheckNow==='function'});guard();
        const value=result===undefined?next:result;relevant=accountingSettingsFacts(data)!==accountingSettingsFacts(value);overviewRelevant=JSON.stringify(data.settings)!==JSON.stringify(value.settings);
        data = structuredClone(value);
        return structuredClone(data);
      }finally{finish(relevant);finishOverview(overviewRelevant);}});
      queue = operation.catch(() => {});
      return operation;
    },
  };
}
