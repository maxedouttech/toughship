import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const run = promisify(execFile);
const script = fileURLToPath(new URL('../scripts/release/sign-windows-release.ps1', import.meta.url));
const windowsOnly = {skip: process.platform !== 'win32'};

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'toughship-signing-test-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  async function file(relative, contents = 'Synthetic release fixture') {
    const filename = path.join(root, relative);
    await mkdir(path.dirname(filename), {recursive: true});
    await writeFile(filename, contents);
    return filename;
  }
  const invoke = (...args) => run('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-SourceRoot', root, ...args,
  ], {cwd: root, windowsHide: true, env: {
    ...process.env,
    PSModulePath: path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/Modules'),
  }});
  const targets = async (...args) => (await invoke('-ListTargets', ...args)).stdout.trim().split(/\r?\n/);
  return {root, file, invoke, targets};
}

test('current release selects both launcher copies and only the explicitly requested installer', windowsOnly, async t => {
  const {file, targets} = await fixture(t);
  await file('Start ToughShip.cmd');
  const primary = await file('ToughShip.exe');
  const legacy = await file('windows/ShipSimple.exe');
  const installer = await file('custom output/installer with [brackets].exe');
  await file('output/installer/ShipSimple-Setup-old.exe');

  assert.deepEqual(await targets('-AdditionalFiles', 'ToughShip.exe'), [primary, legacy]);
  assert.deepEqual(await targets('-InstallerPath', installer), [installer]);
  await assert.rejects(targets('-InstallerPath', 'missing.exe'), /Release file was not found/);
  await assert.rejects(targets('-AdditionalFiles', 'missing.exe'), /Release file was not found/);
  await rm(primary);
  await assert.rejects(targets(), /Release file was not found/);
});

test('legacy discovery allows one older installer and refuses to choose from several builds', windowsOnly, async t => {
  const {file, targets} = await fixture(t);
  const legacy = await file('windows/ShipSimple.exe');
  assert.deepEqual(await targets(), [legacy]);
  const installer = await file('output/installer/ShipSimple-Setup-a.exe');
  assert.deepEqual(await targets(), [legacy, installer]);
  await file('output/installer/ShipSimple-Setup-b.exe');
  await assert.rejects(targets(), /Several legacy installers/);
  assert.deepEqual(await targets('-InstallerPath', installer), [installer]);
});

test('verify-only returns a failed exit for an unsigned Windows executable without modifying its bytes', windowsOnly, async t => {
  const {root, file, invoke} = await fixture(t);
  const source = await file('unsigned.cs', 'class Program { static void Main() {} }');
  const installer = path.join(root, 'unsigned installer.exe');
  const compiler = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe');
  await run(compiler, ['/nologo', '/target:exe', '/out:' + installer, source], {cwd: root, windowsHide: true});
  const original = await readFile(installer);
  await assert.rejects(invoke('-VerifyOnly', '-InstallerPath', installer), error => {
    assert.equal(error.code, 1);
    assert.match(error.stdout, /\[NotSigned\]/);
    assert.match(error.stderr, /failed Authenticode verification/);
    return true;
  });
  assert.deepEqual(await readFile(installer), original);
});
