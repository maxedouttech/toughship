import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {assertTestNativeEffect,isIsolatedTestProcess,testChildEnvironment,testNodeArguments} from '../lib/test-storage-scope.mjs';

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const address = 'http://127.0.0.1:4173';
import {APP_VERSION} from '../lib/app-version.mjs';

export function probeServer({port = 4173, timeoutMs = 1000} = {}) {
  return new Promise(resolve => {
    let settled = false;
    const finish = value => {if (!settled) {settled = true; resolve(value);}};
    const req = http.get({hostname: '127.0.0.1', port, path: '/api/health', timeout: timeoutMs, agent: false}, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => {body += chunk; if (body.length > 4096) {req.destroy(); finish('occupied');}});
      res.on('end', () => {
        try {
          const value = JSON.parse(body);
          const ours=res.statusCode===200&&value.app==='shipsimple'&&value.protocol===2&&value.status==='ok';
          finish(res.statusCode===200&&value.app==='shipsimple'&&value.protocol===2&&value.status==='maintenance'?'maintenance':ours?(value.version===APP_VERSION?'ready':'outdated'):'occupied');
        } catch {finish('occupied');}
      });
      res.on('error', () => finish('occupied'));
    });
    req.on('timeout', () => {req.destroy(); finish('occupied');});
    req.on('error', error => finish(error.code === 'ECONNREFUSED' ? 'closed' : 'occupied'));
  });
}

function powershell(script, input) {
  return new Promise((resolve, reject) => {
    const systemDirectory = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0');
    const child = spawn(path.join(systemDirectory, 'powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', '[Console]::InputEncoding=[Text.Encoding]::UTF8; ' + script], {windowsHide: true, env: {...process.env, PSModulePath: path.join(systemDirectory, 'Modules')}, stdio: ['pipe', 'ignore', 'ignore']});
    child.on('error', reject);
    child.on('exit', code => code === 0 ? resolve() : reject(new Error('Windows could not complete this step.')));
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

async function showMessage(message, isError = false) {
  if (process.platform !== 'win32') {console.error(message); return;}
  const script = `Add-Type -AssemblyName PresentationFramework; $message=[Console]::In.ReadToEnd(); [System.Windows.MessageBox]::Show($message,'ToughShip','OK','${isError ? 'Error' : 'Information'}') | Out-Null`;
  await powershell(script, message).catch(() => console.error(message));
}

export async function createDesktopShortcut() {
  assertTestNativeEffect('desktop-shortcut');
  if (process.platform !== 'win32') throw new Error('The desktop shortcut is available on Windows 11.');
  const script = "$ErrorActionPreference='Stop'; try { $root=[Console]::In.ReadToEnd(); $desktop=[Environment]::GetFolderPath('Desktop'); $shell=New-Object -ComObject WScript.Shell; $shortcut=$shell.CreateShortcut([IO.Path]::Combine($desktop,'ToughShip.lnk')); $trayExe=[IO.Path]::Combine($root,'ToughShip.exe'); if(-not (Test-Path -LiteralPath $trayExe)){ $trayExe=[IO.Path]::Combine($root,'windows','ToughShip.exe') }; if(Test-Path -LiteralPath $trayExe){ $shortcut.TargetPath=$trayExe; $shortcut.Arguments=''; $shortcut.WindowStyle=1 } else { $shortcut.TargetPath=$env:ComSpec; $quote=[string][char]34; $start=[IO.Path]::Combine($root,'Start ToughShip.cmd'); $shortcut.Arguments='/c '+$quote+$quote+$start+$quote+$quote; $shortcut.WindowStyle=7 }; $shortcut.WorkingDirectory=$root; $shortcut.Description='Open the ToughShip shipping counter on this computer'; $shortcut.Save() } catch { exit 1 }";
  await powershell(script, root);
  await showMessage('The ToughShip shortcut is ready on your desktop. Double-click it to open the shipping counter. Keep the ToughShip folder in its current location.');
}

export async function launch({openBrowser = true} = {}) {
  // A test must not probe, adopt or open the already-running real register.
  // Actual test app servers are started by guarded fixtures with owned ports.
  assertTestNativeEffect('desktop-launcher');
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('ToughShip needs its included Windows runtime or Node.js 22 or later. Please extract the complete ToughShip download and try again.');
  const initial = await probeServer();
  if(initial==='maintenance')throw new Error('ToughShip is protected while its store update is paused. Keep this PC on and connected, then continue App updates on the controlling register. Do not set up an independent store.');
  if (initial === 'outdated') throw new Error('Another ToughShip version is still running. Finish any current shipment, restart Windows, then open this version of Start ToughShip. Your saved settings and shipments stay on this Windows account.');
  if (initial === 'occupied') throw new Error('Another program is using ToughShip’s local address (port 4173). Close that program or ask your administrator for help. ToughShip has not changed or stopped it.');
  if (initial !== 'ready') {
    const args=[path.join(root,'server.mjs')],isolated=isIsolatedTestProcess();
    const child = spawn(process.execPath, isolated?testNodeArguments(args):args, {cwd: root,...(isolated?{env:testChildEnvironment()}:{}), windowsHide: true, detached: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc']});
    let startError;
    let exited = false;
    child.on('error', () => {startError = 'Windows could not start ToughShip. Extract the complete download to a normal folder and try again.';});
    child.on('message', value => {if (value?.type === 'shipsimple-start-error' && typeof value.message === 'string') startError = value.message.slice(0, 700);});
    child.on('exit', () => {exited = true;});
    const deadline = Date.now() + 45000;
    let ready = false;
    while (Date.now() < deadline) {
      if (await probeServer({timeoutMs: 700}) === 'ready') {ready = true; break;}
      if (startError || exited) break;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    if (child.connected) child.disconnect();
    child.unref();
    if (!ready) throw new Error(startError || 'ToughShip could not open within 45 seconds. Wait a moment and try opening it again. If this continues, ask the person who set it up to check Windows secure storage and port 4173.');
  }
  if (openBrowser) {
    const browser = spawn(process.platform === 'win32' ? 'explorer.exe' : 'xdg-open', [address], {windowsHide: true, detached: true, stdio: 'ignore'});
    browser.on('error', () => showMessage(`ToughShip is ready. Open your browser and go to ${address}`));
    browser.unref();
  }
  return address;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.env.SHIPSIMPLE_CREATE_SHORTCUT === '1') await createDesktopShortcut();
    else await launch();
  } catch (error) {await showMessage(error.message, true); process.exitCode = 1;}
}
