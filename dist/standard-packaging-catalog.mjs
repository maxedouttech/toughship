// Public US packaging references checked 2026-10-28. Provenance and scope:
// docs/Standard-Packaging-Catalog.md. Stock, prices, packed weight and service
// eligibility are never inferred from a catalog entry.
export const PACKAGING_CATALOG_AS_OF='2026-10-28';
export const PACKAGING_CATALOG_SOURCES=Object.freeze(Object.fromEntries(Object.entries({
  upsStore:['The UPS Store standard boxes','https://www.theupsstore.com/pack-ship/moving-boxes-supplies'],
  fedexOffice:['FedEx Office standard and specialty boxes','https://www.fedex.com/en-us/shipping/packing/supplies/boxes.html'],
  fedexPackaging:['FedEx US packaging sizes','https://www.fedex.com/en-us/shipping/one-rate.html'],
  upsPackaging:['UPS WorldShip package types','https://www.ups.com/worldshiphelp/WSA/ENG/AppHelp/mergedProjects/CORE/Codes/Package_Type_Codes.htm'],
  uspsFlat:['USPS Flat Rate quick reference','https://pe.usps.com/text/dmm100/flat-rate-reference.htm'],
  uspsSmall:['USPS Priority Mail Small Box','https://store.usps.com/store/product/priority-mail-small-box-P_O_1096L'],
  uspsCube:['USPS Priority Mail Medium Cube-Shaped Box','https://store.usps.com/store/product/priority-mail-medium-cube-shaped-box-P_O_BOX4'],
  uspsLarge:['USPS Priority Mail Large Box','https://store.usps.com/store/product/priority-mail-large-box-P_O_BOX7'],
  uspsSideMedium:['USPS Priority Mail Side-Loading Medium Box','https://store.usps.com/store/product/priority-mail-box-1092-P_O_1092'],
  uspsSideLarge:['USPS Priority Mail Side-Loading Large Box','https://store.usps.com/store/product/priority-mail-side-loading-large-box-P_O_1095'],
  uspsShoe:['USPS Priority Mail Shoe Box','https://store.usps.com/store/product/priority-mail-shoe-box-P_0_SHOEBOX'],
  uspsExpressMedium:['USPS Priority Mail Express Medium Box','https://store.usps.com/store/product/priority-mail-express-medium-box-P_EMBOX1'],
  uspsExpressSide:['USPS Priority Mail Express Side-Loading Medium Box','https://store.usps.com/store/product/priority-mail-express-side-loading-medium-box-P_O_1093'],
  uspsTube:['USPS dual-use Small Tube Box','https://store.usps.com/store/product/dual-use-priority-mailpriority-mail-express-small-tube-box-P_O_1098S'],
  uspsEnvelopes:['USPS envelope catalog','https://store.usps.com/store/shipping-supplies/boxes/envelopes/_/N-yz4qdpZzlq46u'],
  uspsPoly:['USPS Priority Mail Poly Envelope','https://store.usps.com/store/product/priority-mail-tyvek-envelopes-P_EP_14'],
  readyPostBox:['USPS ReadyPost Medium Mailing Carton','https://store.usps.com/store/product/readypost-medium-mailing-cartons-P_843061'],
  readyPostSmall:['USPS ReadyPost Small Bubble Mailer','https://store.usps.com/store/product/shipping-supplies/readypost-small-bubble-mailers-P_843063'],
  readyPostLarge:['USPS ReadyPost Large Bubble Mailer','https://store.usps.com/store/product/readypost-large-bubble-mailers-P_843068'],
}).map(([id,[title,url]])=>[id,Object.freeze({title,url,asOf:PACKAGING_CATALOG_AS_OF})])));

const catalog=[];
function add(group,source,rows,{carrier=null,note='',ownKind='box'}={}){
  for(const[id,label,publishedDimensions,dimensionBasis='unspecified',predefinedPackage=null,shape=ownKind]of rows)catalog.push(Object.freeze({id,group,label,publishedDimensions:Object.freeze(publishedDimensions),dimensionBasis,shape,ownKind,...(carrier?{carrier,predefinedPackage}:{}),source,sourceUrl:PACKAGING_CATALOG_SOURCES[source].url,asOf:PACKAGING_CATALOG_AS_OF,note}));
}
const retailRows=(prefix,sizes)=>sizes.map(size=>[prefix+'-'+size.join('-').replaceAll('.','p'),size.join(' × ')+' in box',size]);
add('Store boxes · The UPS Store','upsStore',retailRows('ups-store',[
  [6,6,6],[6,6,48],[8,8,8],[10,10,10],[12,12,6],[12,12,12],[14,14,14],
  [15,12,10],[15,15,48],[16,16,4],[16,16,16],[17,11,8],[18,18,18],[20,12,12],
  [20,20,12],[20,20,20],[24,18,6],[24,18,18],[24,24,16],[24,24,24],[30,24,6],
]),{note:'Ordinary store box. Published size is not identified as outside size. Measure the packed outside; no UPS flat-rate service is selected.'});
add('Store boxes · FedEx Office','fedexOffice',retailRows('fedex-office',[
  [8,8,8],[12,3,17.5],[12,12,18],[13,9,11],[16,16,16],[14,14,14],[20,20,20],
  [23,17,12],[12,9,6],[11,11,11],[17,17,7],[20,20,12],[22,22,22],
  [24,24,24],[28,28,28],[24,24,18],[18,13,11.75],
]),{note:'Ordinary store box, including the listed heavy-duty sizes. Measure the packed outside; FedEx One Rate is not selected.'});
add('Specialty store boxes · FedEx Office','fedexOffice',[
  ['fedex-office-golf-bag','Golf bag box',[15,15,48]],['fedex-office-golf-tube','Golf club tube',[50,9,9]],
  ['fedex-office-bike','Bike box',[54,8,28]],['fedex-office-guitar','Guitar box',[20,8,50]],
  ['fedex-office-tv-small','Small TV box',[38,8,26]],['fedex-office-tv-medium','Medium TV box',[46,8,30]],
  ['fedex-office-tv-large','Large TV box',[56,8,36]],['fedex-office-laptop','Laptop box with kit',[21,16,5]],
],{note:'Ordinary specialty packaging. Published size is a reference, not a verified outside measurement. Measure the finished package; carrier size and handling limits still apply.'});
add('Store packaging · USPS ReadyPost','readyPostBox',[
  ['readypost-medium-carton','ReadyPost medium mailing carton',[15,12,10]],
],{note:'Purchased ordinary packaging, not Priority Mail or flat-rate packaging. Enter actual packed outside measurements.'});
add('Store packaging · USPS ReadyPost','readyPostSmall',[
  ['readypost-small-bubble','ReadyPost small bubble mailer',[12,8.5],'unspecified',null,'envelope'],
],{ownKind:'envelope',note:'Measured custom parcel, not letter or flat-rate postage. Enter packed outside measurements and review the envelope handling choice.'});
add('Store packaging · USPS ReadyPost','readyPostLarge',[
  ['readypost-large-bubble','ReadyPost large bubble mailer',[19,12.5],'unspecified',null,'envelope'],
],{ownKind:'envelope',note:'Measured custom parcel, not letter or flat-rate postage. Enter packed outside measurements and review the envelope handling choice.'});
add('FedEx branded packaging','fedexPackaging',[
  ['fedex-envelope','FedEx Envelope',[12.5,9.5],'unspecified','FedExEnvelope','envelope'],
  ['fedex-envelope-reusable','FedEx reusable Envelope',[15.5,9.5],'unspecified','FedExEnvelope','envelope'],
  ['fedex-envelope-padded','FedEx padded Envelope',[11.5,9.75],'unspecified','FedExEnvelope','envelope'],
  ['fedex-extra-small','FedEx Extra Small Box',[7.25,2.5,4.6875],'unspecified','FedExExtraSmallBox'],
  ['fedex-small-flat','FedEx Small Box · flat',[12.375,10.875,1.5],'unspecified','FedExSmallBox'],
  ['fedex-small-rectangular','FedEx Small Box · rectangular',[11.25,8.75,2.625],'unspecified','FedExSmallBox'],
  ['fedex-medium-flat','FedEx Medium Box · flat',[13.25,11.5,2.375],'unspecified','FedExMediumBox'],
  ['fedex-medium-rectangular','FedEx Medium Box · rectangular',[11.25,8.75,4.375],'unspecified','FedExMediumBox'],
  ['fedex-large-flat','FedEx Large Box · flat',[17.5,12.375,3],'unspecified','FedExLargeBox'],
  ['fedex-large-rectangular','FedEx Large Box · rectangular',[11.25,8.75,7.75],'unspecified','FedExLargeBox'],
  ['fedex-extra-large-square','FedEx Extra Large Box · square',[11.875,10.75,11],'unspecified','FedExExtraLargeBox'],
  ['fedex-extra-large-flat','FedEx Extra Large Box · flat',[15.75,14.125,6],'unspecified','FedExExtraLargeBox'],
  ['fedex-pak-small','FedEx Pak · smaller',[12.75,10.25],'unspecified','FedExPak','pouch'],
  ['fedex-pak-large','FedEx Pak · larger',[15.5,12],'unspecified','FedExPak','pouch'],
  ['fedex-pak-padded','FedEx padded Pak',[14.75,11.75],'unspecified','FedExPak','pouch'],
  ['fedex-pak-sturdy','FedEx reusable Sturdy Pak',[14.5,10],'unspecified','FedExPak','pouch'],
  ['fedex-tube','FedEx Tube',[38,6,6],'unspecified','FedExTube','tube'],
],{carrier:'fedex',note:'Actual FedEx supplied packaging only. Measure its packed outside; the published table does not identify outside measurements. Carrier-returned eligible prices apply; One Rate is not automatically selected.'});
add('UPS branded packaging','upsPackaging',[
  ['ups-small-express','UPS Express Small Box',[13,11,2],'unspecified','SmallExpressBox'],
  ['ups-medium-express','UPS Express Medium Box',[15,11,3],'unspecified','MediumExpressBox'],
  ['ups-large-express','UPS Express Large Box',[18,13,3],'unspecified','LargeExpressBox'],
  ['ups-letter','UPS Letter envelope',[],'unspecified','UPSLetter','envelope'],
  ['ups-pak','UPS Pak',[16,13,1],'unspecified','Pak','pouch'],
  ['ups-tube','UPS Tube',[38,6,6],'unspecified','Tube','tube'],
  ['ups-10kg','UPS 10 kg Box',[17,13,11],'unspecified','UPS10kgBox'],
  ['ups-25kg','UPS 25 kg Box',[19,17,14],'unspecified','UPS25kgBox'],
],{carrier:'ups',note:'Actual UPS supplied packaging only, for eligible UPS express services. Measure the packed outside. UPS10/25kg boxes have international express restrictions; UPS Tube has single-piece restrictions. The carrier determines available services.'});
add('USPS Priority Mail Flat Rate','uspsFlat',[
  ['usps-flat-small','Small Flat Rate Box',[8.6875,5.4375,1.75],'outside','SmallFlatRateBox'],
  ['usps-flat-medium-top','Medium Flat Rate Box · top loading',[11.25,8.75,6],'outside','MediumFlatRateBox'],
  ['usps-flat-medium-side','Medium Flat Rate Box · side loading',[14.125,12,3.5],'outside','MediumFlatRateBox'],
  ['usps-flat-large','Large Flat Rate Box',[12.25,12,6],'outside','LargeFlatRateBox'],
  ['usps-flat-envelope','Flat Rate Envelope',[12.5,9.5],'unspecified','FlatRateEnvelope','envelope'],
  ['usps-flat-legal','Legal Flat Rate Envelope',[15,9.5],'unspecified','FlatRateLegalEnvelope','envelope'],
  ['usps-flat-padded','Padded Flat Rate Envelope',[12.5,9.5],'unspecified','FlatRatePaddedEnvelope','envelope'],
  ['usps-flat-small-envelope','Small Flat Rate Envelope',[10,6],'unspecified','SmallFlatRateEnvelope','envelope'],
  ['usps-flat-window-small','Small Window Flat Rate Envelope',[10,5],'unspecified','FlatRateWindowEnvelope','envelope'],
  ['usps-flat-window','Window Flat Rate Envelope',[12.5,9.5],'unspecified','FlatRateWindowEnvelope','envelope'],
],{carrier:'usps',note:'Actual matching USPS-produced Flat Rate packaging only, closing within its normal folds. Do not use a similar plain box. Postal service, destination and weight eligibility still apply.'});
add('USPS Priority Mail Express Flat Rate','uspsFlat',[
  ['usps-express-flat-envelope','Express Flat Rate Envelope',[12.5,9.5],'unspecified','ExpressFlatRateEnvelope','envelope'],
  ['usps-express-flat-legal','Express Legal Flat Rate Envelope',[15,9.5],'unspecified','ExpressFlatRateLegalEnvelope','envelope'],
  ['usps-express-flat-padded','Express Padded Flat Rate Envelope',[12.5,9.5],'unspecified','ExpressFlatRatePaddedEnvelope','envelope'],
],{carrier:'usps',note:'Actual USPS Priority Mail Express Flat Rate envelope only. Measure the filled outside, including thickness; confirm the exact package before rates.'});
for(const[source,id,label,size]of [
  ['uspsSmall','usps-priority-small','Priority Mail Small Box (1096L)',[9.4375,6.4375,2.1875]],
  ['uspsCube','usps-priority-cube','Priority Mail Medium Cube-Shaped Box (Box 4)',[7.25,7.25,6.5]],
  ['uspsLarge','usps-priority-large','Priority Mail Large Box (Box 7)',[12.25,12,8.5]],
  ['uspsSideMedium','usps-priority-side-medium','Priority Mail Side-Loading Medium Box (1092)',[13.6875,12,2.875]],
  ['uspsSideLarge','usps-priority-side-large','Priority Mail Side-Loading Large Box (1095)',[15,12,3.125]],
  ['uspsShoe','usps-priority-shoe','Priority Mail Shoe Box',[14.875,5.25,7.375]],
  ['uspsTube','usps-priority-tube','Dual-use Small Tube Box · Priority Mail',[25.5625,6,5.25]],
])add('USPS Priority Mail · measured',source,[[id,label,size,'outside','PriorityMailBox',id.endsWith('tube')?'tube':'box']],{carrier:'usps',note:'USPS Priority Mail packaging, not Flat Rate. Uses actual measured dimensions and packed weight; Priority Mail service only.'});
for(const[source,id,label,size]of [
  ['uspsExpressMedium','usps-express-medium','Priority Mail Express Medium Box',[11.75,8.75,5.75]],
  ['uspsExpressSide','usps-express-side-medium','Priority Mail Express Side-Loading Medium Box (1093)',[15,12,3.125]],
  ['uspsTube','usps-express-tube','Dual-use Small Tube Box · Priority Mail Express',[25.5625,6,5.25]],
])add('USPS Priority Mail Express · measured',source,[[id,label,size,'outside','ExpressMailBox',id.endsWith('tube')?'tube':'box']],{carrier:'usps',note:'USPS Priority Mail Express packaging, not Flat Rate. Uses actual measured dimensions and packed weight; Express service only.'});
add('USPS Priority Mail · measured','uspsPoly',[
  ['usps-priority-poly','Priority Mail Poly Envelope',[15,11.625],'unspecified','PriorityMailBox','pouch'],
],{carrier:'usps',note:'USPS Priority Mail only, not Flat Rate. Measure the filled outside, including thickness.'});
add('USPS Priority Mail Express · measured','uspsEnvelopes',[
  ['usps-express-poly','Priority Mail Express Poly Envelope',[15,11.625],'unspecified','ExpressMailBox','pouch'],
  ['usps-express-window','Priority Mail Express Window Envelope',[10,5.875],'unspecified','ExpressMailBox','envelope'],
],{carrier:'usps',note:'USPS Priority Mail Express only, not Flat Rate. Measure the filled outside, including thickness.'});

export const STANDARD_PACKAGING_CATALOG=Object.freeze(catalog);
const byId=new Map(catalog.map(entry=>[entry.id,entry]));
export const standardPackagingById=id=>byId.get(id);
export function catalogOutsideDimensions(id){const entry=byId.get(id);if(entry?.dimensionBasis!=='outside')return {};return Object.fromEntries(['length','width','height'].slice(0,entry.publishedDimensions.length).map((key,index)=>[key,entry.publishedDimensions[index]]));}
// Published sizes are editable starting values, not a verified packed outside measurement.
export function catalogPrefillDimensions(id){const entry=byId.get(id);if(!entry||!['outside','unspecified'].includes(entry.dimensionBasis))return {};return Object.fromEntries(['length','width','height'].slice(0,entry.publishedDimensions.length).map((key,index)=>[key,entry.publishedDimensions[index]]));}
export function catalogSizeLabel(entry){return entry.publishedDimensions.length?entry.publishedDimensions.join(' × ')+' in':'Measure the actual package';}
