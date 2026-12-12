// Run with runtime/node.exe scripts/test-safety/launch.mjs tests/freight-review-browser.mjs.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {createAuditMailFixture} from './audit270-mail-fixture.mjs';

const verify = async page => {
  const checks = [], errors = [];
  const check = (condition, label) => { if (!condition) throw Error(label); checks.push(label); };
  const dialog = page.locator('#freight-crating-dialog');
  const field = name => dialog.getByLabel(name,{exact:true});
  const fill = (name,value) => field(name).fill(value);
  const button = name => dialog.getByRole('button',{name,exact:true});
  const print = button('Print work order'), copy = button('Copy summary');
  const sheet = dialog.locator('.fc-sheet'), status = dialog.locator('#fc-status');
  const open = async () => {
    await page.evaluate(()=>document.getElementById('station-freight-crating').click());
    await dialog.waitFor();
  };
  const viewport = async width => {
    await page.setViewportSize({width,height:width<500?680:850});
    await page.waitForFunction(()=>document.querySelector('.fc-dialog').clientWidth<=innerWidth);
    check(await dialog.evaluate(d=>[d,...d.querySelectorAll('.fc-form-pane,.fc-sheet,.fc-preview-pane,.fc-actions')].every(n=>n.scrollWidth<=n.clientWidth+2)),width+'px without sideways scrolling');
  };
  page.setDefaultTimeout(6500);
  page.on('pageerror',e=>errors.push(e.message));
  const origin = new URL(page.url()).origin;
  await page.context().route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(errors.push('External request'),r.abort()));
  try {
    await page.setViewportSize({width:1366,height:850});
    await page.locator('#staff-entry-person').selectOption({label:'Sample Alex'});
    await page.locator('#staff-entry-pin').fill('246810');
    await page.locator('#staff-entry-submit').click();
    await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
    await page.evaluate(async()=>{
      const c=await import('/connected.mjs');
      await c.api('/api/unlock',{pin:'824691'});
      await c.refreshConnectedState({invalidateQuotes:false});
      window.print=()=>{throw Error('Synthetic failure');};
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}},configurable:true});
    });
    await open();
    check(await print.isDisabled()&&await copy.isDisabled()&&!await field('Length (in)').inputValue()&&!await field('Carrier LTL quote ($)').inputValue(),'No prefilled job or sample quote');
    await fill('Customer name','Maple Books');
    await fill('Item description','Oak bookcase');
    await fill('Destination','Portland, OR');
    for (const [name,value] of [['Length (in)','44'],['Width (in)','30'],['Height (in)','34'],['Weight (lb)','185']]) await fill(name,value);
    check(await print.isDisabled()&&(await status.innerText()).includes('carrier quote'),'An empty carrier charge stays undecided');
    await fill('Carrier LTL quote ($)','0');
    check(await print.isEnabled(),'A deliberate zero allows crating only');
    await fill('Carrier LTL quote ($)','340.25');
    for (const [name,value,restore] of [['Freight markup (%)','301','25'],['Weight (lb)','-1','185'],['Shop labor ($/hr)','','85'],['Carrier LTL quote ($)','1e2','340.25'],['Carrier LTL quote ($)','340.258','340.25'],['Length (in)','99999999999999','44']]) {
      await fill(name,value);
      check(await print.isDisabled()&&await copy.isDisabled()&&!await sheet.locator('table').count(),name+' with '+value+' clears the stale estimate');
      await fill(name,restore);
    }
    await field('Liftgate delivery (+$95)').check();
    check((await sheet.innerText()).includes('$544.06'),'Freight charges include markup on selected extras');
    await viewport(1366);
    await page.screenshot({path:'output/playwright/freight-review.png'});
    await copy.click();
    check((await page.evaluate(()=>window.copied)).includes('$544.06'),'Summary matches the preview');
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
    await copy.click();
    check((await status.innerText()).includes('Copy unavailable'),'Unavailable clipboard has a visible fallback');
    await print.click();
    check((await status.innerText()).includes('did not open')&&await page.evaluate(()=>!document.body.dataset.printingFreight),'A print error restores the counter and explains recovery');
    await page.emulateMedia({media:'print'});
    await page.evaluate(()=>{
      window.print=()=>{
        window.paper=[...document.body.children].filter(n=>n.checkVisibility()).map(n=>n.id);
        window.formVisible=document.querySelector('.fc-form-pane').checkVisibility();
        window.tableVisible=document.querySelector('.fc-table').checkVisibility();
        window.dispatchEvent(new Event('afterprint'));
      };
      document.querySelector('.fc-actions .primary-button').click();
    });
    check(await page.evaluate(()=>window.paper.join(',')==='freight-crating-dialog'&&!window.formVisible&&window.tableVisible&&!document.body.dataset.printingFreight),'Print isolates the current work order and restores screen mode');
    await page.emulateMedia({media:'screen'});
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await open();
    check((await status.innerText()).includes('Resumed')&&await field('Customer name').inputValue()==='Maple Books','Same clerk can resume a draft');
    await viewport(768);
    await viewport(320);
    await button('New job').click();
    await page.keyboard.press('Escape');
    check(await dialog.isVisible()&&await field('Customer name').inputValue()==='Maple Books','Escape cancels clearing a job');
    await button('New job').click();
    await button('Clear job').click();
    check(await print.isDisabled()&&!await field('Customer name').inputValue()&&!await field('Liftgate delivery (+$95)').isChecked(),'New job clears the old customer, options and totals');
    await fill('Customer name','Private draft');
    await page.evaluate(async()=>{const c=await import('/connected.mjs');await c.api('/api/lock',{});await c.refreshConnectedState({invalidateQuotes:false});});
    await dialog.waitFor({state:'hidden'});
    check(await dialog.evaluate(d=>!d.querySelector('input').value&&!d.querySelector('.fc-sheet').textContent),'Lock wipes job details');
    check(!errors.length,'No external requests or uncaught exceptions '+errors.join(' '));
    return checks;
  } catch (error) {
    await page.screenshot({path:'output/playwright/freight-review-failure.png'});
    throw error;
  }
};

const qa = await createQaRunner(import.meta.url);
const fixture = await createAuditMailFixture();
const session = 'freight-review-'+Date.now();
let opened = false;
try {
  await mkdir('output/playwright',{recursive:true});
  await qa.exec(session,['open',fixture.nodes[0].origin+'/','--browser','chrome']);
  opened = true;
  const result = await qa.exec(session,['run-code',verify.toString().replace(/\r?\n/g,' ')]).catch(error=>{throw Error(error.stdout||error.message);});
  const match = result.stdout.match(/### Result\s*\r?\n([^\r\n]+)/);
  assert.ok(match,result.stdout);
  assert.deepEqual(fixture.effects,{external:0,devices:0,email:0});
  console.log(JSON.parse(match[1]).length+' freight checks passed with memory-only records.');
} finally {
  try { if (opened) await qa.exec(session,['close']); }
  finally { await fixture.close(); }
}
