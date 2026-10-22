// These are service-name shortcuts, never quotes or availability checks.
// Staff must match a service and final price actually shown by the carrier.
// Official source pages and review date are recorded in docs/Carrier-Service-Names.md.
const OTHER='__other__';
const SERVICES={
  dhl:{
    domestic:['DHL Express Domestic'],
    international:['DHL Express Worldwide','DHL Express 12:00','DHL Express 9:00','DHL Express 10:30','DHL Express Envelope']
  },
  fedex:{
    domestic:['FedEx Ground','FedEx Home Delivery','FedEx Express Saver','FedEx 2Day','FedEx 2Day A.M.','FedEx Standard Overnight','FedEx Priority Overnight','FedEx First Overnight'],
    international:['FedEx International Economy','FedEx International Priority','FedEx International Priority Express','FedEx International First','FedEx International Connect Plus']
  },
  ups:{
    domestic:['UPS Ground','UPS 3 Day Select','UPS 2nd Day Air','UPS 2nd Day Air A.M.','UPS Next Day Air Saver','UPS Next Day Air','UPS Next Day Air Early'],
    international:['UPS Worldwide Expedited','UPS Worldwide Saver','UPS Worldwide Express','UPS Worldwide Express Plus','UPS Worldwide Economy']
  },
  usps:{
    domestic:['USPS Ground Advantage','Priority Mail','Priority Mail Express','Media Mail'],
    international:['Priority Mail International','Priority Mail Express International','First-Class Package International Service']
  }
};
const normalize=(value,carrier)=>String(value||'').toLowerCase().replace(/[®™]/g,'').replace(new RegExp(`^${carrier}\\s+`),'').replace(/[^a-z0-9]/g,'');
function serviceNames(carrier,country){
  const names=[...SERVICES[carrier][country==='US'?'domestic':'international']];
  if(carrier==='fedex'&&country==='CA')names.unshift('FedEx International Ground');
  if(carrier==='ups'&&['CA','MX'].includes(country))names.unshift('UPS Standard');
  return names;
}
const allNames=carrier=>[...SERVICES[carrier].domestic,...SERVICES[carrier].international,...(carrier==='fedex'?['FedEx International Ground']:carrier==='ups'?['UPS Standard']:[])];
let initialized=false;

export function initServicePickers(){
  if(initialized)return;
  const country=document.getElementById('country');
  if(!country||!document.getElementById('service-ups'))return;
  initialized=true;
  const pickers=[];
  for(const carrier of Object.keys(SERVICES)){
    const input=document.getElementById(`service-${carrier}`),custom=input?.closest('label');
    if(!input||!custom)continue;
    const wrapper=document.createElement('div');wrapper.className='service-picker';
    const label=document.createElement('label');label.htmlFor=`service-choice-${carrier}`;label.textContent='Shipping service';
    const select=document.createElement('select');select.id=label.htmlFor;
    select.setAttribute('aria-describedby',`service-hint-${carrier}`);label.append(select);
    const hint=document.createElement('small');hint.id=`service-hint-${carrier}`;hint.className='service-picker-hint';
    custom.before(wrapper);wrapper.append(label,hint,custom);custom.classList.add('service-custom');
    for(const child of [...custom.childNodes])if(child.nodeType===Node.TEXT_NODE)child.remove();
    custom.prepend(document.createTextNode('Other service name — copy it from the carrier'));
    input.placeholder='Type the service shown on the carrier quote';
    const picker={carrier,input,custom,select,hint,names:[],country:'',customChosen:false,lastValue:input.value,writing:false};
    pickers.push(picker);
    select.addEventListener('change',()=>{
      const selected=select.value;
      picker.customChosen=selected===OTHER;
      // Choosing Other starts a fresh name. Never leave an old preset hidden behind it.
      input.value=selected===OTHER?'':selected;
      picker.lastValue=input.value;picker.writing=true;
      input.dispatchEvent(new Event('input',{bubbles:true}));
      picker.writing=false;sync(picker);
      if(selected===OTHER)input.focus();
    });
    input.addEventListener('input',()=>sync(picker));
  }
  function sync(picker){
    const {input,select,custom,carrier,hint}=picker,countryCode=country.value||'US';
    if(picker.country!==countryCode){
      picker.country=countryCode;picker.names=serviceNames(carrier,countryCode);
      select.replaceChildren(new Option('Choose a service',''));
      const group=document.createElement('optgroup');group.label=countryCode==='US'?'U.S. services':'International services';
      for(const name of picker.names)group.append(new Option(name,name));
      select.append(group,new Option('Other service / type it',OTHER));
    }
    const value=input.value.trim();
    if(!value&&picker.lastValue&&!picker.writing)picker.customChosen=false;
    const match=picker.names.find(name=>normalize(name,carrier)===normalize(value,carrier));
    const editingCustom=picker.customChosen&&document.activeElement===input;
    select.value=value?(match&&!editingCustom?match:OTHER):(picker.customChosen?OTHER:'');
    custom.hidden=select.value!==OTHER;
    picker.lastValue=input.value;
    hint.textContent=carrier==='dhl'&&countryCode==='US'
      ?'Use only a service offered for this shipment on DHL. Domestic service has account and location limits.'
      :select.value==='Media Mail'
        ?'Media Mail is for eligible books and media only. Confirm the contents with USPS.'
        :'Match the service and final total shown on the carrier website.';
  }
  const syncAll=()=>pickers.forEach(sync);
  function destinationChanged(){
    for(const picker of pickers){
      const value=picker.input.value.trim(),names=serviceNames(picker.carrier,country.value||'US');
      // The app normally clears quotes first. Also protect change-only integrations
      // from retaining a known domestic preset in an international service picker.
      if(value&&allNames(picker.carrier).some(name=>normalize(name,picker.carrier)===normalize(value,picker.carrier))&&!names.some(name=>normalize(name,picker.carrier)===normalize(value,picker.carrier))){
        picker.input.value='';picker.customChosen=false;
        picker.input.dispatchEvent(new Event('input',{bubbles:true}));
      }
      sync(picker);
    }
  }
  country.addEventListener('input',destinationChanged);country.addEventListener('change',destinationChanged);
  document.addEventListener('shipsimple:manual-selection',syncAll);
  document.getElementById('confirm-reset')?.addEventListener('click',()=>{
    for(const picker of pickers)picker.customChosen=false;
    syncAll();
  });
  syncAll();
}
