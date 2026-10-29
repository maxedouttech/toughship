import {normalizeUspsMailing,POSTAL_CLASSES,MEASURED_USPS_PACKAGING} from './mailing-policy.mjs';
// Approved carrier choices only. Measured aliases stay local; no size, weight or eligibility is inferred.
export const CARRIER_PACKAGING=Object.freeze([
  ...[['FedExEnvelope','FedEx envelope'],['FedExBox','FedEx box'],['FedExPak','FedEx Pak'],['FedExTube','FedEx tube'],['FedEx10kgBox','FedEx 10 kg box'],['FedEx25kgBox','FedEx 25 kg box'],['FedExExtraSmallBox','FedEx extra small box'],['FedExSmallBox','FedEx small box'],['FedExMediumBox','FedEx medium box'],['FedExLargeBox','FedEx large box'],['FedExExtraLargeBox','FedEx extra large box']].map(([code,label])=>Object.freeze({carrier:'fedex',code,label})),
  ...[['UPSLetter','UPS letter envelope'],['UPSExpressBox','UPS Express box'],['UPS25kgBox','UPS 25 kg box'],['UPS10kgBox','UPS 10 kg box'],['Tube','UPS tube'],['Pak','UPS Pak'],['SmallExpressBox','UPS small Express box'],['MediumExpressBox','UPS medium Express box'],['LargeExpressBox','UPS large Express box']].map(([code,label])=>Object.freeze({carrier:'ups',code,label})),
  ...[['FlatRateEnvelope','USPS Priority Mail flat-rate envelope'],['FlatRateLegalEnvelope','USPS Priority Mail legal flat-rate envelope'],['FlatRatePaddedEnvelope','USPS Priority Mail padded flat-rate envelope'],['FlatRateWindowEnvelope','USPS Priority Mail window flat-rate envelope'],['FlatRateCardboardEnvelope','USPS Priority Mail cardboard flat-rate envelope'],['SmallFlatRateEnvelope','USPS Priority Mail small flat-rate envelope'],['SmallFlatRateBox','USPS Priority Mail small flat-rate box'],['MediumFlatRateBox','USPS Priority Mail medium flat-rate box'],['LargeFlatRateBox','USPS Priority Mail large flat-rate box'],['ExpressFlatRateEnvelope','USPS Priority Mail Express flat-rate envelope'],['ExpressFlatRateLegalEnvelope','USPS Priority Mail Express legal flat-rate envelope'],['ExpressFlatRatePaddedEnvelope','USPS Priority Mail Express padded flat-rate envelope']].map(([code,label])=>Object.freeze({carrier:'usps',code,label})),
  ...Object.keys(MEASURED_USPS_PACKAGING).map(code=>Object.freeze({carrier:'usps',code,label:code==='PriorityMailBox'?'USPS Priority Mail packaging — measured':'USPS Priority Mail Express packaging — measured',measured:true})),
  ...[['DHLExpressEnvelope','DHL Express envelope'],['DHLFlyer','DHL Flyer'],['JumboBox','DHL Jumbo box'],['JuniorJumboBox','DHL Junior Jumbo box']].map(([code,label])=>Object.freeze({carrier:'dhl',code,label})),
]);
export class PackagingError extends Error{constructor(message){super(message);this.name='PackagingError';this.code='PACKAGING_REQUIRED';this.status=400;}}
const fail=message=>{throw new PackagingError(message);};
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const ownLabels={box:'Own box',envelope:'Own envelope',pouch:'Own pouch / bag',irregular:'Irregular or nonstandard package'};
export function normalizePackagingChoice(input){
  if(input===undefined)return undefined;
  if(!object(input)||input.version!==1||!['box','envelope','pouch','irregular','carrier','postal'].includes(input.kind))fail('Choose how this package is packed. Use a supported store package or the exact carrier packaging name.');
  let uspsMailing;try{uspsMailing=normalizeUspsMailing(input.uspsMailing);}catch(error){fail(error.message);}
  if(input.kind==='postal'){if(Object.keys(input).some(key=>!['version','kind','carrier','predefinedPackage','eligibilityConfirmed','machinable','uspsMailing','postageOnly'].includes(key))||input.carrier!=='usps'||!POSTAL_CLASSES.includes(input.predefinedPackage)||input.eligibilityConfirmed!==true||(input.predefinedPackage!=='Parcel'&&(typeof input.machinable!=='boolean'||(!uspsMailing&&input.postageOnly!==true)))||(input.predefinedPackage==='Parcel'&&(input.machinable!==undefined||input.postageOnly!==undefined))||input.postageOnly!==undefined&&input.postageOnly!==true||input.postageOnly===true&&!!uspsMailing)fail('Review the USPS letter or large-envelope physical eligibility and Certified Mail preparation. No acceptance is automatically verified.');return {version:1,kind:'postal',carrier:'usps',predefinedPackage:input.predefinedPackage,eligibilityConfirmed:true,...(input.predefinedPackage!=='Parcel'?{machinable:input.machinable}:{}),...(uspsMailing?{uspsMailing}:{}),...(input.postageOnly===true?{postageOnly:true}:{})};}
  if(input.kind==='carrier'){
    if(Object.keys(input).some(key=>!['version','kind','carrier','predefinedPackage','carrierPackagingConfirmed','uspsMailing'].includes(key))||!CARRIER_PACKAGING.some(row=>row.carrier===input.carrier&&row.code===input.predefinedPackage))fail('Choose the exact supported name printed on the actual carrier packaging.');
    if(input.carrierPackagingConfirmed!==true)fail('Confirm that this is the actual matching carrier packaging. A store box with similar dimensions does not qualify.');
    if(uspsMailing&&input.carrier!=='usps')fail('Certified Mail and electronic return receipt apply only to USPS.');return {version:1,kind:'carrier',carrier:input.carrier,predefinedPackage:input.predefinedPackage,carrierPackagingConfirmed:true,...(uspsMailing?{uspsMailing}:{})};
  }
  if(Object.keys(input).some(key=>!['version','kind','additionalHandling','uspsMailing'].includes(key)))fail('Use the selected own-package choice without carrier packaging codes.');
  if(input.kind==='box'){
    if(input.additionalHandling!==undefined&&input.additionalHandling!==false)fail('Choose Irregular or nonstandard package when requesting additional handling.');
    return uspsMailing?{version:1,kind:'box',uspsMailing}:undefined;
  }
  if(input.additionalHandling!==true)fail('For an envelope, pouch or irregular package, confirm measured custom-parcel pricing with additional handling requested. No letter or flat-rate eligibility is assumed.');
  return {version:1,kind:input.kind,additionalHandling:true,...(uspsMailing?{uspsMailing}:{})};
}
export function normalizePackagingDetails(input,count){
  if(input===undefined)return Array.from({length:count},()=>undefined);
  if(!object(input)||input.version!==1||Object.keys(input).some(key=>!['version','packages'].includes(key))||!Array.isArray(input.packages)||input.packages.length!==count||count<1||count>20)fail('Choose the packing details for each actual package separately.');
  return input.packages.map((row,index)=>{
    if(!object(row)||row.sequenceNumber!==index+1)fail('The packing choices must match the current package order. Review every package.');
    const {sequenceNumber,...choice}=row;return normalizePackagingChoice({version:1,...choice});
  });
}
export function packagingCarrierCompatible(choices,carrier){return choices.every(choice=>!choice||(!['carrier','postal'].includes(choice.kind)||choice.carrier===carrier)&&(!choice.uspsMailing||carrier==='usps'));}
export function packagingDescription(choice){
  if(!choice)return ownLabels.box;
  if(choice.kind==='postal'&&choice.postageOnly)return choice.predefinedPackage==='Letter'?'USPS letter postage — no tracking':'USPS large-envelope postage — no tracking';if(choice.kind==='postal')return choice.predefinedPackage==='Parcel'?'USPS parcel in own box':choice.predefinedPackage==='Letter'?'USPS Certified letter':'USPS Certified large envelope';return choice.kind==='carrier'?CARRIER_PACKAGING.find(row=>row.carrier===choice.carrier&&row.code===choice.predefinedPackage)?.label||'Carrier packaging':ownLabels[choice.kind]||'Own package';
}
