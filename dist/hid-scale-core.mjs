// USB-IF HID POS 1.02, weighing page 0x8D. WebHID supplies the descriptor and
// input report ID separately; there is intentionally no fixed packet layout.
export const METTLER_VENDOR_ID=0x0eb8;
export const SCALE_USAGE_PAGE=0x8d;
export const SCALE_USAGE=0x01;
export class HidScaleError extends Error{constructor(code,message){super(message);this.name='HidScaleError';this.code=code;}}
const fail=(code,message)=>{throw new HidScaleError(code,message);};
const unsupported=()=>fail('SCALE_DESCRIPTOR_UNSUPPORTED','This scale’s USB report format is not supported. Keep HIDPOS selected and enter the display weight for now.');
const usage=value=>{if(!Number.isInteger(value)||value<0||value>0xffffffff)return null;return {page:value>0xffff?value>>>16:SCALE_USAGE_PAGE,id:value&0xffff};};
const sameUsage=(value,id)=>{const u=usage(value);return u?.page===SCALE_USAGE_PAGE&&u.id===id;};
const inGroup=(value,min,max)=>{const u=usage(value);return u?.page===SCALE_USAGE_PAGE&&u.id>=min&&u.id<=max;};
const statusNames=Object.freeze({0x71:['fault','Check the scale display. The scale is reporting a fault.'],0x72:['zero','Put the packed box on the scale.'],0x73:['moving','Wait for the weight to stop changing.'],0x74:['stable','Weight is steady.'],0x75:['under_zero','Remove the box and check the scale’s zero.'],0x76:['overload','The box is over the scale’s weight limit.'],0x77:['calibration_required','The scale needs calibration. Enter its displayed weight only after the scale is ready.'],0x78:['zero_required','Remove the box and zero the scale before weighing.']});
const units=Object.freeze({0x51:['mg',1/28349.523125],0x52:['g',1/28.349523125],0x53:['kg',1000/28.349523125],0x5b:['oz',1],0x5c:['lb',16]});
function selectors(item){
 if(item.isRange){const first=usage(item.usageMinimum),last=usage(item.usageMaximum);if(!first||!last||first.page!==last.page||first.id>last.id)return null;return {first,last};}
 if(!Array.isArray(item.usages)||!item.usages.length)return null;return {values:item.usages.map(usage)};
}
function selectorGroup(item,min,max){const list=selectors(item);if(!list)return false;if(list.first)return list.first.page===SCALE_USAGE_PAGE&&list.first.id>=min&&list.last.id<=max;return list.values.every(u=>u?.page===SCALE_USAGE_PAGE&&u.id>=min&&u.id<=max);}
function scalarKind(code){if(sameUsage(code,0x40))return 'weight';if(sameUsage(code,0x41))return 'scaling';if(sameUsage(code,0x70))return 'status';if(sameUsage(code,0x50))return 'unit';return null;}
export function isMettlerHidScale(device){return device?.vendorId===METTLER_VENDOR_ID&&Array.isArray(device.collections)&&device.collections.some(c=>c.usagePage===SCALE_USAGE_PAGE&&c.usage===SCALE_USAGE);}
export function compileHidScaleDescriptor(device){
 if(!isMettlerHidScale(device))fail('SCALE_DEVICE_UNSUPPORTED','Choose the Mettler Toledo scale connected to this register.');
 const reports=new Map();let complete=0;
 for(const collection of device.collections.filter(c=>c.usagePage===SCALE_USAGE_PAGE&&c.usage===SCALE_USAGE)){
  if(!Array.isArray(collection.inputReports)||collection.inputReports.length>256)unsupported();
  // A top-level WebHID collection is already flattened, including its children.
  for(const report of collection.inputReports){
   if(!Number.isInteger(report.reportId)||report.reportId<0||report.reportId>255||!Array.isArray(report.items)||report.items.length>256||reports.has(report.reportId))unsupported();
   const fields={};let offset=0;
   for(const item of report.items){
    const bits=item.reportSize,count=item.reportCount;if(!Number.isInteger(bits)||bits<1||bits>32||!Number.isInteger(count)||count<1||count>128||offset+bits*count>32768)unsupported();
    if(!item.isConstant){
     let arrayKind=item.isArray?(selectorGroup(item,0x71,0x78)?'status':selectorGroup(item,0x51,0x5c)?'unit':null):null;
     for(let index=0;index<count;index++){
      const code=item.isRange?Number(item.usageMinimum)+index:item.usages?.[Math.min(index,(item.usages?.length||1)-1)],kind=arrayKind||(!item.isArray?scalarKind(code):null);
      if(!kind)continue;if(fields[kind]||count!==1||item.isAbsolute===false||item.isBufferedBytes||!Number.isInteger(item.logicalMinimum)||!Number.isInteger(item.logicalMaximum)||item.logicalMinimum>item.logicalMaximum)unsupported();
      if(kind==='status'&&!arrayKind&&(item.logicalMinimum!==1||item.logicalMaximum!==8))unsupported();
      if(kind==='unit'&&!arrayKind&&(item.logicalMinimum!==1||item.logicalMaximum>12))unsupported();
      fields[kind]={offset:offset+bits*index,bits,signed:item.logicalMinimum<0,min:item.logicalMinimum,max:item.logicalMaximum,selector:arrayKind?selectors(item):null};
     }
    }
    offset+=bits*count;
   }
   if(fields.weight&&fields.status&&fields.unit&&fields.scaling)complete++;
   reports.set(report.reportId,{reportId:report.reportId,byteLength:Math.ceil(offset/8),fields});
  }
 }
 if(!complete)unsupported();return {reports,deviceName:String(device.productName||'Mettler Toledo USB scale').replace(/[\u0000-\u001f\u007f]/g,'').slice(0,100)};
}
function readBits(data,field){let value=0;for(let bit=0;bit<field.bits;bit++)value+=((data.getUint8((field.offset+bit)>>3)>>>((field.offset+bit)&7))&1)*2**bit;if(field.signed&&value>=2**(field.bits-1))value-=2**field.bits;if(value<field.min||value>field.max)fail('SCALE_REPORT_INVALID','The scale sent an invalid reading. Wait for a new steady weight.');return value;}
function selectedUsage(field,value,base){if(!field.selector)return base+value;const index=value-field.min;if(field.selector.first){const id=field.selector.first.id+index;return id<=field.selector.last.id?id:null;}return field.selector.values[index]?.id??null;}
export function parseHidScaleReport(layout,{reportId,data}={}){
 const report=layout?.reports?.get(reportId);if(!report)return {status:'ignored'};
 if(!(data instanceof DataView)||data.byteLength<report.byteLength||data.byteLength>4096)fail('SCALE_REPORT_INVALID','The scale sent an incomplete reading. Wait for a new steady weight.');
 const fields=report.fields;if(!fields.status)return fields.weight||fields.unit||fields.scaling?{status:'waiting',message:'Waiting for a complete steady weight from the scale.'}:{status:'ignored'};
 const statusCode=selectedUsage(fields.status,readBits(data,fields.status),0x70),status=statusNames[statusCode];if(!status)fail('SCALE_STATUS_UNSUPPORTED','The scale’s status could not be confirmed. Check its display.');
 if(status[0]!=='stable')return {status:status[0],message:status[1]};
 if(!fields.weight||!fields.unit||!fields.scaling)return {status:'waiting',message:'Waiting for a complete steady weight from the scale.'};
 const unitCode=selectedUsage(fields.unit,readBits(data,fields.unit),0x50),unit=units[unitCode];if(!unit)fail('SCALE_UNIT_UNSUPPORTED','Set the scale to pounds, ounces, grams or kilograms, then weigh again.');
 const rawWeight=readBits(data,fields.weight),scaling=readBits(data,fields.scaling);if(!Number.isInteger(scaling)||scaling< -127||scaling>127)fail('SCALE_REPORT_INVALID','The scale’s weight precision could not be confirmed.');
 // Data Scaling is the HID POS base-ten exponent. Do not apply the descriptor's
 // unitExponent again; that describes the field and would double-scale weight.
 const sourceWeight=rawWeight*10**scaling,total=sourceWeight*unit[1];
 if(!Number.isFinite(total)||total<=0||total>160000)fail('SCALE_WEIGHT_INVALID',total===0?'Put the packed box on the scale.':'Check the scale display. This weight cannot be used for a package.');
 const ticks=Math.ceil(total*10000-1e-7);if(!Number.isSafeInteger(ticks)||ticks<=0)fail('SCALE_WEIGHT_INVALID','Check the scale display. This weight is too small to use.');
 const pounds=Math.floor(ticks/160000),ounces=(ticks-pounds*160000)/10000;
 return {status:'stable',message:'Weight is steady.',reading:{pounds,ounces,totalOunces:ticks/10000,sourceUnit:unit[0],sourceWeight,reportId}};
}
