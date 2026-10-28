// Optional workflows review parties before quotes or shipping payment.
const reviews=new Map();
export function setShipmentReview(name,review){if(typeof name!=='string'||typeof review!=='function')throw new TypeError('A named shipment review is required.');reviews.set(name,review);}
export async function reviewShipment(shipment){for(const review of reviews.values())await review(shipment);}
