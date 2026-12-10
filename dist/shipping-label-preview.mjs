const el=(tag,text,css)=>{
  const n=document.createElement(tag);
  if(text) n.textContent=text;
  if(css) n.className=css;
  return n;
};
let active;

export function closeLabelPreview(){active?.close();}

function addressBlock(title,lines){
  const block=el('div',null,'label-proof-address'),list=el('div');
  block.append(el('small',title),list);
  for(const line of lines?.length?lines:['Address unavailable'])list.append(el('div',line));
  return block;
}

export function labelPreviewButton({count,load,current,identity,title='Preview label'}){
  const trigger=el('button',title,'secondary-button shipping-preview-trigger');
  trigger.type='button';
  trigger.addEventListener('click',()=>{
    if(!current())return;
    closeLabelPreview();
    const session=identity(),dialog=el('dialog',null,'shipping-preview-dialog');
    active=dialog;
    dialog.setAttribute('aria-labelledby','shipping-preview-title');
    const heading=el('header'),h=el('h2','Label preview'),close=el('button','Close','secondary-button');
    h.id='shipping-preview-title';close.type='button';close.addEventListener('click',()=>dialog.close());
    heading.append(h,close);dialog.append(heading);
    const regular=Number.isInteger(count)&&count>0?count:1;
    const select=el('select');
    if(regular>1){
      const label=el('label','Choose a box');for(let n=1;n<=regular;n++)select.add(new Option('Box '+n+' of '+regular,String(n)));
      label.append(select);dialog.append(label);
    }
    const live=el('p',null,'label-preview-note'),content=el('div');live.setAttribute('role','status');dialog.append(live,content);
    let controller;
    const valid=()=>dialog.open&&trigger.isConnected&&current()&&identity()===session;
    const check=()=>{if(!valid()&&dialog.open)dialog.close();};
    async function show(){
      controller?.abort();controller=new AbortController();
      const {signal}=controller;
      live.textContent='Opening preview…';content.replaceChildren();
      try{
        const value=await load(Number(select.value)||1,signal);
        if(signal.aborted||!valid()){check();return;}
        const {image,kind,returnTo,deliverTo,carrier,service,sequence,tracking,box,note}=value;
        live.textContent=kind==='purchased'?'Preview of the saved carrier label. The printed original can look slightly different.':kind==='test'?'EasyPost test label. This sample has no postage value.':kind==='draft'?'Check the addresses before buying postage. The carrier creates the final label after purchase.':note||'Only the saved shipping details are available.';
        const fig=el('figure',null,'shipping-proof');
        if(image&&(kind==='purchased'||kind==='test')){
          const img=el('img');
          img.alt='Saved '+(carrier||'carrier')+' shipping label for box '+sequence+' of '+regular;
          img.src='data:image/png;base64,'+image;
          fig.append(img);
        }else{
          const paper=el('div',null,'label-proof-paper'),top=el('div',null,'label-proof-top');
          top.append(el('strong',kind==='draft'?'Address proof':'Shipping details'),el('span','Box '+sequence+' of '+regular));
          paper.append(top,addressBlock('RETURN TO',returnTo),addressBlock('SHIP TO',deliverTo));
          fig.append(paper);
        }
        const caption=el('figcaption'),data=[service,box?.weight?.pounds?box.weight.pounds+' lb':'',tracking?'Tracking '+tracking:''].filter(Boolean);
        if(data.length){caption.textContent=data.join(' · ');fig.append(caption);}
        content.append(fig);
      }catch(e){if(!signal.aborted&&valid())live.textContent=e?.message||'Close the preview and reopen the saved shipment to try again.';}
    }
    select.addEventListener('change',show);
    const timer=setInterval(check,200);
    const closeOnSignIn=()=>dialog.close();
    document.addEventListener('shipsimple:staff-needed',closeOnSignIn);
    document.addEventListener('shipsimple:state',check);
    dialog.addEventListener('close',()=>{
      clearInterval(timer);controller?.abort();content.replaceChildren();
      document.removeEventListener('shipsimple:staff-needed',closeOnSignIn);
      document.removeEventListener('shipsimple:state',check);
      dialog.remove();
      if(active===dialog)active=null;
      if(trigger.isConnected&&current()&&identity()===session)trigger.focus();
    },{once:true});
    document.body.append(dialog);dialog.showModal();show();
  });
  return trigger;
}
