export const MAX_CATALOG_ITEMS=500;
export const CATALOG_CAPACITY_MESSAGE='All 500 working item slots are in use. You can still edit existing items. Retire a stopped item with zero stock to free a slot; its receipts, barcode and stock history are kept.';
export function catalogCapacityMetrics(catalog,lifecycle={}){
  const items=Array.isArray(catalog?.items)?catalog.items:[],count=items.length,activeCount=items.filter(item=>item.active!==false).length;
  return {version:1,count,activeCount,inactiveCount:count-activeCount,limit:MAX_CATALOG_ITEMS,status:count>=MAX_CATALOG_ITEMS*.95?'review':count>=MAX_CATALOG_ITEMS*.8?'attention':'ready',newItemAvailable:count<MAX_CATALOG_ITEMS,archiveAvailable:true,originalHistoryDeletion:false,retiredCount:lifecycle.retiredCount||0,retiredWithStock:lifecycle.retiredWithStock||0,retiredUnits:lifecycle.retiredUnits||0,archivedIdentityCount:lifecycle.archivedIdentityCount||0,retirementCount:lifecycle.retirementCount||0,retiredStateBytes:lifecycle.retiredStateBytes||0};
}
