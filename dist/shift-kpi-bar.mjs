import {formatMoney} from './quote-core.mjs';
import {privateViewAllowed,privateViewIdentity} from './private-view-scope.mjs';
import {staffNavigationAllows} from './staff-policy-core.mjs';

const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};

export function initShiftKpiBar({api,getContext,openRegister,openCustomerAccounts,openShipments}={}){
  const shell=document.querySelector('main.shell');
  if(!shell||document.getElementById('shift-kpi-bar'))return;
  const bar=el('section',undefined,'shift-kpi-bar');
  bar.id='shift-kpi-bar';
  bar.setAttribute('aria-label','Live shift summary');
  bar.hidden=true;

  const pill=(label,id,onClick)=>{
    const btn=el('button',undefined,'shift-kpi-pill');
    btn.type='button';
    btn.id=id;
    const key=el('span',label,'shift-kpi-label');
    const val=el('strong','0','shift-kpi-value');
    btn.append(key,val);
    if(onClick)btn.addEventListener('click',onClick);
    return {btn,val};
  };

  const sales=pill('Paid sales','kpi-paid-sales',()=>openRegister?.({history:true}));
  const carts=pill('Open carts','kpi-open-carts',()=>openRegister?.({drafts:true}));
  carts.btn.title='Unfinished sales with items across all registers';
  const labels=pill('Labels to print','kpi-unfulfilled-labels',()=>openShipments?.());
  const ar=pill('Open A/R','kpi-open-ar',()=>openCustomerAccounts?.({tab:'invoices'}));
  const till=pill('Drawer','kpi-till-status',()=>openRegister?.({till:true}));

  bar.append(sales.btn,carts.btn,labels.btn,ar.btn,till.btn);
  const intro=shell.querySelector('.intro');
  if(intro)intro.before(bar);
  else shell.prepend(bar);

  let timer,revision=0;
  function currentKey(){
    const s=getContext?.()?.state;
    if(!s?.register || !privateViewAllowed(s) || !staffNavigationAllows(s.staff,'counter') ||
       document.body.dataset.staffEntryRequired==='true')return null;
    return privateViewIdentity(s);
  }
  function render(reg){
    if(!currentKey() || !reg){
      bar.hidden=true;
      return;
    }
    bar.hidden=false;
    const ca=getContext().state.customerAccounts||{};
    sales.val.textContent=String(reg.saleCount??0);
    const openCarts=reg.unfinishedSaleCount??reg.openCartCount??0;
    carts.val.textContent=String(openCarts);
    carts.btn.classList.toggle('is-highlight',openCarts>0);
    const pendingLabels=reg.unfulfilledShippingCount??0;
    labels.val.textContent=String(pendingLabels);
    labels.btn.classList.toggle('is-warn',pendingLabels>0);
    const unpaidCount=ca.unpaidInvoiceCount??0;
    const arCents=ca.balanceCents??0;
    ar.val.textContent=unpaidCount?`${unpaidCount} · ${formatMoney(arCents)}`:'$0.00';
    ar.btn.classList.toggle('is-highlight',arCents>0);
    const drawerOpen=reg.till?.open===true;
    till.val.textContent=drawerOpen?'Open':'Closed';
    till.btn.classList.toggle('is-good',drawerOpen);
  }

  // A scan can publish several view changes. Refresh only the register summary
  // and discard late replies after another change, a lock, or a staff switch.
  function refresh(event){
    clearTimeout(timer);
    const request=++revision,key=currentKey();
    if(!key || event?.detail?.locking){bar.hidden=true;return;}
    timer=setTimeout(async()=>{
      if(request!==revision || key!==currentKey())return;
      try{
        const reg=await api('/api/register/state',undefined,'GET');
        if(request===revision && key===currentKey())render(reg);
      }catch{
        if(request===revision)bar.hidden=true;
      }
    },120);
  }
  document.addEventListener('shipsimple:state',()=>render(getContext()?.state?.register));
  for(const ev of ['staff','staff-entry','sale-paid','register-paid','register-view','job-saved','till-changed']){
    document.addEventListener('shipsimple:'+ev,refresh);
  }
  document.addEventListener('shipsimple:shared-update',event=>{
    if(event.detail?.domains?.some(domain=>domain==='all'||domain==='register'))refresh();
  });
  render(getContext?.()?.state?.register);
}
