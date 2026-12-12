// Run through scripts/test-safety/launch.mjs.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {createAuditMailFixture} from './audit270-mail-fixture.mjs';

const qa=await createQaRunner(import.meta.url);
const session='service-workflow-'+Date.now();
const fixture=await createAuditMailFixture();
let opened=false;
try {
  await mkdir('output/playwright',{recursive:true});
  await qa.exec(session,['open',fixture.nodes[0].origin+'/','--browser','chrome']);
  opened=true;
  const {stdout}=await qa.exec(session,['run-code','--filename','tests/service-workflow-flow.mjs'])
    .catch(error=>{throw Error(error.stdout || error.message);});
  const match=stdout.match(/### Result\s*\r?\n([^\r\n]+)/);
  assert.ok(match,stdout);
  assert.deepEqual(fixture.effects,{external:0,devices:0,email:0});
  console.log(JSON.parse(match[1]).length+' service workflow checks passed with memory-only records.');
} finally {
  try { if(opened) await qa.exec(session,['close']); }
  finally { await fixture.close(); }
}
