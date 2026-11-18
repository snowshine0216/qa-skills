import { join } from 'node:path';
import { assertAbsoluteMainRoot, isSafeSegment } from '../../../../../lib/outputSegment.mjs';

/**
 * The one folder a qa-test-plan feature lives in: <main-root>/output/qa-test-plan/<key>.
 * A key is one safe path segment: BCIN-6386, BCIN-1140-android, blind-BCIN-9416-20261020.
 * Pure: resolving the main root (git, QA_SKILLS_MAIN_ROOT) is the caller's job.
 */
export function canonicalFeatureDir({ mainRoot, key }) {
  assertAbsoluteMainRoot(mainRoot);
  if (!isSafeSegment(key)) {
    throw new Error(`invalid feature key ${JSON.stringify(key)}: use one path segment such as BCIN-6386`);
  }
  return join(mainRoot, 'output', 'qa-test-plan', key);
}
