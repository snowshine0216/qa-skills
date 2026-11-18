// validateDecision: the first call on a case (immutable once rendered). Pure.
import { CLASS_TOKENS, isKnownRef } from './classes.mjs';
import {
  check,
  checkEnum,
  isIsoUtc,
  isNonEmptyString,
  isObject,
  isSha8,
  join,
  result,
} from './validate.mjs';

export const DECIDED_BY_PATTERN = /^(?:(rule|llm|guardrail):(\S+)|(owner))$/;
export const CARRY_FORWARD_RULE = 'R-CARRY';
export const PRIORS = Object.freeze(['SCRIPT', 'POSSIBLE PROD', null]);
export const HAND_TO = Object.freeze(['qa-test', 'fix', null]);
export const CONFIDENCE = Object.freeze(['high', 'medium', 'low']);
export const SCRIPT_REASONS = Object.freeze(['selector-changed', 'flaky-retries', 'element-visible', 'hand-pass', null]);

// 'rule' | 'llm' | 'guardrail' | 'owner' | null
export const decidedByFamily = (decidedBy) => {
  const match = typeof decidedBy === 'string' ? DECIDED_BY_PATTERN.exec(decidedBy) : null;
  if (!match) return null;
  return match[3] ?? match[1];
};

export const knownRefErrors = (d, p) =>
  d.class === 'KNOWN'
    ? check(isKnownRef(d.knownRef), join(p, 'knownRef'), 'KNOWN requires a Jira key or K-dddd ref')
    : check(d.knownRef == null, join(p, 'knownRef'), 'must be null unless class is KNOWN');

const rulesFiredErrors = (d, p) => {
  const path = join(p, 'rulesFired');
  if (!Array.isArray(d.rulesFired) || !d.rulesFired.every(isNonEmptyString)) {
    return [`${path}: must be an array of rule ids`];
  }
  const owner = decidedByFamily(d.decidedBy) === 'owner';
  return check(!owner || d.rulesFired.includes(CARRY_FORWARD_RULE), path,
    `an owner decision is a carry-forward and must name ${CARRY_FORWARD_RULE}`);
};

const llmBlockErrors = (llm, p) => [
  ...checkEnum(llm.class, CLASS_TOKENS, join(p, 'class')),
  ...checkEnum(llm.confidence, CONFIDENCE, join(p, 'confidence')),
  ...check(typeof llm.rationale === 'string', join(p, 'rationale'), 'must be a string'),
  ...checkEnum(llm.productCorrect, [true, false, null], join(p, 'productCorrect')),
  ...checkEnum(llm.scriptReason, SCRIPT_REASONS, join(p, 'scriptReason')),
];

const llmErrors = (d, p) => {
  const path = join(p, 'llm');
  if (d.llm == null) return check(decidedByFamily(d.decidedBy) !== 'llm', path, 'required when decidedBy is llm:');
  return isObject(d.llm) ? llmBlockErrors(d.llm, path) : [`${path}: must be an object or null`];
};

const guardrailEntryErrors = (g, path) => {
  if (!isObject(g)) return [`${path}: must be an object`];
  return [
    ...check(isNonEmptyString(g.id), join(path, 'id'), 'must be a guardrail id'),
    ...checkEnum(g.from, CLASS_TOKENS, join(path, 'from')),
    ...checkEnum(g.to, CLASS_TOKENS, join(path, 'to')),
    ...check(typeof g.reason === 'string', join(path, 'reason'), 'must be a string'),
  ];
};

const guardrailsErrors = (d, p) => {
  const path = join(p, 'guardrails');
  if (!Array.isArray(d.guardrails)) return [`${path}: must be an array`];
  const entries = d.guardrails.flatMap((g, i) => guardrailEntryErrors(g, `${path}[${i}]`));
  if (decidedByFamily(d.decidedBy) !== 'guardrail') return entries;
  const id = d.decidedBy.slice('guardrail:'.length);
  const named = d.guardrails.some((g) => isObject(g) && g.id === id);
  return [...entries, ...check(named, path, `decidedBy ${d.decidedBy} needs a ${id} entry`)];
};

export const handToErrors = (d, p) => {
  const path = join(p, 'handTo');
  if (!HAND_TO.includes(d.handTo)) return checkEnum(d.handTo, HAND_TO, path);
  // An unknown class is already reported; do not cascade a second error.
  if (!CLASS_TOKENS.includes(d.class)) return [];
  if (d.handTo === 'fix') return check(d.class === 'SCRIPT', path, 'fix requires class SCRIPT');
  if (d.handTo === 'qa-test') return check(d.class === 'POSSIBLE PROD', path, 'qa-test requires class POSSIBLE PROD');
  return [];
};

const optionalSha8 = (value, path) => check(value == null || isSha8(value), path, 'must be a sha8 or null');

const versionsErrors = (d, p) => {
  const path = join(p, 'versions');
  const v = d.versions;
  if (!isObject(v)) return [`${path}: must be an object`];
  const needsJudge = ['llm', 'guardrail'].includes(decidedByFamily(d.decidedBy));
  const required = (key) => check(!needsJudge || v[key] != null, join(path, key), 'required for llm:/guardrail: decisions');
  return [
    ...check(isSha8(v.pack), join(path, 'pack'), 'must be a sha8 of the rule pack'),
    ...required('judge'),
    ...optionalSha8(v.judge, join(path, 'judge')),
    ...optionalSha8(v.synth, join(path, 'synth')),
    ...required('model'),
    ...check(v.model == null || isNonEmptyString(v.model), join(path, 'model'), 'must be a model id or null'),
  ];
};

// Errors for a Decision, paths prefixed with `p` ('' at top level).
export const decisionErrors = (d, p = '') => {
  if (!isObject(d)) return [`${p || 'decision'}: must be an object`];
  return [
    ...checkEnum(d.class, CLASS_TOKENS, join(p, 'class')),
    ...knownRefErrors(d, p),
    ...check(decidedByFamily(d.decidedBy) !== null, join(p, 'decidedBy'),
      'family must be rule:<id>, llm:<cluster>, guardrail:<id> or owner'),
    ...checkEnum(d.prior, PRIORS, join(p, 'prior')),
    ...rulesFiredErrors(d, p),
    ...llmErrors(d, p),
    ...guardrailsErrors(d, p),
    ...handToErrors(d, p),
    ...check(typeof d.couldBeProduct === 'boolean', join(p, 'couldBeProduct'), 'must be a boolean'),
    ...check(d.doubt === null || typeof d.doubt === 'string', join(p, 'doubt'), 'must be a string or null'),
    ...versionsErrors(d, p),
    ...check(isIsoUtc(d.decidedAt), join(p, 'decidedAt'), 'must be ISO-8601 UTC'),
  ];
};

export const validateDecision = (d, p = '') => result(decisionErrors(d, p));
