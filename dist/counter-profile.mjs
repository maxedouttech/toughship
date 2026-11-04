let capabilityShortcuts=null;
export function setCarrierCapabilityShortcuts(value){capabilityShortcuts=value&&typeof value==='object'?value:null;if(typeof document!=='undefined')document.dispatchEvent(new CustomEvent('shipsimple:carrier-programs'));}
export function carrierQrShortcut(carrier){return capabilityShortcuts?.[carrier]||null;}
// The launch counter reflects the store's current workflow. Carrier identifiers
// remain available internally for historical records and future connections.
let optionalCarriers={usps:false,dhl:false};
export function setCounterCarrierProfile(provider){optionalCarriers={usps:provider?.optionalCarriers?.usps===true,dhl:provider?.optionalCarriers?.dhl===true};}
export const COUNTER_PROFILE=Object.freeze({
  get activeCarriers(){return Object.freeze(['fedex','ups',...['usps','dhl'].filter(id=>optionalCarriers[id])]);},
  automaticQuotes:false,
  guidedLabelCarriers:Object.freeze(['ups']),
  portals:Object.freeze({
    fedex:Object.freeze({url:'https://www.fascnet.com/index.php',label:'Open FedEx portal'}),
    ups:Object.freeze({url:'https://www.ups.com/us/en/shipping/quote',label:'Open UPS'}),
    usps:Object.freeze({url:'https://cns.usps.com/',label:'Open USPS'}),
    dhl:Object.freeze({url:'https://mydhl.express.dhl/us/en/shipment.html#/rate-and-quote',label:'Open DHL Express'})
  })
});

export const isCounterCarrierActive=carrier=>COUNTER_PROFILE.activeCarriers.includes(carrier);
export const carrierPortal=carrier=>capabilityShortcuts?.[carrier]?.shipping||COUNTER_PROFILE.portals[carrier]||null;
