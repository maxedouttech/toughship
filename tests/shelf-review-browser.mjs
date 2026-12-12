// Run through scripts/test-safety/launch.mjs.
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {checkCounterWorkflow} from './counter-review-fixture.mjs';

const qa = await createQaRunner(import.meta.url);
await checkCounterWorkflow(qa, 'shelf-review', 'tests/shelf-review-flow.mjs', {withShelfLabels:true});
