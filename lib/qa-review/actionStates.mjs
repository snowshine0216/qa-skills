// The per-finding action indicators of a RunSummary case (SPEC-actions F3): `actions = { ticket, fix }`,
// each { state, ref?, reason? }. A derived view (the Decision stays immutable); additive, so a summary
// written before F3 has none. Pure.
import { check, checkEnum, isNonEmptyString, isObject } from './validate.mjs';

export const TICKET_STATES = Object.freeze(['not-needed', 'pending-hand', 'awaiting-approval', 'approved', 'filed', 'linked', 'failed']);
// `fixed` is reserved for the scorecard (fix-green), never derived by the review.
export const FIX_STATES = Object.freeze(['not-needed', 'held', 'awaiting-approval', 'approved', 'proposal-only', 'draft-pr', 'failed', 'fixed']);

const ACTION_KEYS = Object.freeze(['state', 'ref', 'reason']);
const optionalText = (v, path) => (v === undefined ? [] : check(isNonEmptyString(v), path, 'must be a non-empty string when present'));

const actionErrors = (action, states, path) => {
  if (!isObject(action)) return [`${path}: must be { state, ref?, reason? }`];
  return [
    ...checkEnum(action.state, states, `${path}.state`),
    ...optionalText(action.ref, `${path}.ref`),
    ...optionalText(action.reason, `${path}.reason`),
    ...Object.keys(action).filter((k) => !ACTION_KEYS.includes(k)).map((k) => `${path}: unknown key ${k}`),
  ];
};

/** Errors of a case entry's `actions` (none when absent). */
export const actionsErrors = (actions, path) => {
  if (actions === undefined) return [];
  if (!isObject(actions)) return [`${path}: must be { ticket, fix }`];
  return [...actionErrors(actions.ticket, TICKET_STATES, `${path}.ticket`), ...actionErrors(actions.fix, FIX_STATES, `${path}.fix`)];
};
