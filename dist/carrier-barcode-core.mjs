// Decode only known 1D scanner wrappers and an explicit FedEx FDX1D envelope.
// This is a format hint, not proof of paid postage or carrier acceptance.
export function normalizeCarrierBarcode(input){
 const unsupported=reason=>({supported:false,value:'',format:'unsupported',reason});
 if(typeof input!=='string'||input.length>120)return unsupported('unsupported');
 // Keyboard scanners commonly append CR, LF or CRLF. Interior controls remain invalid.
 let value=input.replace(/(?:\r\n|\r|\n)$/,'');
 let aim='';if(value.startsWith(']')){aim=value.slice(0,3);if(![']C0',']C1'].includes(aim))return unsupported('scanner-prefix');value=value.slice(3);}
 if(!/^[A-Za-z0-9 -]+$/.test(value))return unsupported('unsupported');
 const compact=value.replace(/[ -]/g,'').toUpperCase();
 // FedEx Ship API: positions 21–34 carry a 14-digit number, with 00 before
 // the 12-digit Express tracking number. Only the documented 100 envelope
 // family is enabled here; arbitrary 34-digit strings must never be sliced.
 // https://developer.fedex.com/api/en-mz/catalog/ship/docs.html
 // Official example (2022 guide, pp.423–424):
 // 1002826010780003801700794999188861 -> 794999188861.
 if(/^100\d{17}00\d{12}$/.test(value))return {supported:true,value:value.slice(22),format:'fedex-fdx1d',aim};
 // GS1 SSCC/GTIN application data is not a parcel tracking number, even when
 // its length overlaps a carrier's human-readable number shape.
 if(aim===']C1'&&/^(00|01)\d{14,}$/.test(compact))return unsupported('carrier-payload');
 if(compact.length>22)return unsupported('carrier-payload');
 return {supported:true,value:compact,format:'tracking-text',aim};
}
