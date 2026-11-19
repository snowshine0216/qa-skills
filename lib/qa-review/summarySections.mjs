// RunSummary section shapes: sources, environment, patternNotes, quality,
// phases, handoff, rendered. Pure.
import { check, checkEnum, isIsoUtc, isNonEmptyString, isObject } from './validate.mjs';

export const PHASE_NAMES = Object.freeze(['gather', 'extract', 'rules', 'judge', 'guardrails', 'synth', 'render', 'handoff', 'hand']);
export const HANDOFF_LISTS = Object.freeze(['qaTest', 'fix', 'diagnose', 'jira']);

const SHA256_PATTERN = /^[0-9a-f]{64}$/;

const phaseErrors = (phase, path) => {
  if (!isObject(phase)) return [`${path}: must be an object`];
  return [
    ...checkEnum(phase.name, PHASE_NAMES, `${path}.name`),
    ...check(isIsoUtc(phase.startedAt), `${path}.startedAt`, 'must be ISO-8601 UTC'),
    ...check(isIsoUtc(phase.endedAt), `${path}.endedAt`, 'must be ISO-8601 UTC'),
  ];
};

const phasesErrors = (phases) =>
  Array.isArray(phases) ? phases.flatMap((p, i) => phaseErrors(p, `phases[${i}]`)) : ['phases: must be an array'];

const isStringArray = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');

const handoffErrors = (handoff) => {
  if (!isObject(handoff)) return ['handoff: must be an object'];
  return HANDOFF_LISTS.flatMap((key) => check(isStringArray(handoff[key]), `handoff.${key}`, 'must be an array of caseIds'));
};

const renderedErrors = (rendered) => {
  if (!isObject(rendered)) return ['rendered: must be an object'];
  return [
    ...check(isNonEmptyString(rendered.html), 'rendered.html', 'must be a non-empty string'),
    ...check(typeof rendered.sha256 === 'string' && SHA256_PATTERN.test(rendered.sha256),
      'rendered.sha256', 'must be a sha256 hex digest'),
  ];
};

export const sectionErrors = (s) => [
  ...check(Array.isArray(s.sources), 'sources', 'must be an array'),
  ...check(isObject(s.environment), 'environment', 'must be an object'),
  ...check(Array.isArray(s.patternNotes), 'patternNotes', 'must be an array'),
  ...check(isObject(s.quality), 'quality', 'must be an object'),
  ...phasesErrors(s.phases),
  ...handoffErrors(s.handoff),
  ...renderedErrors(s.rendered),
];
