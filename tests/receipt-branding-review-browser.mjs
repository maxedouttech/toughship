// Run with runtime/node.exe scripts/test-safety/launch.mjs tests/receipt-branding-review-browser.mjs.
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {checkCounterWorkflow} from './counter-review-fixture.mjs';


const verify = async page => {
  const checks = [], errors = [];
  const check = (condition,label) => { if (!condition) throw Error(label); checks.push(label); };
  const field = id => page.locator('#'+id);
  const panel=field('receipt-branding-settings'),file=field('receipt-logo-file');
  const save=field('receipt-logo-save'),remove=field('receipt-logo-remove'),retry=field('receipt-logo-reload');
  const preview=field('receipt-logo-preview'),status=field('receipt-logo-status');
  const branding=()=>page.evaluate(async()=>await fetch('/api/receipt-branding').then(r=>r.json()));
  const idle=()=>page.waitForFunction(()=>document.querySelector('#receipt-branding-settings')?.getAttribute('aria-busy')==='false');
  const choose=async text=>{
    await file.evaluate(async(input,text)=>{
      const canvas=document.createElement('canvas');
      canvas.width=240;
      canvas.height=72;
      const pen=canvas.getContext('2d');
      pen.fillStyle='white';
      pen.fillRect(0,0,240,72);
      pen.fillStyle='#164c53';
      pen.font='bold 28px sans-serif';
      pen.textAlign='center';
      pen.fillText(text,120,36);
      pen.font='14px sans-serif';
      pen.fillText('P A C K   &   S H I P',120,58);
      const png=await new Promise(resolve=>canvas.toBlob(resolve));
      const list=new DataTransfer();
      list.items.add(new File([png],'sample.png',{type:'image/png'}));
      input.files=list.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    },text);
    await idle();
  };
  page.setDefaultTimeout(7500);
  page.on('pageerror',e=>errors.push(e.message));
  let writes=0;
  page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/receipt-branding'))writes++;});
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
      await c.openManager();
    });
    await field('manager-settings').waitFor();
    await field('settings-search').fill('Receipt logo');
    await field('settings-task-receipt-logo').click();
    await panel.waitFor();
    await idle();
    check(await save.isDisabled()&&await remove.isDisabled(),'Clean setup has no pending save or removal');
    await choose('Redwood');
    check(await remove.innerText()==='Discard preview'&&await save.isEnabled(),'An unsaved logo has a distinct discard action');
    await remove.click();
    check(writes===0&&!await preview.locator('img').count(),'Discarding a first preview has no store write');
    await choose('Redwood');
    await save.click();
    await idle();
    const saved=await branding();
    check(writes===1&&saved.logo&&await remove.innerText()==='Remove logo','Saving once enables saved-logo removal');
    await choose('Highland');
    await remove.scrollIntoViewIfNeeded();
    check(await status.evaluate(n=>n.getBoundingClientRect().bottom<=n.closest('dialog').getBoundingClientRect().bottom),'The preview status fits under the actions at 1366 by 768');
    await page.screenshot({path:'output/playwright/receipt-branding-preview.png'});
    await remove.click();
    const restored=await branding();
    check(writes===1&&saved.revision===restored.revision&&saved.logo.dataUrl===restored.logo.dataUrl,'Discarding a replacement never removes the original');
    check(await preview.locator('img').getAttribute('src')===saved.logo.dataUrl&&await field('receipt-logo-choose').evaluate(n=>document.activeElement===n),'Discard restores the saved image and keyboard target');
    await choose('Highland');
    await file.evaluate(input=>{
      const list=new DataTransfer();
      list.items.add(new File(['bad'],'invalid.png',{type:'image/png'}));
      input.files=list.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    });
    await idle();
    check(await field('receipt-logo-error').isVisible()&&(await status.innerText()).includes('previous preview'),'An invalid pick does not leave Preparing or lose the last valid preview');
    await page.evaluate(async()=>{
      const c=await import('/connected.mjs');
      const saved=await c.api('/api/receipt-branding',undefined,'GET');
      await c.api('/api/receipt-branding',{expectedRevision:saved.revision,logo:null});
    });
    await save.click();
    await idle();
    check(await retry.isVisible()&&await save.isDisabled()&&await remove.isDisabled(),'A stale preview cannot submit its outdated revision again');
    await retry.click();
    await idle();
    check(!await preview.locator('img').count()&&await remove.isDisabled(),'Reload follows the second register change');
    await choose('Highland');
    await page.route('**/api/receipt-branding',async route=>{
      await route.fetch();
      await route.fulfill({status:503,json:{error:'Synthetic acknowledgement lost'}});
    },{times:1});
    await save.click();
    await idle();
    check(await retry.isVisible()&&await save.isDisabled()&&(await field('receipt-logo-error').innerText()).includes('could not be confirmed'),'A lost acknowledgement requires checking the saved logo before retry');
    const writesBeforeReload=writes;
    await retry.click();
    await idle();
    check(await preview.locator('img').count()===1&&await remove.innerText()==='Remove logo'&&writes===writesBeforeReload,'Recovery reads the actual committed image with no repeat write');
    await remove.click();
    await idle();
    check((await branding()).logo===null&&writes===writesBeforeReload+1,'Explicitly removing a saved logo still works');
    await choose('Highland');
    await page.evaluate(async()=>{
      const c=await import('/connected.mjs');
      await c.api('/api/lock',{});
      await c.refreshConnectedState({invalidateQuotes:false});
    });
    check(!await preview.locator('img').count()&&await save.isDisabled()&&await remove.isDisabled(),'Lock clears private previews and actions');
    check(errors.length===0,errors.join(' | ')||'No browser errors');
    return checks;
  } catch(error) {
    await page.screenshot({path:'output/playwright/receipt-branding-review-failure.png'});
    throw error;
  }
};

const qa = await createQaRunner(import.meta.url);
await checkCounterWorkflow(qa, 'receipt-branding-review', verify);
