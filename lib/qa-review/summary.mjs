// validateRunSummary: review-summary.json, the scored public form of a run. Pure.
import { actionsErrors } from './actionStates.mjs';
import { CLASS_TOKENS, JOB_LEVEL_CLASSES } from './classes.mjs';
import { decidedByFamily, handToErrors, knownRefErrors } from './decision.mjs';
import { ADAPTER_ID_PATTERN, isJobLevelTcId, isValidTcId, parseRunId } from './ids.mjs';
import { secretPaths } from './redact.mjs';
import { sectionErrors } from './summarySections.mjs';
import { check, checkEnum, checkHeader, isIsoUtc, isNonEmptyString, isObject, notAnObject, result } from './validate.mjs';

export const JOB_STATES = Object.freeze(['passed', 'failed', 'unstable', 'running', 'not-built', 'disabled', 'aborted']);
export const COUNT_KEYS = Object.freeze(['overall', 'passed', 'failed', 'unstable', 'notAssessed', 'running']);

const listOf = (value) => (Array.isArray(value) ? value : []);
const isCount = (n) => Number.isInteger(n) && n >= 0;

// SPEC D1 / D2, all optional (summaries of earlier runs have none): the pipeline, the round's platform version and id
// (null when no round formed), and the pending jobs and stragglers lists.
const optionalText = (o, key, nullable = false) => {
  if (o[key] === undefined || (nullable && o[key] === null)) return [];
  return check(isNonEmptyString(o[key]), key, `must be a non-empty string${nullable ? ' or null' : ''} when present`);
};
const optionalList = (o, key) => (o[key] === undefined ? [] : check(Array.isArray(o[key]), key, 'must be an array when present'));

const roundErrors = (s) => [
  ...optionalText(s, 'pipeline'),
  ...optionalText(s, 'platformVersion', true),
  ...optionalText(s, 'roundId', true),
  ...optionalList(s, 'pending'),
  ...optionalList(s, 'stragglers'),
];

const identityErrors = (s) => {
  const run = parseRunId(s.runId);
  return [
    ...check(run !== null, 'runId', 'must be <profile>:<reviewDate>[-n]'),
    ...check(run === null || s.profile === run.profile, 'profile', 'must match runId'),
    ...check(run === null || s.reviewDate === run.reviewDate, 'reviewDate', 'must match runId'),
    ...check(typeof s.adapter === 'string' && ADAPTER_ID_PATTERN.test(s.adapter), 'adapter', 'must match ^[a-z0-9-]+$'),
    ...check(isNonEmptyString(s.timeZone), 'timeZone', 'must be a non-empty string'),
    ...check(isIsoUtc(s.generatedAt), 'generatedAt', 'must be ISO-8601 UTC'),
    ...roundErrors(s),
  ];
};

const jobErrors = (job, path) => {
  if (!isObject(job)) return [`${path}: must be a JobSnapshot object`];
  return [
    ...check(isNonEmptyString(job.job), `${path}.job`, 'must be a non-empty string'),
    ...checkEnum(job.state, JOB_STATES, `${path}.state`),
  ];
};

const isJobLevelEntry = (entry) => isJobLevelTcId(entry.tcId, entry.job);
const isExcludedEntry = (entry) => isJobLevelEntry(entry) && entry.class === 'NOT ASSESSED';

const caseEntryErrors = (entry, path, runPrefix) => {
  if (!isObject(entry)) return [`${path}: must be an object`];
  return [
    ...check(runPrefix === null || (typeof entry.caseId === 'string' && entry.caseId.startsWith(runPrefix)),
      `${path}.caseId`, `must start with "${runPrefix}"`),
    ...check(isValidTcId(entry.tcId) || isJobLevelEntry(entry), `${path}.tcId`, 'must be a full TC id (no shorthand) or <job>#job'),
    ...check(Number.isInteger(entry.build) && entry.build > 0, `${path}.build`, 'must be a positive integer'),
    ...(entry.view === undefined ? [] : check(isNonEmptyString(entry.view), `${path}.view`, 'must be a non-empty string when present')),
    ...(entry.pipeline === undefined ? [] : check(isNonEmptyString(entry.pipeline), `${path}.pipeline`, 'must be a non-empty string when present')),
    ...checkEnum(entry.class, CLASS_TOKENS, `${path}.class`),
    ...check(!isJobLevelEntry(entry) || JOB_LEVEL_CLASSES.includes(entry.class), `${path}.class`, 'a job-level case must be NOT ASSESSED or ENV'),
    ...knownRefErrors(entry, path),
    // null = not decided yet (rendered as NOT ASSESSED, pending judgment).
    ...check(entry.decidedBy === null || decidedByFamily(entry.decidedBy) !== null, `${path}.decidedBy`,
      'family must be rule:<id>, llm:<cluster>, guardrail:<id>, owner, or null when undecided'),
    ...handToErrors(entry, path),
    ...actionsErrors(entry.actions, `${path}.actions`),
  ];
};

const countsErrors = (counts, jobCount) => {
  if (!isObject(counts)) return ['counts: must be an object'];
  return [
    ...COUNT_KEYS.flatMap((key) => check(isCount(counts[key]), `counts.${key}`, 'must be a non-negative integer')),
    ...check(counts.overall === jobCount, 'counts.overall', `must equal the number of jobs (${jobCount})`),
  ];
};

// Distinct failed jobs among cases (excluding NOT ASSESSED job-level cases)
// must equal counts.failed + counts.unstable.
const failedJobsInvariant = (counts, cases) => {
  if (!isObject(counts) || !isCount(counts.failed) || !isCount(counts.unstable)) return [];
  const distinct = new Set(cases.filter((c) => isObject(c) && !isExcludedEntry(c)).map((c) => c.job)).size;
  const expected = counts.failed + counts.unstable;
  return check(distinct === expected, 'counts',
    `distinct failed jobs among cases (${distinct}) must equal failed + unstable (${expected})`);
};

const jobsWithoutCases = (jobs, cases) => {
  const covered = new Set(cases.filter(isObject).map((c) => c.job));
  return jobs.flatMap((job, i) =>
    isObject(job) && ['failed', 'unstable'].includes(job.state) && !covered.has(job.job)
      ? [`jobs[${i}]: ${job.state} job ${job.job} has no case`]
      : []);
};

const secretErrors = (s) =>
  secretPaths(s).map((path) => `${path}: secret field in a summary; write toPublic(summary)`);

export const validateRunSummary = (s) => {
  if (!isObject(s)) return notAnObject('summary');
  const jobs = listOf(s.jobs);
  const cases = listOf(s.cases);
  const runPrefix = parseRunId(s.runId) ? `${s.runId}:` : null;
  return result([
    ...checkHeader(s, 'RunSummary'),
    ...identityErrors(s),
    ...check(Array.isArray(s.jobs), 'jobs', 'must be an array'),
    ...check(Array.isArray(s.cases), 'cases', 'must be an array'),
    ...countsErrors(s.counts, jobs.length),
    ...jobs.flatMap((job, i) => jobErrors(job, `jobs[${i}]`)),
    ...cases.flatMap((entry, i) => caseEntryErrors(entry, `cases[${i}]`, runPrefix)),
    ...failedJobsInvariant(s.counts, cases),
    ...jobsWithoutCases(jobs, cases),
    ...sectionErrors(s),
    ...secretErrors(s),
  ]);
};
