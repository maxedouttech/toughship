import {formatMoney} from './quote-core.mjs';

const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};

export function initShiftKpiBar({getContext,openRegister,openCustomerAccounts,openShipments}={}){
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

  const sales=pill('Paid sales','kpi-paid-sales',()=>openRegister?.({}));
  const carts=pill('Open carts','kpi-open-carts',()=>openRegister?.({drafts:true}));
  const labels=pill('Labels to print','kpi-unfulfilled-labels',()=>openShipments?.());
  const ar=pill('Open A/R','kpi-open-ar',()=>openCustomerAccounts?.({tab:'invoices'}));
  const till=pill('Drawer','kpi-till-status',()=>openRegister?.({till:true}));

  bar.append(sales.btn,carts.btn,labels.btn,ar.btn,till.btn);
  const intro=shell.querySelector('.intro');
  if(intro)intro.before(bar);
  else shell.prepend(bar);

  function render(){
    const s=getContext?.()?.state;
    if(!s||s.staff?.signInRequired||!s.register){
      bar.hidden=true;
      return;
    }
    bar.hidden=false;
    const reg=s.register;
    const ca=s.customerAccounts||{};
    sales.val.textContent=String(reg.saleCount??0);
    carts.val.textContent=String(reg.openCartCount??0);
    carts.btn.classList.toggle('is-highlight',(reg.openCartCount??0)>0);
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

  for(const ev of ['shipsimple:state','shipsimple:staff','shipsimple:sale-paid','shipsimple:job-saved']){
    document.addEventListener(ev,render);
  }
  render();
}
