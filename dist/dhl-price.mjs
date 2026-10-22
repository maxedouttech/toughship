// Compatibility entry point for the original DHL browser helper integration.
import {carrierQuoteMismatch,showAutomaticCarrierPrices,clearAutomaticCarrierPrices} from './carrier-price.mjs';
export const dhlQuoteMismatch=(shipment,pending,origin)=>carrierQuoteMismatch(shipment,{...pending,carrier:'dhl'},origin);
export const showAutomaticDhlPrices=pending=>showAutomaticCarrierPrices({...pending,carrier:'dhl'});
export const clearAutomaticDhlPrices=clearAutomaticCarrierPrices;
