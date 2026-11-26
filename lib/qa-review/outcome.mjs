// validateOutcome (Outcome, one line of outcomes.jsonl), the event kinds, the clearance
// attribution enum and its pure computation. Pure; never throws.
// `fix-green` is a reserved kind: nothing writes it yet (the scorecard derives it from its own
// sources); it validates by shape only. `jira-linked` (run.sh file, F4) and `fix-opened`
// (run.sh fix-record, F5) are the action facts (SPEC-actions F3), validated in actionOutcome.mjs.
// A stored clearance attribution must agree with its inputs (attributionOf), else it is invalid.
// Clarified in T16: a clearance names the call it is about (`value.call`: the caseId, equal to
// `settles`, or a scorecard ledger row id for a Grok call, where `settles` is null) and may carry
// `callClass`. Unknown inputs stay null, and then the attribution is null (never guessed).
import { fixOpenedErrors, jiraLinkedErrors } from './actionOutcome.mjs';
import { CLASS_TOKENS, isKnownRef } from './classes.mjs';
import { isCalendarDate, parseCaseKey, parseRunId } from './ids.mjs';
import { runIdOfCaseId } from './handoff.mjs';
import { secretPaths } from './redact.mjs';
import { check, checkEnum, checkHeader, isIsoUtc, isNonEmptyString, isObject, notAnObject, result } from './validate.mjs';

export const OUTCOME_EVENTS = Object.freeze(['hand-verdict', 'jira-linked', 'clearance', 'known-promoted', 'fix-opened', 'fix-green']);
export const CLEARANCE_ATTRIBUTIONS = Object.freeze(['test-changed-only', 'product-changed-only', 'both', 'neither']);

// The Test Bot verdict vocabulary (docs/2026-11-14-claim-ledger/grok-bot-changes.md).
export const CONCLUSIVE_HAND_VERDICTS = Object.freeze(['PASS', 'FAIL PRODUCT', 'FAIL SCRIPT']);
const QUALIFIED_VERDICT = /^(?:BLOCKED|INCONCLUSIVE|SKIPPED_KNOWN) \(.+\)$/;

export const isHandVerdict = (v) => typeof v === 'string' && (CONCLUSIVE_HAND_VERDICTS.includes(v) || QUALIFIED_VERDICT.test(v));

const SHA = /^[0-9a-f]{7,40}$/i;
const isVersion = (v) => v === null || isNonEmptyString(v);

/** test-changed-only | product-changed-only | both | neither, or null when an input is unknown. */
export const attributionOf = (specChanged, productVersion) => {
  if (!Array.isArray(specChanged) || !isObject(productVersion)) return null;
  const { from, to } = productVersion;
  if (!isNonEmptyString(from) || !isNonEmptyString(to)) return null;
  const spec = specChanged.length > 0;
  const product = from !== to;
  if (spec && !product) return 'test-changed-only';
  if (!spec && product) return 'product-changed-only';
  return spec ? 'both' : 'neither';
};

/** Owner rule 2026-11-18: only test-changed-only settles, a POSSIBLE PROD call as false, a SCRIPT call as correct. */
export const clearanceSettles = (attribution, callClass) => {
  if (attribution !== 'test-changed-only') return null;
  if (callClass === 'POSSIBLE PROD') return 'false-prod-call';
  return callClass === 'SCRIPT' ? 'correct-call' : null;
};

const optional = (v, ok, path, message) => (v === undefined ? [] : check(ok(v), path, message));

const handErrors = (v) => [
  ...check(isHandVerdict(v.verdict), 'value.verdict', 'must be a Test Bot verdict (PASS, FAIL PRODUCT, FAIL SCRIPT, BLOCKED (…), INCONCLUSIVE (…), SKIPPED_KNOWN (…))'),
  ...optional(v.when, isCalendarDate, 'value.when', 'must be YYYY-MM-DD'),
  ...optional(v.jira, (j) => j === null || isKnownRef(j), 'value.jira', 'must be a Jira key or null'),
  ...optional(v.note, isNonEmptyString, 'value.note', 'must be non-empty words when present'),
  ...optional(v.minutes, (m) => typeof m === 'number' && Number.isFinite(m) && m >= 0, 'value.minutes', 'must be a non-negative number of minutes when present'),
];

const commitErrors = (v, key) => check(v[key] === null || (typeof v[key] === 'string' && SHA.test(v[key])), `value.${key}`, 'must be a commit sha or null');

const specChangedErrors = (list) =>
  check(list === null || (Array.isArray(list) && list.every(isNonEmptyString)), 'value.specChanged', 'must be a list of repo paths or null');

const productErrors = (p) =>
  check(isObject(p) && isVersion(p.from ?? null) && isVersion(p.to ?? null) && 'from' in p && 'to' in p, 'value.productVersion', 'must be { from, to } (a version or null each)');

const attributionErrors = (v) => {
  if (v.attribution !== null && !CLEARANCE_ATTRIBUTIONS.includes(v.attribution)) return checkEnum(v.attribution, CLEARANCE_ATTRIBUTIONS, 'value.attribution');
  const expected = attributionOf(v.specChanged, v.productVersion);
  return check(v.attribution === expected, 'value.attribution', `disagrees with specChanged and productVersion (they give ${expected ?? 'null: an input is unknown'})`);
};

const callErrors = (o, v) => [
  ...check(isNonEmptyString(v.call), 'value.call', 'must name the call (its caseId, or a scorecard ledger row id)'),
  ...(o.settles !== null && o.settles !== undefined && isNonEmptyString(v.call) ? check(v.call === o.settles, 'value.call', 'must equal settles') : []),
  ...optional(v.callClass, (c) => CLASS_TOKENS.includes(c), 'value.callClass', 'must be a class token'),
];

// T22b (SPEC-outcomes "Baseline updated"): the Spectre baseline records of an IMAGE call's failing
// shots, read when its pass is seen. Spectre test ids only increase, so baselineTestId >= failTestId
// means the baseline was set at or after the failure.
export const MAX_BASELINE_SHOTS = 3;
const isTestId = (v) => Number.isInteger(v) && v > 0;

/** true: every shot's baseline set at or after the failure; false: any older; null: unknown or no shots. */
export const baselineUpdatedOf = (shots) => {
  if (!Array.isArray(shots) || shots.length === 0) return null;
  if (shots.some((s) => isTestId(s.baselineTestId) && s.baselineTestId < s.failTestId)) return false;
  return shots.every((s) => isTestId(s.baselineTestId)) ? true : null;
};

const shotErrors = (s, i) => {
  const at = `value.baseline.shots[${i}]`;
  if (!isObject(s)) return [`${at}: must be { key, failTestId, baselineTestId, baselineUpdatedAt }`];
  return [
    ...check(s.key === null || isNonEmptyString(s.key), `${at}.key`, 'must be the Spectre baseline key or null'),
    ...check(isTestId(s.failTestId), `${at}.failTestId`, 'must be the failing Spectre test id'),
    ...check(s.baselineTestId === null || isTestId(s.baselineTestId), `${at}.baselineTestId`, 'must be a Spectre test id or null'),
    ...check(s.baselineUpdatedAt === null || isIsoUtc(s.baselineUpdatedAt), `${at}.baselineUpdatedAt`, 'must be ISO-8601 UTC or null'),
  ];
};

const baselineShape = (b) => {
  if (!isObject(b) || !Array.isArray(b.shots)) return ['value.baseline: must be { updated, shots: [...] }'];
  if (b.shots.length > MAX_BASELINE_SHOTS) return [`value.baseline.shots: at most ${MAX_BASELINE_SHOTS}`];
  return b.shots.flatMap(shotErrors);
};

const baselineErrors = (v) => {
  if (v.baseline === undefined) return [];
  const shape = baselineShape(v.baseline);
  if (shape.length > 0) return shape;
  if (v.callClass !== 'IMAGE') return ["value.baseline: only an IMAGE call's clearance carries it"];
  const expected = baselineUpdatedOf(v.baseline.shots);
  return check(v.baseline.updated === expected, 'value.baseline.updated', `disagrees with its shots (they give ${expected})`);
};

const clearanceErrors = (o, v) => [
  ...callErrors(o, v),
  ...check(isNonEmptyString(v.failRun), 'value.failRun', 'must name the run of the failing call'),
  ...check(parseRunId(v.passRun) !== null, 'value.passRun', 'must be the runId that saw the pass'),
  ...commitErrors(v, 'failCommit'),
  ...commitErrors(v, 'passCommit'),
  ...specChangedErrors(v.specChanged),
  ...productErrors(v.productVersion),
  ...attributionErrors(v),
  ...baselineErrors(v),
];

const VALUE_RULES = Object.freeze({
  'hand-verdict': (o, v) => handErrors(v),
  clearance: clearanceErrors,
  'known-promoted': (o, v) => check(isKnownRef(v.ref), 'value.ref', 'must be the registry id (K-0007) or Jira key'),
  'jira-linked': (o, v) => jiraLinkedErrors(v),
  'fix-opened': (o, v) => fixOpenedErrors(v),
  'fix-green': () => [],
});

const valueErrors = (o) => {
  if (!isObject(o.value)) return ['value: must be an object'];
  const rule = VALUE_RULES[o.event];
  return rule ? rule(o, o.value) : [];
};

const settlesErrors = (o) => {
  if (o.settles === null) return [];
  if (runIdOfCaseId(o.settles) === null) return ['settles: must be a caseId or null (null = the latest open call)'];
  return check(typeof o.caseKey !== 'string' || o.settles.endsWith(`:${o.caseKey}`), 'settles', `must be a call on ${o.caseKey}`);
};

const sourceErrors = (s) => (isObject(s)
  ? [...check(isNonEmptyString(s.kind), 'source.kind', 'must be a non-empty string'), ...check(isNonEmptyString(s.ref), 'source.ref', 'must be a non-empty string')]
  : ['source: must be { kind, ref }']);

const outcomeErrors = (o) => [
  ...checkHeader(o, 'Outcome'),
  ...check(parseCaseKey(o.caseKey) !== null, 'caseKey', 'must be <adapter>:<job>:<tcId>'),
  ...checkEnum(o.event, OUTCOME_EVENTS, 'event'),
  ...settlesErrors(o),
  ...valueErrors(o),
  ...check(isIsoUtc(o.observedAt), 'observedAt', 'must be ISO-8601 UTC'),
  ...sourceErrors(o.source),
  ...secretPaths(o).map((path) => `(public): ${path} is secret; an outcome must hold no secret`),
];

export const validateOutcome = (o) => (isObject(o) ? result(outcomeErrors(o)) : notAnObject('outcome'));
