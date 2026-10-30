async page=>{
 const c=page.context(),checks=[],ok=(v,s)=>{if(!v)throw Error(s);checks.push(s);};
 try{
  await page.evaluate(()=>{const dialog=document.createElement('dialog');dialog.id='theme216-negative-control';dialog.style.cssText='width:400px;max-width:80vw;background:white;color:black';dialog.innerHTML='<p style="color:#fff!important;background:#fff!important">Injected unreadable text</p><input type="file"><button id="theme216-overflow" style="position:fixed;left:calc(100vw + 10px)">Injected overflow</button><button id="theme216-overlap" style="position:relative"><svg class="ss-icon" style="position:absolute;left:0;top:0;width:100%;height:100%"></svg><span>Injected overlap</span></button>';document.body.append(dialog);dialog.querySelector('p').style.setProperty('color','#fff','important');dialog.querySelector('p').style.setProperty('background','#fff','important');const outside=dialog.querySelector('#theme216-overflow');outside.style.setProperty('position','fixed','important');outside.style.setProperty('left','calc(100vw + 10px)','important');const svg=dialog.querySelector('svg');for(const [key,value]of Object.entries({position:'absolute',left:'0',top:'0',width:'100%',height:'100%'}))svg.style.setProperty(key,value,'important');dialog.querySelector('#theme216-overlap').style.setProperty('position','relative','important');dialog.showModal();});
  const result=await c.__theme216Inspect('#theme216-negative-control','Injected checker controls');
  ok(result.contrast.some(x=>x.text==='Injected unreadable text'&&x.ratio===1),'Contrast checker rejects injected white-on-white text');
  ok(result.unlabelled.some(x=>x.tag==='INPUT'),'Accessible-name checker rejects an injected unlabelled file input');
  ok(result.overflow.some(x=>x.id==='theme216-overflow'),'Layout checker rejects an injected control outside the viewport');
  ok(result.icons.some(x=>x.id==='theme216-overlap'&&x.overlap),'Icon checker rejects an injected icon over its text');
  return {controlledPassed:checks.length,checks};
 }finally{await page.evaluate(()=>document.getElementById('theme216-negative-control')?.remove());}
}

