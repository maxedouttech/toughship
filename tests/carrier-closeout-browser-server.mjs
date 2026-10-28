import {closeoutServerFixture} from './carrier-closeout-server-fixture.mjs';
const fixture=await closeoutServerFixture({port:4296,lostCreate:true});
console.log('ISOLATED carrier paperwork QA4296: memory-only actual main UI, paid register, synthetic carrier/PDF; no physical printing or external services.');
