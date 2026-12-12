// Run with runtime/node.exe scripts/test-safety/launch.mjs tests/label-designer-review-browser.mjs.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {createAuditMailFixture} from './audit270-mail-fixture.mjs';

const verify = async page => {
  const checks = [], errors = [];
  let saves = 0, jobs = 0;
  const check = (condition,label) => { if (!condition) throw Error(label); checks.push(label); };
  const field = id => page.locator('#'+id);
  const dialog = field('ld-dialog'), guard = field('ld-leave');
  const button = name => dialog.getByRole('button',{name,exact:true});
  const idle = () => page.waitForFunction(()=>document.querySelector('#ld-dialog')?.getAttribute('aria-busy')==='false');
  const escape = () => page.keyboard.press('Escape');
  const open = async () => {
    await page.evaluate(()=>document.getElementById('manager-label-designer').click());
    await dialog.waitFor();
    await button('Create a label layout').waitFor();
  };
  const name = field('ld-template-name');
  const start = async () => {
    await button('Create a label layout').click();
    await name.waitFor();
  };
  page.setDefaultTimeout(6500);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',req=>{
    if (req.method()!=='POST') return;
    if (req.url().endsWith('/api/label-designer/templates')) saves++;
    if (req.url().includes('/api/label-designer/jobs')) jobs++;
  });
  try {
    await page.setViewportSize({width:1366,height:768});
    await field('staff-entry-person').selectOption({label:'Sample Alex'});
    await field('staff-entry-pin').fill('246810');
    await field('staff-entry-submit').click();
    await field('staff-entry-dialog').waitFor({state:'hidden'});
    await page.evaluate(async()=>{
      const c=await import('/connected.mjs');
      await c.api('/api/unlock',{pin:'824691'});
      await c.refreshConnectedState({invalidateQuotes:false});
    });
    await open();
    await start();
    await escape();
    await dialog.waitFor({state:'hidden'});
    check(!await guard.isVisible(),'Untouched editor closes immediately');
    await open();
    await start();
    await button('Preview layout').click();
    check(await name.evaluate(n=>document.activeElement===n&&!n.validity.valid),'Preview checks required fields before disabling controls');
    await name.fill('Receiving shelf');
    await field('ld-block-text-0').fill('PICKUP');
    await button('Move down: Heading 1').click();
    check(await page.evaluate(()=>document.activeElement.matches('.ld-block h3')),'Keyboard focus follows the moved block');
    check(await field('ld-block-text-1').inputValue()==='PICKUP','Heading survives reordering');
    await button('Preview layout').click();
    await dialog.locator('#ld-layout-preview canvas').waitFor();
    await idle();
    check(await field('ld-layout-preview').evaluate(n=>document.activeElement===n),'Preview receives focus after rendering');
    await field('ld-block-text-1').focus();
    await escape();
    await guard.waitFor();
    check(!await name.isVisible()&&await button('Keep editing').evaluate(n=>n===document.activeElement),'Escape offers a safe default without exposing the form');
    await page.screenshot({path:'output/playwright/label-designer-guard.png'});
    await escape();
    check(await field('ld-block-text-1').evaluate(n=>document.activeElement===n&&n.value==='PICKUP'),'Escape from prompt restores the edited field');
    await button('Close').click();
    await button('Keep editing').click();
    check(await name.inputValue()==='Receiving shelf'&&await dialog.locator('canvas').isVisible(),'Keeping a layout preserves name and preview');
    await button('Cancel').click();
    await button('Discard changes').click();
    await button('Create a label layout').waitFor();
    check(saves===0&&!await name.count(),'Cancel discards only when confirmed and does not save');
    await start();
    await name.fill('Counter pickup');
    await button('Save layout').click();
    await button('Use this label').click();
    const text = dialog.locator('textarea');
    await text.waitFor();
    check(saves===1&&await text.evaluate(n=>document.activeElement===n),'One save, then focus on the first staff field');
    await text.fill('SHELF A');
    await button('Choose another layout').click();
    await guard.waitFor();
    await page.evaluate(()=>document.documentElement.dataset.counterTheme='dark');
    await page.screenshot({path:'output/playwright/label-designer-guard-dark.png'});
    await page.setViewportSize({width:360,height:660});
    check(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Narrow prompt fits without sideways scrolling');
    await button('Keep editing').click();
    check(await text.inputValue()==='SHELF A','Choosing another layout protects staff-entered text');
    await button('Choose another layout').click();
    await button('Discard changes').click();
    await button('Edit layout').click();
    await name.waitFor();
    await name.fill('Counter shelf');
    const back = () => dialog.evaluate(n=>{
      const event = new CustomEvent('shipsimple:request-back',{cancelable:true,detail:{confirm:()=>n.close()}});
      return !n.dispatchEvent(event);
    });
    check(await back()&&await guard.isVisible(),'Back is deferred for edited saved layouts');
    await button('Keep editing').click();
    check(await name.inputValue()==='Counter shelf','Keep cancels the pending Back action');
    await back();
    await button('Discard changes').click();
    await dialog.waitFor({state:'hidden'});
    await page.setViewportSize({width:1366,height:768});
    await open();
    await button('Edit layout').click();
    await name.fill('Private draft');
    await button('Close').click();
    await guard.waitFor();
    await page.evaluate(async()=>{
      const c=await import('/connected.mjs');
      await c.api('/api/lock',{});
      await c.refreshConnectedState({invalidateQuotes:false});
    });
    await page.waitForFunction(()=>!document.querySelector('#ld-template-name'));
    check(!await guard.isVisible()&&!await dialog.locator('canvas').count(),'Lock clears the pending decision and layout');
    check(saves===1&&jobs===0,'Back, lock and layout preview do not save or print');
    check(errors.length===0,errors.join(' | ')||'No browser errors');
    return checks;
  } catch(error) {
    await page.screenshot({path:'output/playwright/label-designer-review-failure.png'});
    throw error;
  }
};

const qa = await createQaRunner(import.meta.url);
const fixture = await createAuditMailFixture();
const session = 'label-designer-review-'+Date.now();
let opened = false;
try {
  await mkdir('output/playwright',{recursive:true});
  await qa.exec(session,['open',fixture.nodes[0].origin+'/','--browser','chrome']);
  opened = true;
  const result = await qa.exec(session,['run-code',verify.toString().replace(/\r?\n/g,' ')]).catch(error=>{throw Error(error.stdout||error.message);});
  const match = result.stdout.match(/### Result\s*\r?\n([^\r\n]+)/);
  assert.ok(match,result.stdout);
  assert.deepEqual(fixture.effects,{external:0,devices:0,email:0});
  console.log(JSON.parse(match[1]).length+' label designer checks passed with memory-only records.');
} finally {
  try { if (opened) await qa.exec(session,['close']); }
  finally { await fixture.close(); }
}
