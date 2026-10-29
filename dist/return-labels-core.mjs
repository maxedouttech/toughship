// A format hint only: a tracking-shaped value is never proof of valid postage.
export const RETURN_RETAILERS=Object.freeze({amazon:'Amazon',walmart:'Walmart',target:'Target',other:'Other retailer'});
export function classifyReturnTracking(input){
 const empty={normalized:'',kind:'unsupported',candidates:[],ambiguous:false,message:'Scan the tracking barcode on the printed shipping label. A return QR code is different.'};
 if(typeof input!=='string'||input.length>120||!/^[A-Za-z0-9 -]+$/.test(input))return empty;
 const normalized=input.replace(/[ -]/g,'').toUpperCase(),candidates=[];
 if(/^1Z[A-Z0-9]{16}$/.test(normalized))candidates.push('ups');
 if(/^\d{12}$|^\d{15}$/.test(normalized))candidates.push('fedex');
 if(/^\d{20}$|^\d{22}$/.test(normalized))candidates.push('fedex','usps');
 if(/^\d{21}$|^[A-Z]{2}\d{9}[A-Z]{2}$/.test(normalized))candidates.push('usps');
 if(/^\d{10}$/.test(normalized))candidates.push('dhl');
 return candidates.length?{normalized,kind:'tracking',candidates,ambiguous:candidates.length>1,message:candidates.length>1?'More than one carrier uses this number format. Check the carrier printed on the label.':'Number format recognized. Check the carrier, complete label and tracking number on the physical package.'}:empty;
}
