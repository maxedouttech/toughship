// Run through scripts/test-safety/launch.mjs.
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {checkCounterWorkflow} from './counter-review-fixture.mjs';

const qa = await createQaRunner(import.meta.url);
await checkCounterWorkflow(qa, 'pricing-review', 'tests/pricing-review-flow.mjs',
  {storePrices:{markupPercent:'0', flatFee:'1.85'}});
