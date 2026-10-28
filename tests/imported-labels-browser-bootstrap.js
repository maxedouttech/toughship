async page=>{
  const context=page.context();context.__ilErrors=[];context.__ilBlocked=[];page.on('pageerror',error=>context.__ilErrors.push(error.message));context.on('page',created=>created.on('pageerror',error=>context.__ilErrors.push(error.message)));
  await context.route('**/*',async route=>{const request=route.request(),url=new URL(request.url());if(url.origin!=='http://127.0.0.1:4173'){context.__ilBlocked.push(url.origin);return route.abort();}const headers={...request.headers(),host:'127.0.0.1:4214'};if(headers.origin)headers.origin='http://127.0.0.1:4214';if(headers.referer)headers.referer=headers.referer.replace(url.origin,'http://127.0.0.1:4214');await route.fulfill({response:await route.fetch({url:'http://127.0.0.1:4214'+url.pathname+url.search,headers})});});
  await page.setViewportSize({width:1440,height:1050});await page.goto('http://127.0.0.1:4173/');await page.locator('#station-utilities').waitFor();
}
