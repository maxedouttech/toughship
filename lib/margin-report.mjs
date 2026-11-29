import {validateRegisterState} from './register.mjs';
import {recordedRefundCost} from './cost-evidence-core.mjs';
import {accountingCsv,accountingLocalDate,accountingMoney} from './accounting-export-format.mjs';
import {allCatalogItems} from './catalog-lifecycle.mjs';

const ISO_DATE=/^\d{4}-\d{2}-\d{2}$/;

export class MarginReportError extends Error{
  constructor(code,message,status=400){super(message);this.name='MarginReportError';this.code=code;this.status=status;}
}
const fail=(code,message,status=400)=>{throw new MarginReportError(code,message,status);};

function checkDate(value,fallback){
  if(!value)return fallback;
  if(typeof value!=='string'||!ISO_DATE.test(value))fail('MARGIN_INVALID_DATE','Choose valid YYYY-MM-DD dates.');
  const parsed=Date.parse(value+'T00:00:00Z');
  if(!Number.isFinite(parsed)||new Date(parsed).toISOString().slice(0,10)!==value)fail('MARGIN_INVALID_DATE','Choose valid calendar dates.');
  return value;
}

function stationMatches(record,stationId){
  if(!stationId||stationId==='all')return true;
  if(stationId==='unassigned')return record.stationId===undefined;
  return record.stationId===stationId;
}

function marginBasisPoints(profitCents,revenueCents){
  if(!Number.isSafeInteger(revenueCents)||revenueCents<=0)return null;
  return Number((BigInt(profitCents)*10000n+(profitCents>=0?BigInt(Math.floor(revenueCents/2)):-BigInt(Math.floor(revenueCents/2))))/BigInt(revenueCents));
}

export function buildRecordedMarginReport(registerState,{from='',to='',stationId='all',timeZone='America/Los_Angeles',businessName='ShipSimple',now=Date.now()}={}){
  validateRegisterState(registerState);
  const today=accountingLocalDate(now,timeZone);
  const start=checkDate(from,today);
  const end=checkDate(to,today);
  if(start>end)fail('MARGIN_INVALID_DATE','The start date must be on or before the end date.');

  const dayOf=ts=>accountingLocalDate(ts,timeZone);
  const inRange=ts=>{const d=dayOf(ts);return d>=start&&d<=end;};

  // Map saleId -> Map<sourceLineId, costEvidenceLine>
  const evidenceBySale=new Map();
  for(const record of Object.values(registerState.recordedCatalogCosts||{})){
    if(record.kind!=='sale')continue;
    const byLine=new Map();
    for(const line of record.lines||[])byLine.set(line.sourceLineId,line);
    evidenceBySale.set(record.sourceId,byLine);
  }

  const catalogById=new Map(allCatalogItems(registerState).map(item=>[item.id,item]));
  const items=new Map();
  const bucketFor=(key,meta)=>{
    let row=items.get(key);
    if(!row){
      row={
        itemId:meta.itemId||null,
        name:meta.name||'Item',
        category:meta.category||'products',
        netUnits:0,
        soldUnits:0,
        refundedUnits:0,
        netRevenueCents:0,
        knownCostRevenueCents:0,
        unknownCostRevenueCents:0,
        knownCogsCents:0,
        knownGrossProfitCents:0,
        knownMarginBasisPoints:null,
        knownUnits:0,
        unknownUnits:0,
        hasUnknownCost:false,
      };
      items.set(key,row);
    }
    return row;
  };

  let saleCount=0,refundCount=0;
  let totalNetRevenueCents=0,totalKnownRevenueCents=0,totalUnknownRevenueCents=0,totalKnownCogsCents=0;
  let totalKnownUnits=0,totalUnknownUnits=0;

  // 1. Process sales in range
  for(const sale of Object.values(registerState.sales||{})){
    if(!inRange(sale.createdAt)||!stationMatches(sale,stationId))continue;
    saleCount++;
    const lineEvidence=evidenceBySale.get(sale.id);
    for(const line of sale.lines||[]){
      const refItemId=line.itemId||line.packingStockItemId||null;
      const catalogItem=refItemId?catalogById.get(refItemId):null;
      const key=refItemId?`item:${refItemId}`:`cat:${line.category}:${line.name}`;
      const row=bucketFor(key,{itemId:refItemId,name:catalogItem?.name||line.name,category:line.category});

      row.soldUnits+=line.quantity;
      row.netUnits+=line.quantity;
      row.netRevenueCents+=line.subtotalCents;
      totalNetRevenueCents+=line.subtotalCents;

      const ev=lineEvidence?.get(line.id);
      if(ev?.cost?.status==='known'){
        row.knownUnits+=line.quantity;
        row.knownCostRevenueCents+=line.subtotalCents;
        row.knownCogsCents+=ev.cost.totalCostCents;
        totalKnownUnits+=line.quantity;
        totalKnownRevenueCents+=line.subtotalCents;
        totalKnownCogsCents+=ev.cost.totalCostCents;
      }else{
        row.unknownUnits+=line.quantity;
        row.unknownCostRevenueCents+=line.subtotalCents;
        row.hasUnknownCost=true;
        totalUnknownUnits+=line.quantity;
        totalUnknownRevenueCents+=line.subtotalCents;
      }
    }
  }

  // 2. Process refunds in chronological order so cumulative cost-share allocation is exact
  const allRefunds=Object.values(registerState.refunds||{}).sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id));
  const cumulativeReturned=new Map();

  for(const refund of allRefunds){
    const sale=registerState.sales?.[refund.saleId];
    if(!sale)continue;
    const lineEvidence=evidenceBySale.get(sale.id);
    const active=inRange(refund.createdAt)&&stationMatches(refund,stationId);
    if(active)refundCount++;

    for(const rLine of refund.lines||[]){
      const saleLine=sale.lines?.find(l=>l.id===rLine.lineId);
      if(!saleLine)continue;
      const retKey=`${sale.id}:${saleLine.id}`;
      const alreadyReturned=cumulativeReturned.get(retKey)||0;
      cumulativeReturned.set(retKey,alreadyReturned+rLine.quantity);
      if(!active)continue;

      const refItemId=saleLine.itemId||saleLine.packingStockItemId||null;
      const catalogItem=refItemId?catalogById.get(refItemId):null;
      const key=refItemId?`item:${refItemId}`:`cat:${saleLine.category}:${saleLine.name}`;
      const row=bucketFor(key,{itemId:refItemId,name:catalogItem?.name||saleLine.name,category:saleLine.category});

      row.refundedUnits+=rLine.quantity;
      row.netUnits-=rLine.quantity;
      row.netRevenueCents-=rLine.subtotalCents;
      totalNetRevenueCents-=rLine.subtotalCents;

      const ev=lineEvidence?.get(saleLine.id);
      if(ev?.cost?.status==='known'){
        const alloc=recordedRefundCost({
          line:ev,
          alreadyReturnedQuantity:alreadyReturned,
          returnedQuantity:rLine.quantity,
          restocked:rLine.restocked===true,
        });
        row.knownUnits-=rLine.quantity;
        row.knownCostRevenueCents-=rLine.subtotalCents;
        row.knownCogsCents-=alloc.restockCreditCents;
        totalKnownUnits-=rLine.quantity;
        totalKnownRevenueCents-=rLine.subtotalCents;
        totalKnownCogsCents-=alloc.restockCreditCents;
      }else{
        row.unknownUnits-=rLine.quantity;
        row.unknownCostRevenueCents-=rLine.subtotalCents;
        row.hasUnknownCost=true;
        totalUnknownUnits-=rLine.quantity;
        totalUnknownRevenueCents-=rLine.subtotalCents;
      }
    }
  }

  const rows=[...items.values()].map(row=>{
    row.knownGrossProfitCents=row.knownCostRevenueCents-row.knownCogsCents;
    row.knownMarginBasisPoints=marginBasisPoints(row.knownGrossProfitCents,row.knownCostRevenueCents);
    return row;
  }).sort((a,b)=>b.knownGrossProfitCents-a.knownGrossProfitCents||b.netRevenueCents-a.netRevenueCents||a.name.localeCompare(b.name));

  const totalKnownGrossProfitCents=totalKnownRevenueCents-totalKnownCogsCents;
  const totalKnownMarginBasisPoints=marginBasisPoints(totalKnownGrossProfitCents,totalKnownRevenueCents);

  return {
    kind:'recorded_margin',
    costBasis:'recorded_catalog_cost_only',
    businessName,
    timeZone,
    today,
    capturedAt:now,
    filters:{from:start,to:end,stationId},
    summary:{
      saleCount,
      refundCount,
      netRevenueCents:totalNetRevenueCents,
      knownCostRevenueCents:totalKnownRevenueCents,
      unknownCostRevenueCents:totalUnknownRevenueCents,
      knownCogsCents:totalKnownCogsCents,
      knownGrossProfitCents:totalKnownGrossProfitCents,
      knownMarginBasisPoints:totalKnownMarginBasisPoints,
      knownUnits:totalKnownUnits,
      unknownUnits:totalUnknownUnits,
    },
    rows,
    notices:[
      'Owner-only report. Costs come strictly from the immutable catalog cost snapshot recorded when each sale was completed; later cost edits are never applied retroactively.',
      'Lines without a recorded cost snapshot (such as postage, services, or items with blank unit cost at sale time) are reported separately under Unknown-cost revenue and excluded from Gross Margin %.',
      'Refunded units that were restocked credit back their original allocated cost; damaged/non-restocked refunds keep their original cost recognized.',
    ],
  };
}

export function recordedMarginCsv(report){
  const columns=[
    'item_name','category','net_units','net_revenue_usd','known_cost_revenue_usd',
    'unknown_cost_revenue_usd','recorded_cogs_usd','known_gross_profit_usd','known_margin_percent',
  ];
  const data=(report.rows||[]).map(r=>[
    r.name,
    r.category,
    r.netUnits,
    accountingMoney(r.netRevenueCents),
    accountingMoney(r.knownCostRevenueCents),
    accountingMoney(r.unknownCostRevenueCents),
    accountingMoney(r.knownCogsCents),
    accountingMoney(r.knownGrossProfitCents),
    r.knownMarginBasisPoints===null?'':(r.knownMarginBasisPoints/100).toFixed(2)+'%',
  ]);
  const bytes=accountingCsv(columns,data);
  return {
    filename:`ShipSimple-gross-margin-${report.filters.from}-to-${report.filters.to}.csv`,
    csv:bytes.toString('utf8'),
    bytes,
  };
}
