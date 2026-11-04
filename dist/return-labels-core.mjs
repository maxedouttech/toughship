// A format hint only: a tracking-shaped value is never proof of valid postage.
import {normalizeCarrierBarcode} from './carrier-barcode-core.mjs';
export const RETURN_RETAILERS=Object.freeze({amazon:'Amazon',walmart:'Walmart',target:'Target',other:'Other retailer'});
export function classifyReturnTracking(input){
 const empty={normalized:'',kind:'unsupported',candidates:[],ambiguous:false,message:'This scan is not a supported tracking number. Type the number printed under the shipping barcode, or scan that barcode again. For a retailer QR code, go Back and choose A QR code or return code.'};
 const decoded=normalizeCarrierBarcode(input);if(!decoded.supported)return {...empty,message:decoded.reason==='scanner-prefix'?'This scanner prefix is not supported. Type the tracking number printed on the shipping label, then check the scanner setup.':empty.message};
 const normalized=decoded.value,candidates=[];
 if(/^1Z[A-Z0-9]{16}$/.test(normalized))candidates.push('ups');
 if(/^\d{12}$|^\d{15}$/.test(normalized))candidates.push('fedex');
 if(/^\d{20}$|^\d{22}$/.test(normalized))candidates.push('fedex','usps');
 if(/^\d{21}$|^[A-Z]{2}\d{9}[A-Z]{2}$/.test(normalized))candidates.push('usps');
 if(/^\d{10}$/.test(normalized))candidates.push('dhl');
 return candidates.length?{normalized,kind:'tracking',candidates,ambiguous:candidates.length>1,...(decoded.format!=='tracking-text'?{barcodeFormat:decoded.format}:{}),message:decoded.format==='fedex-fdx1d'?'FedEx barcode read. Compare the 12-digit tracking number below with the number printed on the box.':candidates.length>1?'More than one carrier uses this number format. Check the carrier printed on the label.':'Number format recognized. Check the carrier, complete label and tracking number on the physical package.'}:empty;
}
