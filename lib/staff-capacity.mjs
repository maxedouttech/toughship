// Capacity summaries contain counts only. They do not alter or archive originals.
export const MAX_STAFF_BYTES=16*1024*1024;
export const STAFF_CAPACITY_LIMITS=Object.freeze({people:500,shifts:10000,audit:25000,requests:20000,bytes:MAX_STAFF_BYTES});
// Keep room for persisted PIN-attempt counters. This is not extra audit capacity.
export const STAFF_AUTH_RESERVE_BYTES=8192;
const status=(count,limit)=>count>=limit*.95?'review':count>=limit*.8?'attention':'ready';
export const STAFF_MAINTENANCE_MESSAGE='Staff history needs an owner capacity review. Sales and time-clock changes are paused. Open Store setup to make a full backup and export time records. No history has been removed; an export does not free space.';

export function staffCapacityMetrics(state){
  const result={version:1};
  for(const key of ['people','shifts','audit','requests']){
    const count=Array.isArray(state?.[key])?state[key].length:0,limit=STAFF_CAPACITY_LIMITS[key];
    result[key]={count,limit,status:status(count,limit)};
  }
  result.people.activeCount=state?.people?.filter(person=>person.active===true).length||0;
  result.shifts.openCount=state?.shifts?.filter(shift=>shift.endedAt===null).length||0;
  const count=Buffer.byteLength(JSON.stringify(state)),limit=MAX_STAFF_BYTES;
  result.bytes={count,limit,status:status(count,limit),authenticationReserveBytes:STAFF_AUTH_RESERVE_BYTES};
  result.maintenanceRequired=result.audit.count>=result.audit.limit||count>limit-STAFF_AUTH_RESERVE_BYTES;
  result.signInAuditAvailable=!result.maintenanceRequired;
  result.originalHistoryDeletion=false;
  result.archiveAvailable=false;
  return result;
}
