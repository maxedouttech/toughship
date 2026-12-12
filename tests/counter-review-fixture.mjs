import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {createAuditMailFixture} from './audit270-mail-fixture.mjs';

// Use the caller's pinned runner with the isolated, memory-only register.
export async function checkCounterWorkflow(qa, name, flow, options) {
  const session = name + '-' + Date.now();
  const fixture = await createAuditMailFixture(options);
  let opened = false;
  try {
    await mkdir('output/playwright', {recursive:true});
    await qa.exec(session, ['open', fixture.nodes[0].origin + '/', '--browser', 'chrome']);
    opened = true;
    const args = typeof flow === 'string' ? ['--filename', flow] : [flow.toString().replace(/\r?\n/g,' ')];
    const {stdout} = await qa.exec(session, ['run-code', ...args])
      .catch(error => { throw Error(error.stdout || error.message); });
    const match = stdout.match(/### Result\s*\r?\n([^\r\n]+)/);
    assert.ok(match, stdout);
    const checks = JSON.parse(match[1]);
    assert.ok(Array.isArray(checks) && checks.length, 'The flow must return completed checks.');
    assert.deepEqual(fixture.effects, {external:0,devices:0,email:0});
    console.log(checks.length + ' ' + name + ' checks passed with memory-only records.');
  } finally {
    try { if (opened) await qa.exec(session, ['close']); }
    finally { await fixture.close(); }
  }
}
