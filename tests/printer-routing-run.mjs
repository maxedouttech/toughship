// Run through scripts/test-safety/launch.mjs. All printer routes are simulated in Chromium.
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {createA04Fixture} from './performance-a04-server.mjs';
import {assertA04Inspection} from './performance-a04-support.mjs';
import {mkdir, writeFile} from 'node:fs/promises';

const qa = await createQaRunner(import.meta.url);
const name = 'printer-routing', out = 'output/playwright';
const summary = {toolchain: qa.evidence, memoryOnly: true, simulatedHardware: true};
const run = async args => {
  const {stdout} = await qa.exec(name, args, {timeout: 120000, maxBuffer: 8 * 1024 * 1024});
  if (stdout.includes('### Error')) throw Error(stdout.slice(0, 1800));
  return stdout;
};
await mkdir(out, {recursive: true});
let fixture, opened = false;
try {
  fixture = await createA04Fixture();
  assertA04Inspection(await fixture.checkpoint());
  const {nodes, people, ownerPin, memoryOnly} = fixture.metadata;
  if (!memoryOnly || nodes.some(node => [4173, 4174, 4175].includes(Number(new URL(node.origin).port)))) {
    throw Error('Only the memory-only disposable fixture is supported');
  }
  await run(['open', 'about:blank', '--browser', 'chrome']);
  opened = true;
  const data = {origin: nodes[0].origin, person: people[0], ownerPin};
  await run(['run-code', 'async page => {page.context().__printerFixture = ' + JSON.stringify(data) + ';}']);
  const raw = await run(['run-code', '--filename', 'tests/printer-routing-flow.mjs']);
  summary.browser = JSON.parse(raw.match(/### Result\s*\r?\n([^\r\n]+)/)[1]);
  if (!summary.browser.passed || summary.browser.error) throw Error(summary.browser.error || 'Missing checks');
  assertA04Inspection(await fixture.checkpoint());
  summary.sourceStable = summary.businessPreserved = true;
} catch (error) {
  summary.error = error.message;
  process.exitCode = 1;
} finally {
  try {
    if (opened) await run(['close']);
  } finally {
    await fixture?.stop();
  }
  await writeFile(out + '/' + name + '-summary.json', JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({passed: summary.browser?.passed, error: summary.error,
    sourceStable: summary.sourceStable, businessPreserved: summary.businessPreserved}));
}
