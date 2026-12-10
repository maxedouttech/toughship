async page=>{
 const counterNav = page.context().counterNavigation;
 const home=page.context(),f=home.__shipping218Fixture,checks=[],errors=[],blocked=[],pages=[page],allowed=new Set(f.nodes.map(n=>n.origin)),ok=(v,s)=>{if(!v)throw Error(s);checks.push(s);};
 const protect=async ctx=>{ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));await ctx.route('**/*',r=>allowed.has(new URL(r.request().url()).origin)?r.continue():(blocked.push(r.request().url()),r.abort()));};
 const call=async(p,path,body)=>{
  const url=new URL(path,p.url());
  if(!allowed.has(url.origin))throw Error('Expected an isolated shipping register.');
  const options={timeout:10000};
  if(body!==undefined){const session=await (await p.request.get(url.origin+'/api/session',options)).json();Object.assign(options,{method:'POST',headers:{origin:url.origin,'x-csrf-token':session.csrfToken},data:body});}
  const response=await p.request.fetch(url.href,options);
  return {status:response.status(),body:await response.json()};
 },stats=async()=> (await call(page,'/api/qa-shipping218/status')).body;
 const sign=async(p,name,pin)=>{await p.locator('#staff-entry-dialog').waitFor();await p.locator('#staff-entry-person').selectOption({label:name});await p.locator('#staff-entry-pin').fill(pin);await p.locator('#staff-entry-submit').click();await p.locator('#staff-entry-dialog').waitFor({state:'hidden'});};
 const idle=async p=>p.waitForFunction(()=>![...document.querySelectorAll('dialog[open]')].some(d=>d.getAttribute('aria-busy')==='true'));
 let phase='start registers';
 try{
  await protect(home);page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(12000);
  for(let i=0;i<3;i++){if(i){const ctx=await home.browser().newContext({viewport:{width:1366,height:900}});await protect(ctx);pages.push(await ctx.newPage());}await pages[i].goto(f.nodes[i].origin+'/');await sign(pages[i],['Shipping Alex','Shipping Blair','Shipping Casey'][i],['246810','135790','369852'][i]);}
  const[a,b,c]=pages;
  await a.bringToFront();
  phase='prepare shipment';
  ok((await call(a,'/api/register/settings',{requestId:crypto.randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(k=>[k,{exempt:true}]))})).status===401,'Counter employee cannot alter tax setup');
  await call(a,'/api/unlock',{pin:'824691'});const settings=await call(a,'/api/register/settings',{requestId:crypto.randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(k=>[k,{exempt:true}]))});if(settings.status!==200)throw Error(JSON.stringify(settings));await call(a,'/api/lock',{});
  for(const [i,p]of pages.entries()){await call(p,'/api/unlock',{pin:'824691'});const r=await call(p,'/api/register/till/open',{requestId:crypto.randomUUID(),openingCashCents:[5000,2000,1000][i]});if(r.status!==200)throw Error(JSON.stringify(r));await call(p,'/api/lock',{});}
  const fields={'counter-sender-name':'Synthetic Shipping Sender','counter-sender-phone':'2095550198','counter-sender-street':'123 Example Lane','counter-sender-city':'Modesto','counter-sender-state':'CA','counter-sender-zip':'95354','counter-recipient-name':'Synthetic Shipping Receiver','counter-recipient-phone':'2125550198',destinationStreet:'10 Example Street',destinationCity:'New York',destinationState:'NY',destination:'10001',weightLb:'2',weightOz:'8',length:'12',width:'9',height:'6'};
  for(const[id,value]of Object.entries(fields)){if(id==='weightLb')await a.locator('#station-step-2').click();await a.locator('#'+id).fill(value);}
  await a.locator('#add-package-box').click();for(const[key,value]of Object.entries({weightLb:'5',weightOz:'0',length:'18',width:'13',height:'10'}))await a.locator('#box-2-'+key).fill(value);
  const values=p=>p.evaluate(async()=>({
   addresses:Object.fromEntries(['counter-sender-name','counter-sender-phone','counter-sender-street','counter-recipient-name','counter-recipient-phone','destinationStreet','destinationCity','destinationState','destination'].map(id=>[id,document.getElementById(id).value])),
   boxes:(await import('/packages-ui.mjs')).getPackageInputs()
  })),before=await values(a);
  const draft=a.locator('#shipment-draft');
  await a.locator('#shipment-draft-status').getByText('Draft saved',{exact:true}).waitFor();
  await a.locator('#staff-switch').click();await sign(a,'Shipping Blair','135790');
  ok(await a.locator('#counter-recipient-name').inputValue()===''&&await a.locator('#package-boxes>.package-box').count()===1,'Another employee cannot see the first employee’s unfinished shipping details');
  await a.locator('#staff-switch').click();await sign(a,'Shipping Alex','246810');
  await draft.getByRole('button',{name:'Continue shipment',exact:true}).click();
  const reviewDraft=draft.getByRole('button',{name:'Check details & get current prices',exact:true});
  await reviewDraft.waitFor();
  ok(JSON.stringify(await values(a))===JSON.stringify(before),'The original employee can recover both addresses, phones and unequal two-box measurements after switching');
  await reviewDraft.click();
  await a.locator('#station-step-3').click();await a.locator('.rate-option .select-quote').first().waitFor();await a.locator('.rate-option .select-quote').first().click();await a.locator('#ordinary-parcel').check();await a.locator('#fast-cash-received').waitFor();const prepared=await stats(),job=prepared.jobs[0];ok(prepared.buys===0&&prepared.spools.length===0&&job.packageCount===2,'Preparing the two-box quote saves details without buying or printing');
  await a.locator('#fast-cash-received').fill('150.00');const firstCart=(await call(a,'/api/register/carts')).body.carts.find(x=>x.lines.some(l=>l.shipping?.shipmentId===job.id));ok(firstCart.totalCents===12000,'Two boxes receive one $100 carrier cost plus one 20 percent markup');
  const checkout=a.locator('#checkout-dialog'),openSavedSale=checkout.getByRole('button',{name:'Open saved sale',exact:true}),register=a.locator('#register-dialog'),cash=register.locator('#register-cash-received'),registerClose=register.locator('.close-button');
  const matchingCarts=async p=>(await call(p,'/api/register/carts')).body.carts.filter(x=>x.lines.some(l=>l.shipping?.shipmentId===job.id));
  const exactUnpaid=async p=>{const carts=await matchingCarts(p);return carts.length===1&&carts[0].id===firstCart.id&&carts[0].status===firstCart.status&&carts[0].totalCents===firstCart.totalCents&&JSON.stringify(carts[0].lines)===JSON.stringify(firstCart.lines);};
  phase='switch employee with an unpaid shipment';
  await checkout.getByRole('button',{name:'Switch employee',exact:true}).click();phase='sign in to recover the shipment';
  await sign(a,'Shipping Casey','369852');phase='find the recovered shipment action';
  await openSavedSale.waitFor();
  ok(!await a.locator('#fast-cash-received').count(),'Changing employees offers the original saved sale instead of reusing unsubmitted cash');
  ok((await stats()).jobs.length===1&&await exactUnpaid(a),'Employee switch keeps one original prepared shipment and one exact unpaid cart');
  await openSavedSale.click();phase='inspect the recovered sale in the register';await cash.waitFor();
  ok(await cash.inputValue()===''&&await exactUnpaid(a),'Open saved sale shows the original total and lets the next employee enter cash afresh');
  await registerClose.click();await register.waitFor({state:'hidden'});
  phase='expire the employee session during checkout';
  // Revoke the real fixture session, then exercise the same access refresh
  // the checkout guard requests when its employee authorization expires.
  const revoked=await call(a,'/api/staff/sign-out',{});
  if(revoked.status!==200)throw Error('The fixture could not revoke the employee session.');
  phase='refresh the revoked checkout session';
  await a.evaluate(()=>document.dispatchEvent(new CustomEvent('shipsimple:staff-needed')));
  await a.locator('#staff-entry-dialog').waitFor();
  const expired=await call(a,'/api/register/carts',{requestId:crypto.randomUUID()});
  ok(expired.status===401&&expired.body.code==='STAFF_SIGN_IN_REQUIRED','Controlled expiry asks for a PIN and the revoked server session refuses sale writes');
  await sign(a,'Shipping Casey','369852');await openSavedSale.waitFor();
  ok(await exactUnpaid(a)&&(await stats()).buys===0,'Controlled expiry recovery still offers the exact unpaid sale without buying labels');
  phase='reopen the saved shipment from history';
  await a.locator('#checkout-close').click();await checkout.waitFor({state:'hidden'});
  await a.locator('#fast-more-summary').click();await a.locator('#station-history').click();
  await a.locator('.history-job').getByRole('button',{name:'Open shipment',exact:true}).click();await openSavedSale.waitFor();
  ok(await exactUnpaid(a)&&(await stats()).spools.length===0,'Shipment history reopens the exact unpaid sale without retyping or printing');
  await checkout.getByRole('button',{name:'Lock register',exact:true}).click();await a.locator('#staff-entry-dialog').waitFor();
  phase='move the saved sale to the second register';
  await b.bringToFront();
  await counterNav.open(b,'register');await idle(b);await b.getByRole('button',{name:'Unfinished sales',exact:true}).click();
  const moveRow=b.locator('[data-cart-id="'+firstCart.id+'"]');
  ok((await moveRow.innerText()).includes(f.nodes[0].name)&&(await moveRow.innerText()).includes('$120.00'),'Unfinished sales identifies the shipment by its source register and exact amount');
  await moveRow.getByRole('button',{name:'Move here',exact:true}).click();await b.locator('#register-cash-received').waitFor();
  const moved=(await call(b,'/api/register/carts/'+firstCart.id)).body,movedJob=(await stats()).jobs.find(saved=>saved.id===job.id);
  const lineAmounts=cart=>cart.lines.map(line=>[line.id,line.name,line.quantity,line.unitPriceCents,line.subtotalCents,line.shipping?.shipmentId]);
  const shipmentFacts=shipment=>[shipment.sender,shipment.destination,shipment.packages];
  ok(moved.id===firstCart.id&&moved.stationId===f.nodes[1].id&&moved.totalCents===12000&&JSON.stringify(lineAmounts(moved))===JSON.stringify(lineAmounts(firstCart)),'Second register moves the exact unpaid two-box sale and its total without re-entry');
  ok(movedJob.id===job.id&&movedJob.stationId===f.nodes[1].id&&JSON.stringify(shipmentFacts(movedJob.shipment))===JSON.stringify(shipmentFacts(job.shipment)),'The moved shipment keeps both names, addresses, phone numbers and each box’s original weight and dimensions');
  phase='check the original register after the move';
  await a.bringToFront();await sign(a,'Shipping Casey','369852');await checkout.waitFor({state:'visible'});
  const movedNotice=await checkout.locator('#shipment-result').getByText(/This shipment is at another register/).innerText();
  ok(movedNotice.includes(f.nodes[1].name)&&!await openSavedSale.isVisible()&&await a.locator('#fast-cash-buy').count()===0,'Source checkout names the destination register and removes payment controls after a move');
  ok((await stats()).buys===0&&(await call(b,'/api/register/sales')).body.sales.length===0,'Resuming a moved shipment never collects money, creates a second receipt or purchases labels');await a.locator('#checkout-close').click();
  phase='collect payment and print at the second register';
  await b.bringToFront();
  await b.locator('#register-dialog .close-button').click();await b.locator('#staff-switch').click();await sign(b,'Shipping Alex','246810');await counterNav.open(b,'register');await idle(b);await b.locator('#register-cash-received').fill('150.00');await b.locator('#register-pay-cash').click();await b.locator('.register-receipt-header').waitFor();const proof=(await call(b,'/api/register/shipping/'+job.id+'/payment')).body;const receipt=(await call(b,'/api/register/sales/'+proof.saleId+'/receipt')).body;ok(proof.paid&&receipt.cartId===firstCart.id&&receipt.actor.name==='Shipping Alex'&&receipt.stationId===f.nodes[1].id&&receipt.totalCents===12000&&receipt.changeCents===3000,'Moved shipping receipt records the original sale, employee who actually takes cash, and exact $30 change');
  await b.getByRole('button',{name:'Continue shipping labels',exact:true}).click();await b.locator('#shipment-result').waitFor();const beforeBuy=await stats();ok(beforeBuy.buys===0&&beforeBuy.spools.length===0,'Saved payment and Continue labels do not charge the carrier until the explicit buy action');await b.getByRole('button',{name:'Buy & print 2 paid labels',exact:true}).click();await b.locator('#checkout-title').getByText('Postage purchased',{exact:true}).waitFor();
  const bought=await stats();ok(bought.buys===1&&bought.spools.length===2&&bought.spools.every(s=>s.station===f.nodes[1].id&&s.printerName==='Packing desk Zebra'),'One grouped purchase queues both synthetic labels only to the destination Zebra');ok(bought.jobs[0].packageCount===2&&bought.jobs[0].labels.length===2&&bought.jobs[0].trackingNumber,'Both original box labels and tracking numbers are retained on one saved shipment');
  const drawerCash=[];for(const p of pages){await call(p,'/api/unlock',{pin:'824691'});drawerCash.push((await call(p,'/api/register/till')).body.current.expectedCashCents);await call(p,'/api/lock',{});}ok(JSON.stringify(drawerCash)===JSON.stringify([5000,14000,1000]),'Only the collecting register drawer changes; other registers retain their own starting cash');
  ok((await call(c,'/api/register/sales')).body.sales.length===1&&(await call(c,'/api/register/sales/'+proof.saleId+'/receipt')).body.actor.name==='Shipping Alex','Third register sees the same single named shipping receipt');
  await b.screenshot({path:'output/playwright/register218-shipping-paid-two-box.png',timeout:5000});
  ok(bought.staff.shifts.length===0,'Switching employees during entry and payment creates no clock-in or clock-out events');ok(!bought.outside&&!bought.nativeWrites&&errors.length===0&&blocked.length===0,'Shipping journey has no module errors or live network and device operations');
  return {passed:checks.length,failed:0,checks,errors,blocked,memoryOnly:true,controlledChecks:checks.filter(s=>s.startsWith('Controlled expiry')),physicalPrinter:false,pairingTlsAcceptance:false};
 }catch(error){return {passed:checks.length,failed:1,checks,error:`${phase}: ${error.stack||error.message}`,errors,blocked};}
}
