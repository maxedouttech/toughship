async page=>{
 const c=page.context(),out=c.__theme216;await page.setViewportSize({width:1366,height:900});
 await page.locator('#fast-more-summary').click();await page.locator('body').ariaSnapshot();
 out.menu=await c.__theme216Inspect('.fast-more-content','More tools baseline');
 await page.screenshot({path:'output/playwright/theme216-explore-menu-light.png'});
 await page.evaluate(()=>{document.documentElement.dataset.counterTheme='dark';document.documentElement.dataset.counterLarge='true';});
 out.darkMenu=await c.__theme216Inspect('.fast-more-content','More tools baseline dark large');
 await page.screenshot({path:'output/playwright/theme216-explore-menu-dark-large.png'});
 return {menu:out.menu.controls.map(({id,label,disabled,hidden})=>({id,label,disabled,hidden})),lightContrast:out.menu.contrast,darkContrast:out.darkMenu.contrast,lightIcons:out.menu.icons.filter(x=>x.overlap),darkIcons:out.darkMenu.icons.filter(x=>x.overlap),overflow:out.darkMenu.overflow};
}
