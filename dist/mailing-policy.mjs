// Rules choose faithful request shapes, never postage or automatic physical acceptance.
export const OPTIONAL_EASYPOST_CARRIERS=Object.freeze(['usps','dhl']);
export const EASYPOST_OPTIONAL_ACCOUNT_TYPES=Object.freeze({usps:'UspsAccount',dhl:'DhlExpressAccount'});
export const POSTAL_CLASSES=Object.freeze(['Letter','Flat','Parcel']);
// Local choices for measured USPS-branded packages, never provider predefined codes.
export const MEASURED_USPS_PACKAGING=Object.freeze({PriorityMailBox:'Priority',ExpressMailBox:'Express'});
export function optionalCarrierEnabled(config,carrier){return !OPTIONAL_EASYPOST_CARRIERS.includes(carrier)||config?.optionalCarriers?.[carrier]===true;}
export function normalizeUspsMailing(value){
  if(value===undefined)return undefined;
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['version','certifiedMail','electronicReturnReceipt','physicalRequirementsConfirmed'].includes(key))||value.version!==1||value.certifiedMail!==true||typeof value.electronicReturnReceipt!=='boolean'||value.physicalRequirementsConfirmed!==true)throw new Error('For USPS Certified Mail, confirm the required physical labels and mailing preparation. Electronic return receipt is optional; it is not a green return-receipt card.');
  return {version:1,certifiedMail:true,electronicReturnReceipt:value.electronicReturnReceipt,physicalRequirementsConfirmed:true};
}
export function postalEligibility(choice,piece){
  const mailing=normalizeUspsMailing(choice?.uspsMailing);
  if(choice?.kind!=='postal')return mailing;
  if(choice.predefinedPackage==='Parcel')return mailing;
  if(!mailing&&choice.postageOnly!==true)throw new Error('USPS letter and large-envelope automatic labels currently require Certified Mail. Plain untracked postage uses its separate mailing workflow.');
  const {length:l,width:w,height:t}=piece?.dimensions||{},weight=Number(piece?.weight?.pounds)*16;
  if(![l,w,t,weight].every(value=>typeof value==='number'&&Number.isFinite(value)&&value>0)||l<w)throw new Error('Enter the actual outside length, width and thickness. Length is the longer address-side measurement. Weigh this individual piece.');
  if(choice.predefinedPackage==='Letter'){
    if(l<5||l>11.5||w<3.5||w>6.125||t<0.007||t>0.25||weight>3.5)throw new Error('A domestic USPS letter must be 5–11½ inches long, 3½–6⅛ inches wide, .007–¼ inch thick and no more than 3½ ounces. Use a parcel service when it does not qualify.');
    if(l<6||w<4)throw new Error('This 4 × 6 Zebra label needs an address side at least 6 × 4 inches, without covering edges or markings. Use a suitable carrier printing size for a smaller letter.');
    if(choice.machinable!==true||l/w<1.3||l/w>2.5||((l>6||w>4.25)&&t<0.009))throw new Error('This automatic Certified-letter path requires a rectangular, flexible, uniformly thick paper envelope with USPS machinable proportions. Nonmachinable letters need the carrier website or postal counter.');
  }else if(choice.predefinedPackage==='Flat'){
    if(l>15||w>12||t>0.75||weight>13||!(l>11.5||w>6.125||t>0.25)||choice.machinable!==true)throw new Error('A USPS large envelope must exceed a letter-size limit, fit within 15 × 12 × ¾ inches, weigh no more than 13 ounces, and meet USPS flexibility and uniform-thickness rules. Rigid mailers use parcel services.');
  }else throw new Error('Choose USPS letter or USPS large envelope.');
  return mailing;
}
export function uspsServiceAllowed(service,choice,piece){
  if(piece){if(piece.weight.pounds>70)return false;const sides=Object.values(piece.dimensions).filter(value=>typeof value==='number').sort((a,b)=>b-a),lengthAndGirth=sides[0]+2*(sides[1]+sides[2]);if(sides[0]>108||lengthAndGirth>(service==='GroundAdvantage'?130:108))return false;}
  const mailing=choice?.uspsMailing;
  if(choice?.postageOnly===true)return service==='First';
  if(choice?.kind==='postal'&&choice.predefinedPackage!=='Parcel')return service==='First'||service==='Priority';
  if(choice?.kind==='carrier'&&choice.carrier==='usps'){const required=Object.hasOwn(MEASURED_USPS_PACKAGING,choice.predefinedPackage)?MEASURED_USPS_PACKAGING[choice.predefinedPackage]:choice.predefinedPackage.startsWith('Express')?'Express':'Priority';return service===required&&(!mailing||required==='Priority');}
  if(mailing)return service==='Priority';
  return ['GroundAdvantage','Priority','Express'].includes(service);
}
