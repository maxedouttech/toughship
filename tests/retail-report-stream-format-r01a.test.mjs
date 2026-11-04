import test from 'node:test';
import assert from 'node:assert/strict';
import {accountingCsvRow} from '../lib/accounting-export-format.mjs';
import {retailReportCsv,retailReportCsvSchema,retailReportMath} from '../lib/retail-reports.mjs';

test('streamed stock CSV keeps original columns, one BOM, formula protection, leading-zero codes and unknown versus zero price',()=>{
 const schema=retailReportCsvSchema('stock'),rows=[
  {id:'10000000-0000-4000-8000-000000000001',name:'=SUM(1,2)',barcode:'00000123',category:'products',retailCategoryName:'Retail',active:true,trackStock:true,stockQuantity:3,reorderPoint:1,lowStock:false,unitPriceCents:0},
  {id:'10000000-0000-4000-8000-000000000002',name:'Legacy "unknown"',barcode:'',category:'products',retailCategoryName:'Uncategorized',active:false,trackStock:false,stockQuantity:null,reorderPoint:null,lowStock:false,unitPriceCents:null},
 ],expected=Buffer.from('\uFEFF"id","name","barcode","category","retail_category_name","active","track_stock","stock_quantity","reorder_point","low_stock","unit_price_usd"\r\n"10000000-0000-4000-8000-000000000001","\'=SUM(1,2)","\'00000123","products","Retail","true","true","3","1","false","0.00"\r\n"10000000-0000-4000-8000-000000000002","Legacy ""unknown""","","products","Uncategorized","false","false","","","false",""\r\n','utf8'),chunks=[Buffer.from('\uFEFF'),accountingCsvRow(schema.columns),...rows.map(row=>accountingCsvRow(schema.row(row)))];
 assert.deepEqual(Buffer.concat(chunks),expected);assert.deepEqual(retailReportCsv({kind:'stock',rows}),expected);assert.equal(Object.isFrozen(schema.columns),true);
 const item=retailReportMath.itemView({...rows[0],unitCostCents:12345},[]);assert.equal(item.currentUnitCostCents,null);assert.equal(item.currentStockValueCents,null);
 assert.throws(()=>retailReportCsvSchema('constructor'),{code:'RETAIL_REPORT_KIND_INVALID'});
});
