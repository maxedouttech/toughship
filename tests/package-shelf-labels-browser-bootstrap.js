async page=>{
 const context=page.context();context.__shelfErrors=[];context.__shelfBlocked=[];page.on('pageerror',error=>context.__shelfErrors.push(error.message));
 // The launcher replaces this token from the fixture's allocated free port.
 const ownedOrigin='http://127.0.0.1:__SHELF_QA_PORT__';
 await context.route('**/*',async route=>{const req=route.request(),url=new URL(req.url());if(url.origin!=='http://127.0.0.1:4173'){context.__shelfBlocked.push(url.origin);return route.abort();}const headers={...req.headers(),host:ownedOrigin.slice(7)};if(headers.origin)headers.origin=ownedOrigin;if(headers.referer)headers.referer=headers.referer.replace(url.origin,ownedOrigin);await route.fulfill({response:await route.fetch({url:ownedOrigin+url.pathname+url.search,headers})});});
 await page.setViewportSize({width:1440,height:1050});await page.goto('http://127.0.0.1:4173/');await page.locator('#station-mail-services').waitFor({state:'visible'});
}
