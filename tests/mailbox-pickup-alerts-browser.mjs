import {createQaRunner} from '../scripts/qa/runner.mjs';
import {checkCounterWorkflow} from './counter-review-fixture.mjs';

const verify = async page => {
  const checks=[], errors=[];
  const ok=(condition,label)=>{if(!condition)throw Error(label);checks.push(label);};
  const dialog=page.locator('#pickup-alerts-dialog');
  const idle=()=>page.waitForFunction(()=>!document.getElementById('pickup-alerts-dialog')?.hasAttribute('aria-busy'));
  const open=async()=>{
    await page.evaluate(async()=>await (await import('/mailbox-notify-ui.mjs')).openPickupAlerts());
    await dialog.waitFor();await idle();
  };
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.message));
  let records=[
    {sourceId:'hold-1',customerName:'Sample Alex',ageDays:1,shelf:'A-4'},
    {sourceId:'hold-2',customerName:'Sample Casey',ageDays:16,shelf:'B-12'}
  ].map(row=>({...row,source:'mail-services',stageGroup:'customer_pickup',packageCount:1,carrier:'ups',inStore:true}));
  const pattern='**/api/operations/shipment-hub?stageGroup=customer_pickup*';
  const hub=route=>route.fulfill({json:{stageGroup:'customer_pickup',offset:0,hasMore:false,total:records.length,records}});
  await page.route(pattern,hub);
  const outputs=()=>page.evaluate(()=>window.__alertOutput);
  try{
    await page.setViewportSize({width:1366,height:768});
    await page.locator('#staff-entry-person').selectOption({label:'Sample Alex'});
    await page.locator('#staff-entry-pin').fill('246810');
    await page.locator('#staff-entry-submit').click();
    await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
    await page.evaluate(()=>{
      window.__alertOutput=[];
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.__alertOutput.push(text)}});
      const click=HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click=function(){if(this.protocol==='mailto:'){window.__alertOutput.push(decodeURIComponent(this.href));return;}click.call(this);};
    });
    await open();
    const first=dialog.locator('.bf-card').first(),sms=first.getByRole('button',{name:'Copy SMS'}),draft=first.getByRole('button',{name:'Email draft'});
    await page.locator('#pa-template').selectOption('final_14d');
    ok(!(await first.innerText()).includes('14+')&&(await first.innerText()).includes('good news'),'A one-day hold never receives a final notice');
    ok(!await dialog.locator('a[href^="mailto:"]').count(),'Private message bodies are not exposed in mail links');
    records[0].customerName='Sample Blair';
    await sms.press('Enter');await idle();
    ok((await outputs()).length===0&&(await first.innerText()).includes('Sample Blair')&&(await dialog.innerText()).includes('Pickup details changed'),'Recipient changes stop the copy and update the preview');
    await page.screenshot({path:'output/playwright/mailbox-alerts-changed.png'});
    await sms.click();await idle();
    ok((await outputs())[0]?.includes('Sample Blair'),'A reviewed current SMS is copied exactly once');
    records.shift();
    await draft.click();await idle();
    ok((await outputs()).length===1&&(await first.innerText()).includes('Sample Casey'),'A collected hold cannot open a stale email draft');
    await draft.press('Enter');await idle();
    ok((await outputs()).length===2&&(await outputs())[1].includes('Sample Casey'),'An explicit draft opens only for the current hold with no send');
    records[0].shelf='C-4';
    await page.locator('#pa-copy-digest').click();await idle();
    ok((await outputs()).length===2&&(await first.innerText()).includes('C-4'),'A changed shelf blocks stale page copies');
    await page.route(pattern,route=>route.abort('failed'),{times:1});
    await sms.click();await idle();
    ok(!await dialog.locator('.bf-card').count()&&await page.locator('#pa-copy-digest').isDisabled(),'Failed verification clears earlier customer data and offers recovery');
    await dialog.getByRole('button',{name:'Try again'}).click();await idle();
    let resume,started;
    const wait=new Promise(resolve=>resume=resolve),request=new Promise(resolve=>started=resolve);
    await page.route(pattern,async route=>{started();await wait;await hub(route);},{times:1});
    await sms.click();await request;
    ok(await first.evaluate(n=>!!n.closest('[inert]')),'Pending checks prevent duplicate customer actions');
    await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
    await open();resume();await page.waitForTimeout(120);
    ok((await outputs()).length===2&&await sms.isEnabled(),'A closed check cannot copy into a replacement view');
    await page.evaluate(async()=>{
      const c=await import('/connected.mjs');
      await c.api('/api/staff/sign-in',{staffId:c.getContext().state.staff.current.id,pin:'246810'});
    });
    await sms.click();await dialog.waitFor({state:'hidden'});
    ok((await outputs()).length===2,'A silent session change cancels the old customer action');
    ok(!errors.length,errors.join(' | ')||'No browser errors');
    return checks;
  }catch(error){
    await page.screenshot({path:'output/playwright/mailbox-alerts-failure.png'});
    throw error;
  }
};

await checkCounterWorkflow(await createQaRunner(import.meta.url), 'mailbox-alerts-review', verify);
