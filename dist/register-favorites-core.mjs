// Register-local shortcuts only. Prices, stock and permission checks stay with
// the authenticated catalog and ordinary register actions.
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const REGISTER_FAVORITES_LIMIT=24;
export function registerFavoritesKey(stationId){return typeof stationId==='string'&&UUID.test(stationId)?'shipsimple-register-favorites-v1:'+stationId.toLowerCase():null;}
export function normalizeFavoriteIds(value){
 if(!Array.isArray(value))return [];
 const result=[];
 for(const id of value){if(typeof id!=='string'||!UUID.test(id))continue;const normalized=id.toLowerCase();if(!result.includes(normalized))result.push(normalized);if(result.length===REGISTER_FAVORITES_LIMIT)break;}
 return result;
}
export function readRegisterFavorites(storage,stationId){
 const key=registerFavoritesKey(stationId);if(!key)return [];
 try{const raw=storage?.getItem(key);if(typeof raw!=='string'||raw.length>12000)return [];const parsed=JSON.parse(raw);return parsed?.version===1?normalizeFavoriteIds(parsed.itemIds):[];}catch{return [];}
}
export function saveRegisterFavorites(storage,stationId,itemIds){
 const key=registerFavoritesKey(stationId);if(!key)return false;
 try{storage.setItem(key,JSON.stringify({version:1,itemIds:normalizeFavoriteIds(itemIds)}));return true;}catch{return false;}
}
export function favoriteCatalogItems(catalog,itemIds){
 const active=new Map((Array.isArray(catalog)?catalog:[]).filter(item=>item&&item.active!==false&&typeof item.id==='string'&&UUID.test(item.id)).map(item=>[item.id.toLowerCase(),item]));
 return normalizeFavoriteIds(itemIds).flatMap(id=>active.has(id)?[active.get(id)]:[]);
}
export function toggleRegisterFavorite(catalog,itemIds,itemId){
 const current=favoriteCatalogItems(catalog,itemIds).map(item=>item.id.toLowerCase());
 if(typeof itemId!=='string'||!UUID.test(itemId))return {itemIds:current,changed:false,full:false};
 const id=itemId.toLowerCase();
 if(current.includes(id))return {itemIds:current.filter(value=>value!==id),changed:true,full:false};
 if(!favoriteCatalogItems(catalog,[id]).length)return {itemIds:current,changed:false,full:false};
 if(current.length>=REGISTER_FAVORITES_LIMIT)return {itemIds:current,changed:false,full:true};
 return {itemIds:[...current,id],changed:true,full:false};
}
