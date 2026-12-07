import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const run = promisify(execFile);
const builder = fileURLToPath(new URL('../scripts/release/build-local-release.ps1', import.meta.url));
const version = '9.9.9';
const windowsOnly = {skip: process.platform !== 'win32'};

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'toughship-build-test-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const source = path.join(root, 'source');
  const output = path.join(root, 'artifacts');
  const installs = path.join(root, 'installs');
  await mkdir(source);
  await mkdir(output);
  await writeFile(path.join(source, 'package.json'), JSON.stringify({version}));
  const build = () => run('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', builder,
    '-SourceRoot', source, '-OutputDirectory', output, '-InstallRoot', installs, '-IncludeDemo',
  ], {windowsHide: true, env: {
    ...process.env,
    PSModulePath: path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/Modules'),
  }});
  return {source, output, installs, build};
}

test('building beside an existing demo preserves its records and stops before staging the app', windowsOnly, async t => {
  const {output, installs, build} = await fixture(t);
  const demo = path.join(installs, 'Test Profile ' + version);
  await mkdir(demo, {recursive: true});
  await writeFile(path.join(demo, 'saved-record'), 'existing demo sale');
  await assert.rejects(build, /installation already exists/);
  assert.equal(await readFile(path.join(demo, 'saved-record'), 'utf8'), 'existing demo sale');
  assert.deepEqual(await readdir(installs), ['Test Profile ' + version]);
  assert.deepEqual(await readdir(output), []);
});

test('a second build preserves its release ZIP and adjacent files', windowsOnly, async t => {
  const {output, build} = await fixture(t);
  const archive = path.join(output, 'ShipSimple-Windows-' + version + '.zip');
  await writeFile(archive, 'previous archive');
  await writeFile(path.join(output, 'notes'), 'previous release notes');
  await assert.rejects(build, /build already exists/);
  assert.equal(await readFile(archive, 'utf8'), 'previous archive');
  assert.equal(await readFile(path.join(output, 'notes'), 'utf8'), 'previous release notes');
});

test('a fresh build stages the app and demo separately and keeps unrelated output', windowsOnly, async t => {
  const {source, output, installs, build} = await fixture(t);
  await mkdir(path.join(source, 'runtime'));
  await copyFile(process.execPath, path.join(source, 'runtime/node.exe'));
  await mkdir(path.join(source, 'scripts/release'), {recursive: true});
  await mkdir(path.join(source, 'scripts/stripe-demo'));
  await writeFile(path.join(source, 'scripts/stripe-demo/demo.txt'), 'demo launcher');
  await writeFile(path.join(source, 'scripts/release/preflight-check.mjs'), '// Synthetic preflight fixture.');
  await mkdir(path.join(source, 'ShipSimple'));
  await writeFile(path.join(source, 'ShipSimple/app.txt'), 'app');
  await writeFile(path.join(output, 'notes'), 'keep');
  await writeFile(path.join(source, 'scripts/package-windows.ps1'), [
    'param($SourceRoot, $OutputDirectory)',
    "$archive = Join-Path $OutputDirectory 'ShipSimple-Windows-9.9.9.zip'",
    "Compress-Archive -LiteralPath (Join-Path $SourceRoot 'ShipSimple') -DestinationPath $archive",
    "[pscustomobject]@{archive=$archive; sha256=(Get-FileHash -LiteralPath $archive).Hash} | ConvertTo-Json",
  ].join('\n'));

  await build();
  const app = path.join(installs, 'Windows-App-' + version);
  const demo = path.join(installs, 'Test Profile ' + version);
  for (const directory of [app, demo]) {
    assert.equal(await readFile(path.join(directory, 'ShipSimple/app.txt'), 'utf8'), 'app');
  }
  assert.deepEqual(await readdir(app), ['ShipSimple']);
  assert.equal(await readFile(path.join(demo, 'demo.txt'), 'utf8'), 'demo launcher');
  assert.equal(await readFile(path.join(output, 'notes'), 'utf8'), 'keep');
});
