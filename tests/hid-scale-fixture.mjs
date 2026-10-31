const code=id=>(0x8d<<16)|id;
export function scaleDescriptor({reportId=3,paddingBits=0,unitExponent=0}={}){
 const selector=(first,last)=>({reportSize:8,reportCount:1,isArray:true,isRange:true,isAbsolute:true,isConstant:false,usageMinimum:code(first),usageMaximum:code(last),logicalMinimum:1,logicalMaximum:last-first+1});
 const value=(id,bits,min,max)=>({reportSize:bits,reportCount:1,isArray:false,isRange:false,isAbsolute:true,isConstant:false,usages:[code(id)],logicalMinimum:min,logicalMaximum:max,unitExponent});
 const items=[...(paddingBits?[{reportSize:paddingBits,reportCount:1,isConstant:true}]:[]),selector(0x71,0x78),selector(0x51,0x5c),value(0x41,8,-127,127),value(0x40,16,0,65535)];
 return {vendorId:0x0eb8,productId:0xf000,productName:'Synthetic Mettler HIDPOS',collections:[{usagePage:0x8d,usage:1,children:[],inputReports:[{reportId,items},{reportId:reportId===4?5:4,items:[selector(0x71,0x78)]}],featureReports:[],outputReports:[]}]};
}
export function reportBytes({status=4,unit=12,scaling=-2,weight=525,paddingBits=0}={}){
 const bytes=new Uint8Array(Math.ceil((40+paddingBits)/8));let cursor=paddingBits;
 for(const[value,bits]of [[status,8],[unit,8],[scaling<0?256+scaling:scaling,8],[weight,16]])for(let bit=0;bit<bits;bit++,cursor++)if((Math.floor(value/2**bit)&1)!==0)bytes[cursor>>3]|=1<<(cursor&7);
 return new DataView(bytes.buffer);
}
export class SyntheticScale extends EventTarget{
 constructor(options={}){super();Object.assign(this,scaleDescriptor(options));this.opened=false;this.openCount=0;this.closeCount=0;}
 async open(){this.openCount++;if(this.openError)throw this.openError;this.opened=true;await this.onOpen?.();}
 async close(){this.closeCount++;this.opened=false;await this.onClose?.();}
 send(values={}){const event=new Event('inputreport');Object.assign(event,{device:this,reportId:values.reportId??this.collections[0].inputReports[0].reportId,data:values.data||reportBytes(values)});this.dispatchEvent(event);}
}
export class SyntheticHid extends EventTarget{
 constructor(devices=[]){super();this.devices=devices;this.getCount=0;this.requestCount=0;}
 async getDevices(){this.getCount++;if(this.getError)throw this.getError;return this.devices;}
 requestDevice(options){this.requestCount++;this.lastOptions=options;if(this.requestError)throw this.requestError;return this.requestResult??Promise.resolve(this.devices.slice(0,1));}
 event(type,device){const event=new Event(type);event.device=device;this.dispatchEvent(event);}
}
export const tick=()=>new Promise(resolve=>setImmediate(resolve));
