async page=>{
 const context=page.context(),fixture=context.__setupGuideFixture,checks=[],errors=[],blocked=[],others=[];
 if(!fixture?.memoryOnly||fixture.nodes.some(node=>['4173','4174'].includes(String(node.port))))throw Error('Use allocated setup-guide memory fixtures');
 const ok=(value,message)=>{if(!value)throw Error(message);checks.push(message);},allowed=new Set(fixture.nodes.map(node=>node.origin));
 const protect=async c=>{c.on('page',p=>p.on('pageerror',error=>errors.push(error.message)));await c.route('**/*',route=>{const url=new URL(route.request().url());if(allowed.has(url.origin)||url.protocol==='data:')return route.continue();blocked.push(url.origin);return route.abort();});};
 const request=(p,path,payload)=>p.evaluate(async({path,payload})=>{const session=await fetch('/api/session').then(r=>r.json()),response=await fetch(path,{method:payload===undefined?'GET':'POST',headers:payload===undefined?{}:{'content-type':'application/json','x-csrf-token':session.csrfToken},...(payload===undefined?{}:{body:JSON.stringify(payload)})});return {status:response.status,body:await response.json()};},{path,payload});
 context.__setupGuideSafety={passed:0,checks,errors,blocked};page.setDefaultTimeout(10000);await protect(context);
 try{
  for(const kind of ['legacy','client','blocked']){
   const node=fixture.nodes.find(node=>node.kind===kind),c=await context.browser().newContext({viewport:{width:1366,height:900}});others.push(c);await protect(c);const p=await c.newPage();await p.goto(node.origin+'/');await p.waitForFunction(async()=>!!(await import('/connected.mjs')).getContext().state);await p.waitForTimeout(350);
   const initial=(await request(p,'/api/qa-setup-guide/status')).body,status=(await request(p,'/api/setup-guide/status')).body;
   ok(status.autoOpen===false,'The '+kind+' profile does not automatically start a new-store setup');
   ok(!await p.locator('#setup-guide-dialog').isVisible(),'The '+kind+' counter is not interrupted by the guide');
   ok(initial.setupWrites===0&&initial.progressWrites===0&&initial.businessWrites===0,'Opening the '+kind+' profile makes no setup or business write');
   if(kind==='legacy'){
    ok(status.ownerRequired===true&&!status.progress&&!status.steps,'Locked legacy status reveals no private setup checklist');
    ok(initial.cart?.lines?.reduce((sum,line)=>sum+line.unitPriceCents*line.quantity,0)===500&&initial.cart?.lines?.[0]?.name==='Subscription'&&initial.cartHash===initial.baseline.cart,'The existing five-dollar Subscription cart is unchanged');
    await p.goto(node.origin+'/?setup=1');await p.locator('#setup-guide-dialog').waitFor();const after=(await request(p,'/api/qa-setup-guide/status')).body;
    ok(after.cartHash===after.baseline.cart&&after.registerHash===after.baseline.register,'Manually reopening setup preserves existing carts and financial records');
   }
   if(kind==='client')ok(status.station?.id===node.stationId&&status.station?.shared===true,'A companion retains its own authenticated station identity');
   if(kind==='blocked'){
    ok(status.blocked===true&&!!status.blockedReason,'Recovery status explains why setup cannot continue');
    await p.goto(node.origin+'/?setup=1');await p.locator('#setup-guide-dialog').waitFor();const body=await p.locator('#setup-guide-dialog').innerText();ok(/recover|review|finish/i.test(body),'The blocked guide gives a plain recovery instruction');
   }
   const final=(await request(p,'/api/qa-setup-guide/status')).body;ok(final.external===0&&final.printers===0&&final.prints===0&&final.networkWrites===0&&final.backupWrites===0,'The '+kind+' guide touches no carrier, device, pairing or backup action');await c.close();others.pop();
  }
  ok(errors.length===0&&blocked.length===0,'Setup safety scenarios have no page error or external browser request');const result={passed:checks.length,checks,errors,blocked,memoryOnly:true,realStoreTouched:false};context.__setupGuideSafety=result;return result;
 }catch(error){context.__setupGuideSafety={passed:checks.length,failed:1,error:error.message,checks,errors,blocked,memoryOnly:true};throw error;}finally{for(const c of others)await c.close().catch(()=>{});}
}

