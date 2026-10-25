// The launch counter reflects the store's current workflow. Carrier identifiers
// remain available internally for historical records and future connections.
export const COUNTER_PROFILE=Object.freeze({
  activeCarriers:Object.freeze(['fedex','ups']),
  automaticQuotes:false,
  guidedLabelCarriers:Object.freeze(['ups']),
  portals:Object.freeze({
    fedex:Object.freeze({url:'https://www.fascnet.com/index.php',label:'Open FedEx portal'}),
    ups:Object.freeze({url:'https://www.ups.com/us/en/shipping/quote',label:'Open UPS'})
  })
});

export const isCounterCarrierActive=carrier=>COUNTER_PROFILE.activeCarriers.includes(carrier);
export const carrierPortal=carrier=>COUNTER_PROFILE.portals[carrier]||null;
