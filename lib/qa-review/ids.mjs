// Identity of qa-review/v1: tcId, caseKey, runId, caseId, file slug. Pure.
import { createHash } from 'node:crypto';

// Full ids only. Shorthand (`_04/_05`, `TC99187_*`, ranges) is invalid:
// adapters expand it before building a Case.
export const TC_ID_PATTERN = /^(TC\d+(_\d+)?|[A-Z][A-Z0-9]+-\d+(_\d+)?)$/;
export const ADAPTER_ID_PATTERN = /^[a-z0-9-]+$/;
export const PROFILE_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

const RUN_ID_PATTERN = /^([a-z0-9][a-z0-9-]*):(\d{4}-\d{2}-\d{2})(?:-([2-9]|[1-9]\d+))?$/;
const SLUG_MAX = 120;

export const sha8 = (text) => createHash('sha256').update(String(text)).digest('hex').slice(0, 8);

export const isValidTcId = (value) => typeof value === 'string' && TC_ID_PATTERN.test(value);

// A failed job whose console yields no TC gets one case with this tcId.
export const jobLevelTcId = (job) => `${job}#job`;
export const isJobLevelTcId = (tcId, job) => typeof job === 'string' && tcId === jobLevelTcId(job);

export const caseKey = (adapter, job, tcId) => `${adapter}:${job}:${tcId}`;

export const parseCaseKey = (key) => {
  if (typeof key !== 'string') return null;
  const first = key.indexOf(':');
  const last = key.lastIndexOf(':');
  if (first < 1 || last <= first + 1 || last === key.length - 1) return null;
  const adapter = key.slice(0, first);
  if (!ADAPTER_ID_PATTERN.test(adapter)) return null;
  return Object.freeze({ adapter, job: key.slice(first + 1, last), tcId: key.slice(last + 1) });
};

export const isCalendarDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export const runId = (profile, reviewDate, n = 1) =>
  n > 1 ? `${profile}:${reviewDate}-${n}` : `${profile}:${reviewDate}`;

export const parseRunId = (value) => {
  const match = typeof value === 'string' ? RUN_ID_PATTERN.exec(value) : null;
  if (!match || !isCalendarDate(match[2])) return null;
  return Object.freeze({ profile: match[1], reviewDate: match[2], n: match[3] ? Number(match[3]) : 1 });
};

export const isValidRunId = (value) => parseRunId(value) !== null;

export const caseId = (run, key) => `${run}:${key}`;

// File-name form of a caseId: unsafe characters become `_`; past 120
// characters the slug is cut and suffixed with `_<sha8 of the caseId>`.
export const slug = (id) => {
  const safe = String(id).replace(/[^A-Za-z0-9_.-]/g, '_');
  if (safe.length <= SLUG_MAX) return safe;
  const suffix = `_${sha8(id)}`;
  return `${safe.slice(0, SLUG_MAX - suffix.length)}${suffix}`;
};
