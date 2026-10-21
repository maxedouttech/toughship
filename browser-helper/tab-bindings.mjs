export class HelperBindingError extends Error{constructor(code,message){super(message);this.name='HelperBindingError';this.code=code;}}
function targetKey(target={}){const scope=target.scope||'shipment';if(scope==='shipment')return 'shipment';if(scope==='box'&&Number.isInteger(target.packageSequenceNumber)&&target.packageSequenceNumber>=1&&target.packageSequenceNumber<=20)return 'box:'+target.packageSequenceNumber;throw new HelperBindingError('HELPER_TARGET_INVALID','Choose all boxes together or one numbered box.');}
/** Deliberately in memory: a restarted worker requires Fill again. */
export function createTabBindings({now=Date.now,maxEntries=100}={}){
  const tabs=new Map();
  const prune=()=>{for(const[id,binding]of tabs)if(binding.expiresAt<=now())tabs.delete(id);};
  return {
    clear(tabId){tabs.delete(tabId);},
    current(tabId,carrier,snapshot){prune();const binding=tabs.get(tabId);if(!binding||binding.carrier!==carrier||binding.snapshotId!==snapshot?.snapshotId)return null;return binding.targetKey==='shipment'?{scope:'shipment'}:{scope:'box',packageSequenceNumber:Number(binding.targetKey.slice(4))};},
    bind(tabId,carrier,snapshot,target={}){
      prune();if(!Number.isInteger(tabId)||!['dhl','fedex','ups','usps'].includes(carrier)||typeof snapshot?.snapshotId!=='string'||!Number.isFinite(snapshot.expiresAt)||snapshot.expiresAt<=now())throw new HelperBindingError('HELPER_PACKAGE_EXPIRED','Prepare this package in ShipSimple, then use Fill package details again.');
      tabs.delete(tabId);while(tabs.size>=maxEntries)tabs.delete(tabs.keys().next().value);
      tabs.set(tabId,{carrier,snapshotId:snapshot.snapshotId,expiresAt:snapshot.expiresAt,targetKey:targetKey(target)});
    },
    require(tabId,carrier,snapshot,target={}){
      prune();const binding=tabs.get(tabId);
      if(!binding)throw new HelperBindingError('HELPER_TAB_NOT_PAIRED','Use Fill package details in this same carrier tab first, check the form, then request a fresh quote. If the helper restarted, Fill again.');
      if(binding.carrier!==carrier||binding.snapshotId!==snapshot?.snapshotId||snapshot.expiresAt<=now()){tabs.delete(tabId);throw new HelperBindingError('HELPER_TAB_PACKAGE_CHANGED','ShipSimple has a different or expired package. Use Fill package details again in this carrier tab, check it, and get a fresh quote before reading prices.');}
      if(binding.targetKey!==targetKey(target)){tabs.delete(tabId);throw new HelperBindingError('HELPER_TAB_TARGET_CHANGED','The selected boxes changed. Use Fill package details again for this selection, check it, and request a fresh carrier quote before reading prices.');}
      return {...binding};
    },
    get size(){prune();return tabs.size;}
  };
}
