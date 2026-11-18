import { isAbsolute } from 'node:path';

// One safe path segment under output/: a feature key (BCIN-6386, BCIN-1140-android,
// blind-BCIN-9416-20261020) or a run id (20261118-1132). Never a separator, a leading
// dot, or "..". Pure; shared by qa-test-plan's feature folder and qa-test-run's run folder.
const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function isSafeSegment(value) {
  return typeof value === 'string' && SAFE_SEGMENT.test(value) && !value.includes('..');
}

// The primary checkout root a canonical output folder is joined to; resolving it
// (git, QA_SKILLS_MAIN_ROOT) is the caller's job.
export function assertAbsoluteMainRoot(mainRoot) {
  if (!isAbsolute(String(mainRoot ?? ''))) {
    throw new Error(`main root must be an absolute path, got ${JSON.stringify(mainRoot)}`);
  }
  return mainRoot;
}
