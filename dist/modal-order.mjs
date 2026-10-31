let installed=false;
/** Keep native dialog top-layer order and DOM/keyboard order consistent.
 * Move only a closed body-level dialog, before its native opening completes.
 * Existing elements, handlers, draft fields and authorization stay untouched.
 */
export function initModalOrder(){
 if(installed)return;installed=true;
 document.addEventListener('beforetoggle',event=>{
  const dialog=event.target;
  if(event.oldState!=='closed'||event.newState!=='open'||!(dialog instanceof HTMLDialogElement)||dialog.open||dialog.parentElement!==document.body)return;
  if(document.body.lastElementChild!==dialog)document.body.append(dialog);
 },true);
}
