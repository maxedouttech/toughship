import { Worker } from 'node:worker_threads';
import { shipmentPackageCount, shipmentPackageSummaries } from './shipment-summary.mjs';

const unavailable = 'The original artwork cannot be previewed here. Check the printed label before attaching it.';
let activeRenders = 0;

export function labelPreviewArtwork(label) {
  if (activeRenders >= 2) return Promise.resolve({note:'Another label preview is being prepared. Close and reopen the preview to try again.'});
  return new Promise(resolve => {
    const worker = new Worker(new URL('./shipping-label-preview-worker.mjs', import.meta.url), {
      workerData: {format:label.format, dataBase64:label.dataBase64, dpi:label.dpi},
      execArgv: [], resourceLimits: {maxOldGenerationSizeMb:112},
    });
    activeRenders++;
    let finished = false;
    const finish = image => {
      if(finished) return;
      finished=true;
      activeRenders--;
      clearTimeout(timer);
      void worker.terminate();
      resolve(image ? {image} : {note:unavailable});
    };
    const timer=setTimeout(()=>finish(null), 6500);
    worker.once('message', finish);
    worker.once('error', ()=>finish(null));
    worker.once('exit', ()=>finish(null));
  });
}

function addressLines(address, contact) {
  if(!address) return [];
  return [contact?.name, contact?.company, ...(address.streetLines||[]),
    [address.city,address.stateProvinceCode||address.state,address.postalCode].filter(Boolean).join(' '), address.countryCode].filter(Boolean);
}

export async function shippingLabelPreview(job, sequence) {
  const count=shipmentPackageCount(job);
  if(!Number.isInteger(sequence)||sequence<1||sequence>count) throw Object.assign(new Error('Choose a box in this shipment.'),{code:'LABEL_PREVIEW_BOX',status:404});
  const s=job.shipment||{}, box=shipmentPackageSummaries(job)[sequence-1];
  const destination=typeof s.destination==='object'?s.destination:{streetLines:[s.destinationStreet,s.destinationStreet2].filter(Boolean),city:s.destinationCity,state:s.destinationState,postalCode:s.destination,countryCode:s.country};
  const sender=s.sender,origin=typeof s.origin==='object'?s.origin:s.originDetails;
  const result={sequence,count,tracking:box.trackingNumber,returnTo:addressLines(sender?.address||origin,sender||origin?.contact),
    deliverTo:addressLines(destination,destination?.contact||job.recipientContact),service:job.serviceName||'',carrier:job.carrier||'',box};
  if(job.status==='prepared') return {...result,kind:'draft'};
  if(job.kind==='untracked_postage') return {...result,kind:'details',note:'Untracked postage uses a protected original. Check the postage on the printed label.'};
  if(job.source==='website') return {...result,kind:'details',note:'The carrier website holds the original label. Open the original shipment there to check its artwork.'};
  if(job.status!=='purchased'||job.cancellation) return {...result,kind:'details',note:'See the saved shipment status before using a label.'};
  const matches=(job.labels||[]).filter(label=>(label.packageSequenceNumber??(count===1?1:0))===sequence);
  if(matches.length!==1||count>1&&(!box.trackingNumber||matches[0].trackingNumber!==box.trackingNumber)) return {...result,kind:'details',note:unavailable};
  const rendered=await labelPreviewArtwork(matches[0]);
  return {...result,kind:rendered.image?'purchased':'details',...rendered};
}
