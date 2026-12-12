import {createQaRunner} from '../scripts/qa/runner.mjs';
import {checkCounterWorkflow} from './counter-review-fixture.mjs';

const verify=async page=>{
  const checks=[],errors=[];
  const ok=(condition,label)=>{if(!condition)throw Error(label);checks.push(label);};
  page.setDefaultTimeout(9000);
  page.on('pageerror',error=>errors.push(error.message));
  const id=name=>page.locator('#mi-'+name),dialog=id('dialog'),status=id('status');
  const idle=()=>page.waitForFunction(()=>document.getElementById('mi-dialog')?.getAttribute('aria-busy')==='false');
  const open=async()=>{
    await page.evaluate(()=>document.getElementById('manager-mailbox-id-report').click());
    await dialog.waitFor();await idle();
  };
  const show=async()=>{
    await dialog.getByRole('button',{name:'Show dates'}).click();await idle();
  };
  const direct=()=>page.evaluate(async()=>{
    const c=await import('/connected.mjs');
    await c.api('/api/staff/sign-in',{staffId:c.getContext().state.staff.current.id,pin:'246810'});
  });
  const refresh=()=>page.evaluate(async()=>await (await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
  const count=()=>page.evaluate(()=>window.__reviewDownloads.length);
  async function hold(pattern){
    let ready,release,done;
    const accepted=new Promise(resolve=>ready=resolve),waiting=new Promise(resolve=>release=resolve),finished=new Promise(resolve=>done=resolve);
    await page.route(pattern,async route=>{
      const response=await route.fetch();
      ready(response.status());await waiting;
      try{await route.fulfill({response});}finally{done();}
    },{times:1});
    return {accepted,finish:async()=>{release();await finished;await page.waitForTimeout(120);}};
  }
  try{
    await page.setViewportSize({width:1366,height:768});
    await page.locator('#staff-entry-person').selectOption({label:'Sample Alex'});
    await page.locator('#staff-entry-pin').fill('246810');
    await page.locator('#staff-entry-submit').click();
    await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
    await page.evaluate(async()=>{
      const c=await import('/connected.mjs');
      await c.api('/api/unlock',{pin:'824691'});
      await c.refreshConnectedState({invalidateQuotes:false});
      window.__reviewDownloads=[];
      const click=HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click=function(){if(this.download){window.__reviewDownloads.push(this.download);return;}click.call(this);};
    });
    await page.route('**/api/mailbox-id-report',route=>route.abort('failed'),{times:1});
    await open();
    const retry=dialog.getByRole('button',{name:'Retry loading dates'});
    ok(await retry.isVisible()&&!await id('output').count(),'A failed initial read offers an in-place retry');
    await retry.press('Enter');await idle();
    await id('filter').selectOption('all');
    ok(!await id('output').count()&&(await status.innerText()).includes('Show dates'),'Changing filters removes stale counts, contacts and both exports');
    await show();
    ok(await dialog.locator('.mi-card').count()===2,'All rentals shows both synthetic leases');
    await id('days').selectOption('90');
    await id('closed').check();
    await id('as-of').fill('2026-12-11');
    ok(!await id('export').count()&&!await id('cmra-export').count()&&!await dialog.locator('.mi-card').count(),'Date and rental scope edits withhold previous results');
    await page.route('**/api/mailbox-id-report?*',route=>route.abort('failed'),{times:1});
    await show();
    ok(!await id('results').count()&&await id('days').inputValue()==='90'&&await id('closed').isChecked(),'A failed read keeps the requested filters with no stale output');
    await show();
    await page.screenshot({path:'output/playwright/mailbox-id-review.png'});
    await dialog.locator('.mi-exports').scrollIntoViewIfNeeded();
    await page.screenshot({path:'output/playwright/mailbox-id-export-scope.png'});
    ok((await dialog.locator('.mi-exports').innerText()).includes('all ID statuses'),'Both export scopes are explained before saving');
    await id('export').click();await idle();
    await id('cmra-export').click();await idle();
    const files=await page.evaluate(()=>window.__reviewDownloads);
    ok(files.length===2&&files[0]==='ShipSimple-mailbox-ID-review-2026-12-11.csv'&&files[1]==='ShipSimple-CMRA-quarterly-roster-2026-12-11.csv','Only explicit filtered and roster actions create the correctly dated files');
    const pending=await hold('**/api/mailbox-id-report/export?*');
    await id('export').click();
    ok(await pending.accepted===200&&await id('cmra-export').isDisabled(),'An accepted CSV holds other private actions');
    await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
    await open();await pending.finish();
    ok(await count()===2&&await id('filter').inputValue()==='attention','Closing and reopening suppresses a delayed CSV without changing the new view');
    await id('filter').selectOption('all');await show();
    await page.setViewportSize({width:520,height:810});
    await page.evaluate(()=>document.documentElement.dataset.counterTheme='dark');
    ok(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Narrow dark review fits the dialog');
    const roster=await hold('**/api/mailbox-id-report/cmra-roster?*');
    await id('cmra-export').click();
    ok(await roster.accepted===200,'A real roster is ready before changing the PIN session');
    await direct();await roster.finish();await idle();
    ok(await count()===2&&!await id('output').count()&&(await status.innerText()).includes('Owner access ended'),'An unannounced fresh PIN blocks the roster and wipes old contacts');
    await refresh();await open();
    await id('filter').selectOption('all');await show();
    await direct();await refresh();
    ok(!await id('output').count()&&!await id('filter').count(),'A same-person session change removes visible private rows even with owner access');
    ok(!errors.length,errors.join(' | ')||'No browser errors');
    return checks;
  }catch(error){
    await page.screenshot({path:'output/playwright/mailbox-id-review-failure.png'});
    throw error;
  }
};

process.env.AUDIT270_MAIL_MODE='extras';
await checkCounterWorkflow(await createQaRunner(import.meta.url),'mailbox-id-review',verify);
