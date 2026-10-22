// Isolated DOM fixture only. Invented addresses; no carrier, label purchase or printer.
async page=>{
 await page.goto('http://127.0.0.1:4191/testing/multi-box-fixture.html');await page.waitForFunction(()=>typeof window.fillQuoteFields==='function');
 return page.evaluate(()=>{
  const checks=[],assert=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);};
  const warning='Enter/check store ship-from and customer return address separately on carrier website.';
  window.shipment.customReturnAddress=true;
  window.shipment.originDetails={streetLines:['123 Store Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US'};
  function addAddresses(){
   const form=document.getElementById('carrier-form');
   for(const [id,heading]of [['from','Ship From'],['origin','Physical Origin'],['sender','Sender'],['shipper','Shipper'],['return','Return address']]){
    const section=document.createElement('fieldset');section.id=id+'-address';
    section.innerHTML='<legend>'+heading+'</legend><label>Street address<input id="'+id+'Street" value="987 PRIVATE RETURN"></label><label>City<input id="'+id+'City" value="PRIVATE CITY"></label><label>State<input id="'+id+'State" value="TX"></label><label>Postal code<input id="'+id+'PostalCode" value="90210"></label><label>Customer name<input id="'+id+'Name" value="PRIVATE NAME"></label><label>Phone<input id="'+id+'Phone" value="2095550199"></label>';
    form.prepend(section);
   }
  }
  function untouched(){return [...document.querySelectorAll('fieldset[id$="-address"] input')].every(input=>input.value===({Street:'987 PRIVATE RETURN',City:'PRIVATE CITY',State:'TX',PostalCode:'90210',Name:'PRIVATE NAME',Phone:'2095550199'}[input.id.replace(/^(from|origin|sender|shipper|return)/,'')]));}
  for(const mode of ['multi','single']){
   window.resetFixture(mode);addAddresses();
   const target=mode==='multi'?{scope:'shipment'}:{scope:'box',packageSequenceNumber:2};
   const fill=window.fillQuoteFields(window.shipment,target);
   assert(fill.complete&&untouched(),mode+': sender, return and physical-origin fields remain untouched');
   assert(fill.message.includes(warning),mode+': fill explicitly requires separate website address review');
   assert(document.getElementById('destinationPostalCode').value==='10001',mode+': destination still fills');
   assert(document.getElementById('weight-a').value===(mode==='multi'?'2':'7'),mode+': selected box still fills');
   for(const input of document.querySelectorAll('fieldset[id$="-address"] input'))input.value+=' changed';
   const read=window.collectVisibleRateBlocks(window.shipment,target);
   assert(read.complete&&!read.error&&read.message===warning,mode+': reading requires manual origin/return review instead of comparing store ZIP to customer ZIP');
   assert(read.checkedFields.every(field=>!/^origin/.test(field)),mode+': read does not claim to verify manual origin/return fields');
   assert(!/PRIVATE|2095550199|90210/.test(JSON.stringify({fill,read})),mode+': helper results contain no customer identity or return values');
   document.getElementById('destinationPostalCode').value='20001';
   assert(/destinationZip/.test(window.collectVisibleRateBlocks(window.shipment,target).error),mode+': real destination mismatch still blocks reading');
  }
  window.resetFixture('single');addAddresses();
  const one={...window.shipment,...window.shipment.packages[0]};delete one.packages;
  const single=window.fillQuoteFields(one);assert(single.complete&&untouched(),'One-box shipments preserve all customer return fields');
  assert(window.collectVisibleRateBlocks(one).message===warning,'One-box read carries the same manual review instruction');
  window.resetFixture('single');
  const label=document.createElement('label');label.innerHTML='Origin ZIP<input id="originPostalCode" value="90210">';document.getElementById('carrier-form').prepend(label);
  const ordinary={...one,customReturnAddress:false};
  assert(window.fillQuoteFields(ordinary).complete&&document.getElementById('originPostalCode').value==='95354','Shipments without customer return details retain normal store-origin filling');
  document.getElementById('originPostalCode').value='90210';
  assert(/originZip/.test(window.collectVisibleRateBlocks(ordinary).error),'Ordinary store-origin mismatch remains protected');
  assert(window.submissions===0,'No fixture carrier form was submitted');
  return {passed:checks.length,checks,submissions:window.submissions};
 });
}
