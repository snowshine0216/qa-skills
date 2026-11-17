import { isAbsolute, join } from 'node:path';

// A feature key is one safe path segment: BCIN-6386, BCIN-1140-android, blind-BCIN-9416-20261020.
const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * The one folder a qa-test-plan feature lives in: <main-root>/output/qa-test-plan/<key>.
 * Pure: resolving the main root (git, QA_SKILLS_MAIN_ROOT) is the caller's job.
 */
export function canonicalFeatureDir({ mainRoot, key }) {
  if (!isAbsolute(String(mainRoot ?? ''))) {
    throw new Error(`main root must be an absolute path, got ${JSON.stringify(mainRoot)}`);
  }
  if (!SAFE_KEY.test(String(key ?? '')) || key.includes('..')) {
    throw new Error(`invalid feature key ${JSON.stringify(key)}: use one path segment such as BCIN-6386`);
  }
  return join(mainRoot, 'output', 'qa-test-plan', key);
}
