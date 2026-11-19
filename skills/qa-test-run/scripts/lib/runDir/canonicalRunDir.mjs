import { join } from 'node:path';
import { assertAbsoluteMainRoot, isSafeSegment } from '../../../../../lib/outputSegment.mjs';

const pad = value => String(value).padStart(2, '0');

/**
 * The one folder a qa-test-run run lives in: <main-root>/output/qa-test-run/<key>/runs/<runId>.
 * Pure: resolving the main root (git, QA_SKILLS_MAIN_ROOT) is the caller's job.
 */
export function canonicalRunDir({ mainRoot, key, runId }) {
  assertAbsoluteMainRoot(mainRoot);
  if (!isSafeSegment(key)) {
    throw new Error(`invalid feature key ${JSON.stringify(key)}: use one path segment such as BCIN-6386`);
  }
  if (!isSafeSegment(runId)) {
    throw new Error(`invalid run id ${JSON.stringify(runId)}: use one path segment such as 20261118-1132`);
  }
  return join(mainRoot, 'output', 'qa-test-run', key, 'runs', runId);
}

// A new run id from local wall-clock time: YYYYMMDD-HHMM.
export function mintRunId(date) {
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  return `${day}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}
