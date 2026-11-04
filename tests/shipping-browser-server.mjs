import {initialOwnerSecurity} from '../lib/owner-security-format.mjs';
import {fixturePaymentLedger} from './register-test-ledger.mjs';
/**
 * ISOLATED BROWSER QA ONLY.
 * All settings/jobs are in memory. All carrier and printer dependencies are fake.
 * Nothing in this fixture can buy postage, contact a carrier, or print to Windows.
 * Never import this fixture from production code or package it as a store launcher.
 */
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createMemoryReportStore} from '../lib/reports.mjs';
import {getShipmentPackages} from '../lib/packages.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {CarrierError} from '../lib/carriers/common.mjs';
import {PrintError,createTestLabel,validateZpl} from '../lib/printer.mjs';

export const QA_PIN='824691';
export const QA_PRINTER_NAME='ISOLATED QA Zebra ZD421 203dpi ZPL - NO DEVICE';
const IDS=['dhl','fedex','ups','usps'];
const RATE_CENTS={dhl:2000,fedex:1800,ups:1000,usps:1400};
const FIXTURE_WARNING='ISOLATED QA FIXTURE: invented test data, not a carrier quote or valid postage. No external network or physical printer is connected.';

function testPdf() {
  const content='BT /F1 18 Tf 40 740 Td (ISOLATED QA - NOT A CUSTOMS DOCUMENT) Tj 0 -30 Td /F1 11 Tf (Test PDF only. No carrier shipment, payment, or print occurred.) Tj ET';
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
  ];
  let output='%PDF-1.4\n',offsets=[0];
  for(const [index,object]of objects.entries()){offsets.push(Buffer.byteLength(output));output+=`${index+1} 0 obj\n${object}\nendobj\n`;}
  const xref=Buffer.byteLength(output);
  output+=`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(value=>`${String(value).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(output).toString('base64');
}

function service(carrier,international) {
  return {
    dhl:{code:'P',name:'DHL Express'},
    fedex:{code:international?'INTERNATIONAL_PRIORITY':'FEDEX_GROUND',name:international?'FedEx International Priority':'FedEx Ground'},
    ups:{code:international?'07':'03',name:international?'UPS Worldwide Express':'UPS Ground'},
    usps:{code:international?'PRIORITY_MAIL_INTERNATIONAL':'PRIORITY_MAIL',name:international?'USPS Priority Mail International':'USPS Priority Mail'},
  }[carrier];
}

export async function createShippingBrowserFixture({
  printFailure=process.env.SHIPSIMPLE_QA_PRINT_FAILURE==='1',
  purchaseUnknown=process.env.SHIPSIMPLE_QA_PURCHASE_UNKNOWN==='1',
  log=message=>console.log(message),
}={}) {
  const now=Date.now();
  const counters={rateSearches:0,purchases:0,prints:0,testPrints:0,voids:0,blockedExternalRequests:0};
  const qaPrinter={name:QA_PRINTER_NAME,driverName:'ZDesigner ZD421-203dpi ZPL',portName:'QA_ONLY_NO_DEVICE',status:'ISOLATED QA - simulated',dpi:203,isZebra:true,model:'ZD421'};
  const settings={
    businessName:'ISOLATED QA - NOT A REAL SHIPPING STORE',configured:true,markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff',
    origin:{streetLines:['123 Example Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'QA Sender',company:'ISOLATED QA Store',phone:'+12095550100',email:'qa-sender@example.test'}},
  };
  const carriers={
    dhl:{environment:'production',username:'ISOLATED_QA_DHL',password:'NOT_A_REAL_SECRET',accountNumber:'123456789'},
    fedex:{environment:'production',clientId:'ISOLATED_QA_FEDEX',clientSecret:'NOT_A_REAL_SECRET',accountNumber:'123456789'},
    ups:{environment:'production',clientId:'ISOLATED_QA_UPS',clientSecret:'NOT_A_REAL_SECRET',accountNumber:'QA1234'},
    usps:{environment:'production',clientId:'ISOLATED_QA_USPS',clientSecret:'NOT_A_REAL_SECRET',accountNumber:'1234567890',pricingType:'COMMERCIAL',accountType:'EPS',crid:'12345678',mid:'123456789',manifestMid:'123456789'},
  };
  const shipping={printerName:QA_PRINTER_NAME,dpi:203,widthInches:4,heightInches:6,enabledCarriers:IDS,verifiedAt:new Date(now).toISOString(),dhl4x6Validated:false,test:{id:'QA-INITIAL-TEST',windowsJobId:9000,at:new Date(now).toISOString()}};
  const store=createMemoryStore({settings,carriers,shipping,managerPinHash:await hashPin(QA_PIN),ownerSecurity:initialOwnerSecurity(now)});
  const shipmentStore=createMemoryShipmentStore();
  const security=createSecurity({store});
  const adapters=Object.fromEntries(IDS.map(carrier=>[carrier,async shipment=>{
    counters.rateSearches++;
    const international=shipment.destination.countryCode!=='US',selected=service(carrier,international),packageCount=getShipmentPackages(shipment).length;
    return {rates:[{carrier,packageCount,serviceCode:selected.code,serviceName:`ISOLATEDQA ${selected.name}`,baseCents:RATE_CENTS[carrier]+(packageCount-1)*777,currency:'USD',pricingBasis:carrier==='usps'?'commercial':'account',deliveryText:null,deliveryDate:null,carrierOptions:carrier==='usps'?{rateIndicator:'SP',processingCategory:'MACHINABLE',destinationEntryFacilityType:'NONE',priceType:'COMMERCIAL',SKU:'QA-ONLY-NOT-REAL'}:{},warnings:[FIXTURE_WARNING]}],warnings:[]};
  }]));
  const label=Buffer.from('^XA\n^PW812\n^LL1218\n^FO35,80^A0N,35,35^FDISOLATED QA FIXTURE^FS\n^FO35,160^A0N,30,30^FDNOT POSTAGE - NO SHIPMENT^FS\n^FO35,230^A0N,25,25^FDNO PHYSICAL PRINT OCCURRED^FS\n^PQ1\n^XZ').toString('base64');
  const shippingAdapters=Object.fromEntries(IDS.map(carrier=>[carrier,{
    validateShipment(shipment,_credentials,options={}) {
      if(carrier==='dhl'&&options.dhl4x6Validated!==true)throw new CarrierError('LABEL_VALIDATION_REQUIRED','ISOLATED QA: DHL still requires the manager printer-validation policy.');
      if(!shipment.destination?.streetLines?.[0]||!shipment.destination?.contact?.name)throw new CarrierError('INVALID_SHIPMENT','ISOLATED QA: supply recipient contact and street address.');
      return true;
    },
    async createShipment(shipment,_credentials,options={}) {
      this.validateShipment(shipment,_credentials,options);
      counters.purchases++;
      const trackingNumber=`ISOLATEDQA-${carrier.toUpperCase()}-${String(counters.purchases).padStart(6,'0')}`;
      log(`ISOLATED QA: simulated ${carrier} purchase #${counters.purchases}; no carrier was contacted.`);
      if(purchaseUnknown){const error=new CarrierError('PURCHASE_UNKNOWN','ISOLATED QA: simulated lost carrier response; do not buy again.');error.recovery={carrier,trackingNumber,shipmentId:trackingNumber};throw error;}
      const pieces=getShipmentPackages(shipment).map((piece,index)=>({sequenceNumber:index+1,trackingNumber:index===0?trackingNumber:`${trackingNumber}-BOX${index+1}`}));
      return {carrier,packageCount:pieces.length,packages:pieces,trackingNumber,shipmentId:`QA-SHIPMENT-${counters.purchases}`,labels:pieces.map(piece=>({format:'ZPL',dataBase64:pieces.length===1?label:Buffer.from(Buffer.from(label,'base64').toString().replace('^XZ',`^FO35,300^A0N,22,22^FDBOX ${piece.sequenceNumber} ${piece.trackingNumber}^FS\n^XZ`)).toString('base64'),widthInches:4,heightInches:6,dpi:203,packageSequenceNumber:piece.sequenceNumber,trackingNumber:piece.trackingNumber})),documents:shipment.destination.countryCode==='US'?[]:[{format:'PDF',dataBase64:testPdf(),type:'ISOLATED QA test document - NOT a customs form'}],carrierChargeCents:RATE_CENTS[carrier]+(pieces.length-1)*777,currency:'USD',warnings:[FIXTURE_WARNING]};
    },
    async voidShipment(record) {
      counters.voids++;
      if(carrier==='dhl')throw new CarrierError('VOID_UNSUPPORTED','ISOLATED QA: MyDHL has no shipment void endpoint; no carrier action occurred.');
      log(`ISOLATED QA: simulated ${carrier} void #${counters.voids}; no carrier was contacted.`);
      return {carrier,trackingNumber:record.trackingNumber,status:'voided',refundConfirmed:false,warnings:['ISOLATED QA: simulated cancellation only. No carrier label, payment, refund, or shipment exists.']};
    },
  }]));
  const printer={
    listPrinters:async()=>[structuredClone(qaPrinter)],
    createTestLabel,
    async printZpl(request) {
      if(request.printerName!==QA_PRINTER_NAME)throw new PrintError('INVALID_PRINTER','Only the isolated QA printer is available.');
      validateZpl(request.dataBase64);
      const isTest=request.documentName==='ShipSimple TEST ONLY - NOT POSTAGE';
      if(isTest)counters.testPrints++;else counters.prints++;
      const windowsJobId=9000+counters.prints+counters.testPrints;
      log(`ISOLATED QA: simulated ${isTest?'test label':'saved shipping label'} print; no Windows print queue was contacted.`);
      if(printFailure&&!isTest)throw new PrintError('PRINT_UNCONFIRMED','ISOLATED QA: simulated interrupted print response. Check the simulated queue before reprinting.',{needsManualCheck:true,windowsJobId});
      return {status:'queued',windowsJobId};
    },
  };
  const fetchImpl=async()=>{counters.blockedExternalRequests++;throw new Error('EXTERNAL NETWORK DISABLED IN ISOLATED SHIPPING QA');};
  const apiHandler=createApi({paymentLedger:fixturePaymentLedger,store,security,shipmentStore,reportStore:createMemoryReportStore(),adapters,shippingAdapters,printer,fetchImpl});
  const server=await createAppServer({store,security,apiHandler,fetchImpl});
  return {server,store,shipmentStore,counters,security,printer,adapters,shippingAdapters};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const fixture=await createShippingBrowserFixture();
  fixture.server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'ISOLATED QA: port 4188 is occupied. Stop the existing QA server first.':'ISOLATED QA server could not start.');process.exitCode=1;});
  fixture.server.listen(4188,'127.0.0.1',()=>{
    console.log('ISOLATED SHIPPING QA ONLY: http://127.0.0.1:4188');
    console.log('NO REAL CREDENTIALS. NO CARRIER NETWORK. NO POSTAGE PURCHASE. NO WINDOWS PRINTING.');
    console.log(`Manager QA PIN: ${QA_PIN}. Printer: ${QA_PRINTER_NAME}. UPS fixture is $10.00 cost / $12.00 customer total.`);
    console.log('DHL remains gated until the manager explicitly checks its simulated validation policy.');
    console.log(`Fault scenarios: print failure=${process.env.SHIPSIMPLE_QA_PRINT_FAILURE==='1'}, purchase unknown=${process.env.SHIPSIMPLE_QA_PURCHASE_UNKNOWN==='1'}.`);
  });
}
