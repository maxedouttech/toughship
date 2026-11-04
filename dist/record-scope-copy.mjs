/** Describe actual acknowledged scope; never guess from hostname or a PC name. */
export function recordScope(state){if(!state)return {mode:'preview',place:'the preview'};if(state.practice)return {mode:'practice',place:'the practice workspace'};const shared=typeof state.station?.shared==='boolean'?state.station.shared:state.register?.station?.sharedStore;if(shared===true)return {mode:'shared',place:'the shared store'};if(shared===false)return {mode:'standalone',place:'this store on this PC'};return {mode:'unknown',place:'the store'};}
export function recordSaved(label,state){const scope=recordScope(state);if(scope.mode==='preview')return 'Preview only. No store record was saved.';if(scope.mode==='practice')return label+' saved in practice. The real store is unchanged.';return label+' saved to '+scope.place+'.';}
export function recordConsent(label,state,person='The customer'){const scope=recordScope(state);return person+' agreed to save '+label+' in '+scope.place+'.';}
export const windowScopeCopy=()=> 'These changes are in this window until you save them.';
export const registerOnlyCopy=(label='This setting')=>label+' stays only on this register.';
