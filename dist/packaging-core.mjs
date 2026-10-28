// Approved provider names only. No weights, dimensions, prices or eligibility are inferred.
export const CARRIER_PACKAGING=Object.freeze([
  ...[['FedExEnvelope','FedEx envelope'],['FedExBox','FedEx box'],['FedExPak','FedEx Pak'],['FedExTube','FedEx tube'],['FedEx10kgBox','FedEx 10 kg box'],['FedEx25kgBox','FedEx 25 kg box'],['FedExExtraSmallBox','FedEx extra small box'],['FedExSmallBox','FedEx small box'],['FedExMediumBox','FedEx medium box'],['FedExLargeBox','FedEx large box'],['FedExExtraLargeBox','FedEx extra large box']].map(([code,label])=>Object.freeze({carrier:'fedex',code,label})),
  ...[['UPSLetter','UPS letter envelope'],['UPSExpressBox','UPS Express box'],['UPS25kgBox','UPS 25 kg box'],['UPS10kgBox','UPS 10 kg box'],['Tube','UPS tube'],['Pak','UPS Pak'],['SmallExpressBox','UPS small Express box'],['MediumExpressBox','UPS medium Express box'],['LargeExpressBox','UPS large Express box']].map(([code,label])=>Object.freeze({carrier:'ups',code,label})),
]);
export class PackagingError extends Error{constructor(message){super(message);this.name='PackagingError';this.code='PACKAGING_REQUIRED';this.status=400;}}
const fail=message=>{throw new PackagingError(message);};
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const ownLabels={box:'Own box',envelope:'Own envelope',pouch:'Own pouch / bag',irregular:'Irregular or nonstandard package'};
export function normalizePackagingChoice(input){
  if(input===undefined)return undefined;
  if(!object(input)||input.version!==1||!['box','envelope','pouch','irregular','carrier'].includes(input.kind))fail('Choose how this package is packed. Use a supported store package or the exact carrier packaging name.');
  if(input.kind==='carrier'){
    if(Object.keys(input).some(key=>!['version','kind','carrier','predefinedPackage','carrierPackagingConfirmed'].includes(key))||!CARRIER_PACKAGING.some(row=>row.carrier===input.carrier&&row.code===input.predefinedPackage))fail('Choose the exact name printed on the actual FedEx or UPS packaging.');
    if(input.carrierPackagingConfirmed!==true)fail('Confirm that this is the actual matching carrier packaging. A store box with similar dimensions does not qualify.');
    return {version:1,kind:'carrier',carrier:input.carrier,predefinedPackage:input.predefinedPackage,carrierPackagingConfirmed:true};
  }
  if(Object.keys(input).some(key=>!['version','kind','additionalHandling'].includes(key)))fail('Use the selected own-package choice without carrier packaging codes.');
  if(input.kind==='box'){
    if(input.additionalHandling!==undefined&&input.additionalHandling!==false)fail('Choose Irregular or nonstandard package when requesting additional handling.');
    return undefined;
  }
  if(input.additionalHandling!==true)fail('For an envelope, pouch or irregular package, confirm measured custom-parcel pricing with additional handling requested. No letter or flat-rate eligibility is assumed.');
  return {version:1,kind:input.kind,additionalHandling:true};
}
export function normalizePackagingDetails(input,count){
  if(input===undefined)return Array.from({length:count},()=>undefined);
  if(!object(input)||input.version!==1||Object.keys(input).some(key=>!['version','packages'].includes(key))||!Array.isArray(input.packages)||input.packages.length!==count||count<1||count>20)fail('Choose the packing details for each actual package separately.');
  return input.packages.map((row,index)=>{
    if(!object(row)||row.sequenceNumber!==index+1)fail('The packing choices must match the current package order. Review every package.');
    const {sequenceNumber,...choice}=row;return normalizePackagingChoice({version:1,...choice});
  });
}
export function packagingCarrierCompatible(choices,carrier){return choices.every(choice=>!choice||choice.kind!=='carrier'||choice.carrier===carrier);}
export function packagingDescription(choice){
  if(!choice)return ownLabels.box;
  return choice.kind==='carrier'?CARRIER_PACKAGING.find(row=>row.carrier===choice.carrier&&row.code===choice.predefinedPackage)?.label||'Carrier packaging':ownLabels[choice.kind]||'Own package';
}
