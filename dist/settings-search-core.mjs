// Local, bounded matching for the settings catalog. A result is only a pointer
// to an existing setting; opening it still uses that setting's access checks.
const FILLER=new Set('how do does did i we you my our your the a an to can could would please want need where what which about is are it me this that on for of in with and change set up find help setting settings'.split(' '));
const ALIASES=new Map(Object.entries({company:'store',business:'store',emails:'email',taxes:'tax',receipts:'receipt',receit:'receipt',reciept:'receipt',recipt:'receipt',printers:'printer',barcodes:'barcode',boxes:'box',sizes:'size',colours:'color',colour:'color',colors:'color',employees:'staff',employee:'staff',workers:'staff',worker:'staff',pins:'pin',passwords:'password',subscriptions:'rental',subscription:'rental',rentals:'rental',mailboxes:'mailbox',invoices:'invoice',labels:'label',stickers:'sticker',charges:'charge',fees:'fee',prices:'price',items:'item',products:'product',customers:'customer',suppliers:'supplier',printing:'print',printed:'print'}));
const words=value=>String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('en-US').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function terms(value,{query=false}={}){
 const text=words(value).replace(/\bbar code\b/g,'barcode').replace(/\bsales tax\b/g,'tax').replace(/\bcash register\b/g,'register').replace(/\bpick up\b/g,'pickup');
 return [...new Set(text.split(' ').filter(Boolean).map(word=>ALIASES.get(word)||word).filter(word=>!query||!FILLER.has(word)))];
}
// One inserted/deleted/substituted letter or an adjacent transposition. Short
// words and numbers need an exact/prefix match to avoid unrelated suggestions.
function oneTypo(a,b){
 if(a.length<4||b.length<4||!/^\p{L}+$/u.test(a)||!/^\p{L}+$/u.test(b)||Math.abs(a.length-b.length)>1)return false;
 if(a===b)return true;
 if(a.length===b.length){const diff=[];for(let i=0;i<a.length;i++)if(a[i]!==b[i])diff.push(i);return diff.length===1||diff.length===2&&diff[1]===diff[0]+1&&a[diff[0]]===b[diff[1]]&&a[diff[1]]===b[diff[0]];}
 const [short,long]=a.length<b.length?[a,b]:[b,a];let i=0,j=0,skipped=false;while(i<short.length&&j<long.length){if(short[i]===long[j]){i++;j++;}else{if(skipped)return false;skipped=true;j++;}}return true;
}

export function rankSettingsSearch(records,query){
 const selected=terms(String(query??'').slice(0,200),{query:true}).slice(0,20);if(!selected.length||!Array.isArray(records))return [];
 return records.map((record,index)=>{
  const title=terms(record.title),all=terms([record.title,record.search??record.copy].filter(Boolean).join(' '));let score=0;
  for(const token of selected){
   if(title.includes(token))score+=12;
   else if(all.includes(token))score+=5;
   else if(token.length>=3&&title.some(word=>word.startsWith(token)))score+=8;
   else if(token.length>=3&&all.some(word=>word.startsWith(token)))score+=3;
   else if(title.some(word=>oneTypo(token,word)))score+=4;
   else if(all.some(word=>oneTypo(token,word)))score+=1;
   else return null;
  }
  if(title.join(' ')===selected.join(' '))score+=100;
  else if(title.join(' ').includes(selected.join(' ')))score+=24;
  return {record,index,score};
 }).filter(Boolean).sort((a,b)=>b.score-a.score||a.index-b.index).map(({record})=>record);
}
