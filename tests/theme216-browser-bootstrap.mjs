async page=>{
 const context=page.context(),origin=new URL(page.url()).origin;
 if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)||['4173','4174'].includes(new URL(origin).port))throw Error('Allocated memory-only fixture required');
 context.__theme216={checks:[],findings:[],coverage:[],errors:[],blocked:[],origin};
 page.setDefaultTimeout(6500);
 page.on('pageerror',error=>context.__theme216.errors.push(error.message));
 await context.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();context.__theme216.blocked.push(route.request().url());return route.abort();});
 context.__theme216Inspect=async(selector,label)=>{
  await new Promise(resolve=>setTimeout(resolve,200));const result=await page.locator(selector).evaluate(root=>{
   const visible=n=>{const s=getComputedStyle(n),r=n.getBoundingClientRect();return !!n.getClientRects().length&&s.visibility!=='hidden'&&s.display!=='none'&&r.width>0&&r.height>0;};
   const rgb=s=>{const a=s.match(/[\d.]+/g)?.map(Number);return a?.length>=3?[...a.slice(0,3),a[3]??1]:null;};
   const over=(a,b)=>[0,1,2].map(i=>a[i]*a[3]+b[i]*(1-a[3])).concat(1);
   const lum=c=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
   const background=n=>{const nodes=[];for(let p=n;p;p=p.parentElement)nodes.unshift(p);let bg=[255,255,255,1];for(const p of nodes){const c=rgb(getComputedStyle(p).backgroundColor);if(c)bg=over(c,bg);}return bg;};
   const contrast=[],unlabelled=[],overflow=[],icons=[],controls=[],clippedControls=[];
   for(const n of root.querySelectorAll('*')){
    if(!visible(n))continue;const s=getComputedStyle(n),r=n.getBoundingClientRect();
    if(n.matches('button,input,select,textarea,summary')){
     const label=(n.getAttribute('aria-label')||n.labels?.[0]?.textContent||n.textContent||'').replace(/\s+/g,' ').trim();
     controls.push({id:n.id,tag:n.tagName,label,disabled:!!n.disabled,hidden:!!n.closest('[hidden]'),rect:r.toJSON()});
     if(!label&&!(n.type==='hidden'))unlabelled.push({id:n.id,tag:n.tagName});
    }
    if(n.matches('button,summary')){
     const svg=n.querySelector(':scope > .ss-icon'),t=[...n.childNodes].find(x=>x.nodeType===3&&x.textContent.trim())||[...n.children].find(x=>!x.matches('svg,.ss-icon,[aria-hidden=true]'));
     if(svg&&t){const a=svg.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(t);const text=[...range.getClientRects()].filter(x=>x.width>0&&x.height>0);if(text.length)icons.push({id:n.id,label:n.textContent.trim().slice(0,60),overlap:text.some(b=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1),icon:a.toJSON(),text:text.map(x=>x.toJSON())});}
    }
    if(n.closest('[disabled],[aria-disabled=true]'))continue;
    const direct=[...n.childNodes].some(x=>x.nodeType===3&&x.textContent.trim());
    if(!direct&&!n.matches('input,textarea'))continue;
    if(n.matches('input,textarea')&&!n.value)continue;
    const color=rgb(s.color);if(!color)continue;const bg=background(n),fg=over(color,bg),ratio=(Math.max(lum(fg),lum(bg))+.05)/(Math.min(lum(fg),lum(bg))+.05),large=parseFloat(s.fontSize)>=24||parseFloat(s.fontSize)>=18.66&&Number(s.fontWeight)>=700;
    if(ratio<(large?3:4.5)-.015)contrast.push({id:n.id,tag:n.tagName,classes:typeof n.className==='string'?n.className:'',text:(n.value||n.textContent).trim().slice(0,90),ratio:Math.round(ratio*100)/100,color:s.color,background:bg.slice(0,3),font:s.fontSize,weight:s.fontWeight});
   }
   for(const n of [root,...root.querySelectorAll('button,input,select,textarea')]){if(!visible(n))continue;const r=n.getBoundingClientRect();if(r.left<-2||r.right>innerWidth+2){let clip=false;for(let p=n.parentElement;p&&p!==root.parentElement;p=p.parentElement){if(['auto','scroll','hidden','clip'].includes(getComputedStyle(p).overflowX)&&p.scrollWidth>p.clientWidth+2){clip=true;break;}}(clip?clippedControls:overflow).push({id:n.id,text:n.textContent.trim().slice(0,60),left:r.left,right:r.right});}}
   return {id:root.id,theme:document.documentElement.dataset.counterTheme,large:document.documentElement.dataset.counterLarge,width:innerWidth,height:innerHeight,rect:root.getBoundingClientRect().toJSON(),scrollWidth:root.scrollWidth,clientWidth:root.clientWidth,documentOverflow:document.documentElement.scrollWidth>innerWidth+2,documentWidth:document.documentElement.scrollWidth,documentOutside:[...document.querySelectorAll('body *')].filter(n=>n.tagName!=='OPTION'&&n.getClientRects().length&&n.getBoundingClientRect().right>innerWidth+2).slice(0,18).map(n=>({id:n.id,tag:n.tagName,cls:typeof n.className==='string'?n.className:'',right:n.getBoundingClientRect().right,visible:getComputedStyle(n).visibility})),contrast,unlabelled,overflow,clippedControls,icons,controls};
  });
  context.__theme216.coverage.push({label,...result});return result;
 };
 return {ready:true,origin};
}
