// Defect verify drilldown (SPEC-verify-metrics verify-view): a stage's facts as one short phrase, for example
// "VERIFY, 2 checks, build build-7". Pure. A null fact is left out; a 0/1 bit reads as words; an unknown key reads
// "key value". Facts keep the order the API gives them (defectVerifyStages.mjs STAGE_FACTS).
import { plural } from '../format.js';

const bit = (yes, no = '') => (v) => (v ? yes : no);

const PHRASES = Object.freeze({
  env_slot: (v) => `slot ${v}`,
  env_status: (v) => `env ${v}`,
  linked_prs: (n) => plural(n, 'linked PR'),
  inclusion_next_action: (v) => String(v),
  inclusion_checks: (n) => plural(n, 'check'),
  inclusion_build: (v) => `build ${v}`,
  install_app: bit('app install'),
  cases_planned: (n) => `${n} planned`,
  case_plan_revisions: (n) => plural(n, 'revision'),
  cases_approved: (n) => `${n} approved`,
  cases_passed: (n) => `${n} passed`,
  cases_failed: (n) => `${n} failed`,
  cases_blocked: (n) => `${n} blocked`,
  screenshots: (n) => plural(n, 'screenshot'),
  verdict_proposed: (v) => `proposed ${v}`,
  verdict_corrected: bit('owner corrected', 'not corrected'),
  comment_posted: bit('comment posted', 'no comment'),
  comment_id: (v) => `id ${v}`,
  label_applied: bit('label applied', 'no label'),
  transition: (v) => `transition ${v}`,
});

const phrase = ([key, value]) => (PHRASES[key] ? PHRASES[key](value) : `${key} ${value}`);

/** { fact: value } → "a, b, c" ('' when nothing is known). */
export const factText = (facts = {}) => Object.entries(facts)
  .filter(([, v]) => v !== null && v !== undefined)
  .map(phrase)
  .filter(Boolean)
  .join(', ');
