// Run with runtime/node.exe scripts/test-safety/launch.mjs tests/mailbox-forms-review-browser.mjs.
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {checkCounterWorkflow} from './counter-review-fixture.mjs';

const verify = async page=>{
  const checks=[],errors=[];
  const check=(value,label)=>{if(!value)throw Error(label);checks.push(label);};
  const field=id=>page.locator('#mf-'+id);
  const dialog=field('dialog');
  const button=name=>dialog.getByRole('button',{name,exact:true});
  const consent=field('consent'),review=field('reviewed');
  const save=button('Prepare the letter-size PDF draft');
  const search=field('history-search');
  const rows=dialog.locator('.mf-row');
  let saves=0;
  page.setDefaultTimeout(7500);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',req=>{if(req.url().endsWith('/api/mailbox-forms/drafts')&&req.method()==='POST')saves++;});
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
    });
    await page.route('**/api/mailbox-forms',async route=>{
      const response=await route.fetch();
      const data=await response.json();
      if(!data.leases?.length)return route.fulfill({response});
      data.drafts=Array.from({length:82},(_,index)=>({
        id:'synthetic-'+index,leaseId:data.leases[0].id,mailboxNumber:data.leases[0].mailboxNumber,
        customerName:'Customer '+(index+1),revision:82-index,createdAt:Date.now()-index*10000,
        current:index!==81,reason:'Synthetic outdated item',
      }));
      await route.fulfill({response,json:data});
    },{times:1});
    await page.evaluate(()=>document.getElementById('manager-mailbox-forms').click());
    await search.waitFor();
    check(await rows.count()===20,'The first group of a long history is bounded');
    await field('show-more').press('Enter');
    check(await rows.count()===40&&await rows.nth(20).locator('h4').evaluate(n=>document.activeElement===n),'More keeps existing history and focuses the first new row');
    await search.fill('customer 82');
    check(await rows.count()===1&&await rows.first().getByText('Synthetic outdated item').isVisible(),'Search includes drafts older than the previous 80-row cutoff');
    check(!await field('show-more').isVisible()&&!await rows.first().getByText('Download 8.5 × 11 draft').count(),'Stale history has no download button');
    await button('Review / update').click();
    await field('use').selectOption('personal');
    for(const [id,value]of Object.entries({lastName:'SAMPLE',firstName:'ALEX','address-street':'99 Example Avenue','address-city':'Modesto','address-state':'CA','address-postalCode':'95354'}))await field('applicant-'+id).fill(value);
    await field('applicant-address-country').selectOption('US');
    await consent.check();
    await field('consent-reference').fill('Synthetic permission');
    check(await consent.isChecked(),'Adding the permission note does not invalidate consent');
    await review.check();
    await field('applicant-phone').fill('2095550199');
    check(!await consent.isChecked()&&!await review.isChecked()&&await field('review-note').isVisible(),'An applicant correction clears both prior attestations');
    await save.click();
    check(saves===0,'Unreviewed changes cannot be prepared');
    await consent.check();
    await review.check();
    await field('consent-reference').fill('Corrected synthetic permission');
    check(await consent.isChecked()&&!await review.isChecked(),'Changing the note requires a fresh review');
    await page.keyboard.press('Escape');
    await field('keep-editing').waitFor();
    check(!await consent.isVisible()&&await field('keep-editing').evaluate(n=>document.activeElement===n),'The leave decision hides private fields and focuses Keep editing');
    await page.screenshot({path:'output/playwright/mailbox-forms-guard.png'});
    await page.keyboard.press('Escape');
    check(await field('consent-reference').evaluate(n=>n.value==='Corrected synthetic permission'&&document.activeElement===n),'Escape restores exact editing focus');
    await review.check();
    await save.click();
    await button('Back to mailbox drafts').waitFor();
    check(saves===1,'Reviewed data saves once through the original draft endpoint');
    await button('Back to mailbox drafts').click();
    await button('Review / update').click();
    await field('applicant-phone').fill('2095550102');
    check(!await consent.isChecked()&&!await review.isChecked(),'Revising the stored draft does not carry over either check');
    const back=await dialog.evaluate(n=>!n.dispatchEvent(new CustomEvent('shipsimple:request-back',{cancelable:true,detail:{confirm:()=>n.close()}})));
    check(back&&await field('keep-editing').isVisible(),'Shared Back asks before discarding changes');
    await page.evaluate(async()=>{
      const c=await import('/connected.mjs');
      await c.api('/api/lock',{});
      await c.refreshConnectedState({invalidateQuotes:false});
    });
    check(!await dialog.locator('form').count()&&!await field('keep-editing').isVisible()&&saves===1,'Lock removes the decision and private draft without writes');
    check(errors.length===0,errors.join(' | ')||'No browser errors');
    return checks;
  }catch(e){
    await page.screenshot({path:'output/playwright/mailbox-forms-review-failure.png'});
    throw e;
  }
};
process.env.AUDIT270_MAIL_MODE='extras';
await checkCounterWorkflow(await createQaRunner(import.meta.url),'mailbox-forms-review',verify);
