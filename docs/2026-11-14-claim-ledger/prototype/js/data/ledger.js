// The SAMPLE ledger: claim-level rows. The real Stage 1 collector will emit this same shape.
import { seededRandom } from './random.js';
import { generateTcs } from './pipeline-gen.js';
import { generateHealth, generateLanes } from './lanes-gen.js';

const SEED = 20261114;

export const buildSampleLedger = () => {
  const random = seededRandom(SEED);
  return Object.freeze({
    sample: true,
    tcs: generateTcs(random, 412),
    lanes: generateLanes(random),
    health: generateHealth(random),
  });
};
