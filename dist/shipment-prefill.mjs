// Only reviewed parties are copied. Measurements and prices always start empty.
export async function prefillForwardingShipment(prefill,{getContext,announce}={}){
  const state=getContext()?.state;
  if(!state||state.staff?.signInRequired)throw Error('Sign in to the Windows counter before starting this shipment.');
  if(!prefill?.sender?.address||!prefill.destination?.address||JSON.stringify(prefill.origin)!==JSON.stringify(state.settings.origin))throw Error('The store or forwarding addresses changed. Reopen the forwarding request and review them first.');
  const $=id=>document.getElementById(id),work=['counter-sender-name','counter-recipient-name','destinationStreet','length','width','height'].some(id=>$(id)?.value.trim());
  if(work&&!window.confirm('Start this forwarding shipment and clear the current unfinished form? Saved shipments and receipts will stay saved.'))return false;
  $('confirm-reset').click();
  const sender=prefill.sender,to=prefill.destination;
  $('country').value=to.address.countryCode;$('country').dispatchEvent(new Event('change',{bubbles:true}));
  const values={'counter-sender-name':sender.name,'counter-sender-phone':sender.phone,'counter-sender-street':sender.address.streetLines[0],'counter-sender-street2':sender.address.streetLines[1]||'','counter-sender-city':sender.address.city,'counter-sender-state':sender.address.state,'counter-sender-zip':sender.address.postalCode,'counter-recipient-name':to.name,'counter-recipient-company':to.company||'','counter-recipient-phone':to.phone,'counter-recipient-email':to.email||'',destinationStreet:to.address.streetLines[0],destinationStreet2:to.address.streetLines[1]||'',destinationCity:to.address.city,destinationState:to.address.state,destination:to.address.postalCode};
  for(const[id,value]of Object.entries(values)){if(!$(id))continue;$(id).value=value||'';$(id).dispatchEvent(new Event('input',{bubbles:true}));}
  $('addressType').value=to.address.residential?'residential':'commercial';$('addressType').dispatchEvent(new Event('input',{bubbles:true}));
  for(const id of ['weightLb','weightOz','length','width','height','declaredValue']){$(id).value='';$(id).dispatchEvent(new Event('input',{bubbles:true}));}
  $('counter-sender-name').focus();announce?.('Forwarding names and addresses are ready. Review them, then weigh and measure every actual outgoing box.');return true;
}
