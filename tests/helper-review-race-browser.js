// Run with the Playwright CLI against the local, isolated promise-based UI fixture.
async page=>{
  const checks=[],assert=(ok,message)=>{if(!ok)throw Error(message);checks.push(message);},errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const url='http://127.0.0.1:4191/testing/ui-fixture.html';
  const shipment={origin:'95354',destination:'10001',country:'US',weightLb:'2',weightOz:'4',length:'12',width:'8',height:'6',shipDate:'2099-01-01'};
  const expiresAt=Date.now()+300000;
  const candidate=(name='FedEx Ground',amount='12.34')=>({serviceName:name,baseAmountUSD:amount,baseCents:Math.round(Number(amount)*100),evidenceText:name+' Final total USD '+amount,scope:'shipment',packageCount:1});
  const capture=(id,name='FedEx Ground')=>({id,snapshotId:'snapshot-single',carrier:'fedex',pageUrl:'https://www.fedex.com/quote',packageCount:1,scope:'shipment',candidates:[candidate(name)],createdAt:Date.now(),expiresAt,status:'pending_review'});
  const list=captures=>({snapshotId:'snapshot-single',fingerprint:'server-fingerprint',packageCount:1,expiresAt,captures,groups:[],selections:[]});
  const prepared={snapshotId:'snapshot-single',fingerprint:'server-fingerprint',packageCount:1,shipment,createdAt:Date.now(),expiresAt};
  const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const waitPending=count=>page.waitForFunction(count=>window.pending.length>=count,count);
  const resolve=async(index,value)=>{await page.evaluate(({index,value})=>window.pending[index].resolve(value),{index,value});await settle();};
  const reject=async(index,message,code)=>{await page.evaluate(({index,message,code})=>window.pending[index].reject({message,code}),{index,message,code});await settle();};
  const start=async()=>{await page.goto(url);await page.waitForFunction(()=>typeof window.fixtureSnapshot==='object');await page.evaluate(shipment=>{window.fixtureSnapshot={fingerprint:'fixture-package',shipment,ready:true};},shipment);await page.locator('#open').click();await waitPending(1);};

  await start();
  await page.locator('#helper-refresh').click();await waitPending(2);
  await resolve(1,list([capture('new-result','FedEx 2Day')]));
  assert((await page.locator('#helper-captures').innerText()).includes('FedEx 2Day'),'A newer refresh renders its own captured results');
  await resolve(0,list([capture('old-result','FedEx Ground')]));
  assert(!(await page.locator('#helper-captures').innerText()).includes('FedEx Ground'),'A late older GET cannot replace a newer captured-price list');
  assert((await page.locator('#helper-captures').innerText()).includes('FedEx 2Day'),'The latest captured result remains available after an old response');
  await page.locator('#helper-refresh').click();await waitPending(3);await page.locator('#helper-refresh').click();await waitPending(4);
  await resolve(3,list([capture('newest-result','FedEx Standard Overnight')]));
  await reject(2,'Expired old request','HELPER_PACKAGE_EXPIRED');
  assert((await page.locator('#helper-captures').innerText()).includes('FedEx Standard Overnight'),'A late expired-request error cannot clear a newer successful result');
  assert(!(await page.locator('#helper-status').innerText()).includes('expired'),'A stale error cannot replace the current status with an expiry notice');

  await page.locator('#helper-prepare').click();await waitPending(5);await resolve(4,prepared);await waitPending(6);await resolve(5,list([capture('prepared-capture')]));
  assert((await page.locator('#helper-package-summary').innerText()).includes('2 lb 4 oz'),'Preparing the fixture displays the actual packed weight');
  assert(await page.locator('#helper-captures input[type=checkbox]').count()===1,'A current prepared capture exposes one explicit review confirmation');
  await page.locator('#helper-refresh').click();await waitPending(7);await page.locator('#helper-refresh').click();await waitPending(8);
  await resolve(7,{...list([capture('expired-capture')]),expiresAt:Date.now()-1});
  assert(await page.locator('#helper-captures').innerText()==='','An expired helper response clears all capture review controls');
  assert(await page.locator('#helper-package-summary').innerText()==='','An expired helper response clears the old prepared box summary');
  assert((await page.locator('#helper-status').innerText()).includes('expired'),'Staff receive a clear instruction when prepared results expire');
  assert(await page.locator('#helper-prepare').isEnabled(),'Preparing a fresh shipment remains available after expiry');
  await resolve(6,list([capture('late-expired-result')]));
  assert(await page.locator('#helper-captures').innerText()==='','A delayed pre-expiry GET cannot restore controls cleared by a newer expiry');

  await start();
  const pending={...capture('retail-recovery'),candidates:[candidate('FedEx Ground','12.34'),candidate('FedEx 2Day','25.01')]};
  await resolve(0,list([pending]));
  const secondCard=page.locator('.helper-rate-review').filter({has:page.getByText('FedEx 2Day · $25.01 USD',{exact:true})});
  await secondCard.locator('select').selectOption('retail');await secondCard.getByRole('checkbox').check();await secondCard.getByRole('button',{name:'Add this price to carrier list',exact:true}).click();await waitPending(2);
  const originalRequest=await page.evaluate(()=>window.pending[1].payload);
  assert(originalRequest.candidateIndex===1&&originalRequest.pricingBasis==='retail','The original review records the chosen service and retail price basis');
  await reject(1,'Simulated lost response');
  assert(await page.evaluate(()=>window.imports.length)===0,'A lost acceptance response does not fabricate an imported quote');
  const reviewed={...pending,status:'reviewed',acceptedCandidateIndex:1,acceptedPricingBasis:'retail'};
  await page.locator('#helper-refresh').click();await waitPending(3);await resolve(2,list([reviewed]));
  assert(await page.locator('.helper-rate-review').count()===1,'Recovered review exposes only the originally accepted service');
  assert(await page.locator('.helper-rate-review select').inputValue()==='retail','Lost-response recovery retains the original retail price basis');
  assert(await page.locator('.helper-rate-review select').isDisabled(),'Recovered price basis cannot silently change');
  const recover=page.getByRole('button',{name:'Recover reviewed quote',exact:true});
  assert(await recover.isDisabled(),'Recovering the accepted quote still requires staff confirmation');
  await page.locator('.helper-rate-review').getByRole('checkbox').check();await recover.click();await waitPending(4);
  const recoverRequest=await page.evaluate(()=>window.pending[3].payload);
  assert(recoverRequest.candidateIndex===1&&recoverRequest.pricingBasis==='retail','Recovery resends the same accepted service and price basis');
  const accepted={captureId:pending.id,snapshotId:pending.snapshotId,carrier:'fedex',scope:'shipment',packageCount:1,pricingBasis:'retail',candidate:pending.candidates[1],source:'browser_helper',requiresReview:true,importable:true,expiresAt};
  await resolve(3,accepted);await waitPending(5);await resolve(4,list([reviewed]));
  const imported=await page.evaluate(()=>window.imports[0]);
  assert(imported.baseAmount==='25.01'&&imported.pricingBasis==='retail','Recovered single-box quote imports the accepted amount with its original price basis');
  assert(imported.expiresAt===expiresAt,'Recovered single-box quote retains its original expiry deadline');
  assert(imported.helperReference==='retail-recovery','Recovered quote retains the reviewed capture reference');
  assert(await page.getByRole('button',{name:'Recover reviewed quote',exact:true}).count()===0,'An imported reviewed quote is hidden until it needs recovery again');

  await page.locator('#helper-prepare').click();await waitPending(6);await resolve(5,prepared);await waitPending(7);await resolve(6,list([reviewed]));
  assert(await page.getByRole('button',{name:'Recover reviewed quote',exact:true}).count()===1,'Preparing unchanged shipment details restores recovery controls for a cleared imported quote');
  assert(await page.locator('.helper-rate-review select').inputValue()==='retail','Preparing unchanged details preserves the accepted retail basis');
  await page.locator('.helper-rate-review').getByRole('checkbox').check();await page.getByRole('button',{name:'Recover reviewed quote',exact:true}).click();await waitPending(8);await resolve(7,accepted);await waitPending(9);await resolve(8,list([reviewed]));
  assert(await page.evaluate(expiry=>window.imports.length===2&&window.imports[1].expiresAt===expiry,expiresAt),'Recovery after an unchanged Prepare keeps the original quote deadline');

  await start();await resolve(0,list([capture('mid-review-change')]));
  await page.locator('.helper-rate-review select').selectOption('account');await page.locator('.helper-rate-review').getByRole('checkbox').check();await page.getByRole('button',{name:'Add this price to carrier list',exact:true}).click();await waitPending(2);
  await page.evaluate(()=>{window.fixtureSnapshot.fingerprint='changed-during-review';window.fixtureSnapshot.shipment.height='9';});
  await resolve(1,{...accepted,captureId:'mid-review-change',pricingBasis:'account',candidate:candidate()});
  assert(await page.evaluate(()=>window.imports.length)===0,'Changing shipment details while review is pending blocks the late quote import');
  assert((await page.locator('#helper-status').innerText()).includes('changed while reviewing'),'A late review for changed details gives staff a clear refresh instruction');
  assert(errors.length===0,'The isolated helper recovery and race workflows produce no JavaScript errors');
  await page.screenshot({path:'output/playwright/helper-review-race.png',fullPage:true});
  return {passed:checks.length,checks};
}
