export const MAX_CATALOG_ITEMS=500;
export const CATALOG_CAPACITY_MESSAGE='The catalog has reached 500 saved items, including inactive items. You can still edit existing items. Making an item inactive keeps its history and does not free a slot. Keep a full backup and ask the setup person for a capacity review before adding new items.';
export function catalogCapacityMetrics(catalog){
  const items=Array.isArray(catalog?.items)?catalog.items:[],count=items.length,activeCount=items.filter(item=>item.active!==false).length;
  return {version:1,count,activeCount,inactiveCount:count-activeCount,limit:MAX_CATALOG_ITEMS,status:count>=MAX_CATALOG_ITEMS*.95?'review':count>=MAX_CATALOG_ITEMS*.8?'attention':'ready',newItemAvailable:count<MAX_CATALOG_ITEMS,archiveAvailable:false,originalHistoryDeletion:false};
}
