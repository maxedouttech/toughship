// Display labels only. Original carrier service values remain on quotes and API requests.
const SERVICE_LABELS=Object.freeze({
  FEDEX_GROUND:'FedEx Ground',GROUND_HOME_DELIVERY:'FedEx Home Delivery',FEDEX_HOME_DELIVERY:'FedEx Home Delivery',
  FEDEX_EXPRESS_SAVER:'FedEx Express Saver',FEDEX_2_DAY:'FedEx 2Day',FEDEX_2_DAY_AM:'FedEx 2Day A.M.',
  STANDARD_OVERNIGHT:'FedEx Standard Overnight',PRIORITY_OVERNIGHT:'FedEx Priority Overnight',FIRST_OVERNIGHT:'FedEx First Overnight',
  FEDEX_FIRST_OVERNIGHT:'FedEx First Overnight',FEDEX_PRIORITY_OVERNIGHT:'FedEx Priority Overnight',FEDEX_STANDARD_OVERNIGHT:'FedEx Standard Overnight',
  UPS_GROUND:'UPS Ground',UPS_2ND_DAY_AIR:'UPS 2nd Day Air',UPS_3_DAY_SELECT:'UPS 3 Day Select',
  UPS_NEXT_DAY_AIR:'UPS Next Day Air',UPS_NEXT_DAY_AIR_SAVER:'UPS Next Day Air Saver',UPS_NEXT_DAY_AIR_EARLY:'UPS Next Day Air Early'
});
export function displayServiceName(value){const raw=String(value||'');return SERVICE_LABELS[raw]||raw.replaceAll('_',' ');}
