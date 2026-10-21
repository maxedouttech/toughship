async (page) => {
  const checks=[];const assert=(ok,message)=>{if(!ok)throw Error(message);checks.push(message);};
  await page.goto('http://127.0.0.1:4187');
  let latest=[];const held=[];
  await page.route('**/api/rates',async route=>{const response=await route.fetch();const data=await response.json();latest=data.quotes.map(q=>({...q,environment:'production',warnings:['ISOLATED BROWSER RACE FIXTURE — never use for a customer.']}));await route.fulfill({json:{...data,quotes:latest}});});
  await page.route('**/api/quote',route=>new Promise(resolve=>{held.push({route,resolve,id:route.request().postDataJSON().id});}));
  const release=async index=>{const request=held[index],q=latest.find(q=>q.id===request.id);await request.route.fulfill({json:{...q,copyAmount:(q.totalCents/100).toFixed(2),shippingNote:'ISOLATED QA TEST'}});request.resolve();};
  const waitHeld=async count=>{for(let i=0;i<100&&held.length<count;i++)await new Promise(resolve=>setTimeout(resolve,20));assert(held.length>=count,`Test intercepted selection ${count}`);};
  const tick=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.getByRole('textbox',{name:'To ZIP code',exact:true}).fill('10001');await page.getByRole('textbox',{name:'Destination city',exact:true}).fill('New York');await page.getByRole('textbox',{name:'State / province',exact:true}).fill('NY');await page.getByRole('spinbutton',{name:'Pounds lb',exact:true}).fill('2');for(const [id,value]of [['length','12'],['width','9'],['height','6']])await page.locator('#'+id).fill(value);
  await page.getByRole('button',{name:'Find shipping prices →',exact:true}).click();await page.locator('#rate-options article').first().waitFor();
  await page.locator('#rate-options article').first().getByRole('button').click();await waitHeld(1);await page.locator('#height').fill('7');await release(0);await tick();
  assert(await page.locator('#auto-price-content').isHidden(),'A late selection response cannot restore the old price after a package edit');
  await page.getByRole('button',{name:'Find shipping prices →',exact:true}).click();await page.locator('#rate-options article').first().waitFor();
  const choices=page.locator('#rate-options article');await choices.nth(0).getByRole('button').click();await waitHeld(2);await choices.nth(1).getByRole('button').click();await waitHeld(3);const second=latest.find(q=>q.id===held[2].id);
  await release(2);await tick();await release(1);await tick();
  assert(await page.locator('#auto-total').textContent()===`$${(second.totalCents/100).toFixed(2)}`,'The latest selected service wins when replies arrive out of order');
  await page.unrouteAll({behavior:'wait'});await page.reload();
  return {passed:checks.length,checks};
}
