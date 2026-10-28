/** ISOLATED QA: real main app/API, synthetic local records, fake queue, no device. */
import {writeFile} from 'node:fs/promises';
import {deflateSync,crc32} from 'node:zlib';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createLabelDesignerStore} from '../lib/label-designer-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {validateZpl} from '../lib/printer.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),designer=await createLabelDesignerStore({memory:true});let prints=0;
function png(){const chunk=(name,bytes)=>{const type=Buffer.from(name),length=Buffer.alloc(4),crc=Buffer.alloc(4);length.writeUInt32BE(bytes.length);crc.writeUInt32BE(crc32(Buffer.concat([type,bytes])));return Buffer.concat([length,type,bytes,crc]);},header=Buffer.alloc(13);header.writeUInt32BE(32,0);header.writeUInt32BE(24,4);header[8]=8;header[9]=2;const rows=Buffer.alloc((32*3+1)*24,255);for(let y=0;y<24;y++){rows[y*97]=0;for(let x=4;x<28;x++)if(y>=4&&y<20)for(let c=0;c<3;c++)rows[y*97+1+x*3+c]=0;}return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);}
await writeFile('output/designer-synthetic-logo.png',png());
const printer={listPrinters:base.printer.listPrinters,async printZpl(input){validateZpl(input.dataBase64);prints++;if(prints===1)throw Object.assign(Error('Synthetic ambiguous Windows reply'),{needsManualCheck:true});return {status:'queued',windowsJobId:700+prints};}},api=createApi({store:base.store,security:base.security,shipmentStore:base.shipmentStore,labelDesignerStore:designer,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer,fetchImpl:async()=>{throw Error('ISOLATED DESIGNER QA BLOCKED EXTERNAL NETWORK');}});
const server=await createAppServer({store:base.store,security:base.security,apiHandler:async(req,res,url,context)=>{if(url.pathname==='/api/label-designer-qa'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,designer:designer.snapshot(),prints,counters:base.counters}));return true;}return api(req,res,url,context);}});server.listen(4220,'127.0.0.1',()=>console.log('ISOLATED DESIGNER QA4220: memory-only, fake queue, no supplier/carrier accounts, real postage, funds or printer.'));
