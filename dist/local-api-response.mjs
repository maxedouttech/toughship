function unavailable(message,mutating,cause){const error=new Error(message,{cause});error.code='COUNTER_CONNECTION_UNAVAILABLE';error.status=503;error.ambiguous=mutating;return error;}
/** Never turn an unreadable mutation reply into proof that nothing was saved. */
export async function requestLocalJson(fetcher,{mutating=false,signal}={}){
 let response;
 try{response=await fetcher();}catch(error){if(signal?.aborted)throw error;throw unavailable(mutating?'ShipSimple could not confirm the reply. Check the saved result before trying again.':'ShipSimple could not reach the store. Check the connection, then try again.',mutating,error);}
 try{const body=await response.json();if(body===null||typeof body!=='object')throw Error('Invalid local response');return {response,body};}
 catch(error){if(signal?.aborted)throw error;throw unavailable(mutating?'ShipSimple could not read the reply. Check the saved result before trying again.':'ShipSimple could not read the store reply. Try the action again.',mutating,error);}
}
