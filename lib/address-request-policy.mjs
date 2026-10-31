// Exact read-only address routes must not create a protected-store checkpoint for each keystroke.
const POST_READS=new Set(['/api/counter/suggest','/api/address/local-suggest','/api/address/postal/local','/api/address/suggest','/api/address/postal']);
const GET_READS=new Set(['/api/address/local-status','/api/address-database/status']);
export const isReadOnlyAddressRequest=(method,pathname)=>method==='POST'?POST_READS.has(pathname):method==='GET'&&GET_READS.has(pathname);
