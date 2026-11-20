// One line of schedule-log.jsonl (SPEC-scheduler, clarified in T21 2026-11-19): the minimal shape the
// scheduler (scheduled.sh, T24) appends and harness-scorecard's areview.on-schedule reads. Pure.
//   { slot, profile, runId, session, startedAt, endedAt, state, exitCode, reason? }
//   slot       ISO UTC instant of the slot the invocation serves: the latest weekday slot at or before
//              startedAt (SPEC-scheduler "Owner change 2026-11-19": the enabled weekdays at the
//              settings time in the profile's time zone; lib/schedule/slots.mjs)
//   runId      the run the session worked on, or null (a gate skip, or a failure before a run existed)
//   session    'A' | 'B' (review, hand check) | 'C' | 'D' (file, fix: SPEC-actions), or null for a gate skip
//   state      the run state the session left the run at, or 'skipped' (gate / lock / no binary)
//   exitCode   the session's exit code, or null (timed out / killed)
//   reason     optional words for a skip ('not-due', 'lock-held', …); non-empty when present
// A slot is met when a line of its profile and slot reaches a SLOT_MET_STATES state with endedAt
// within SLOT_WINDOW_HOURS of the slot. The run states mirror automation-review's state machine
// (skills/automation-review/scripts/lib/runstate/state.mjs; a scorecard test pins the two together).
import { parseRunId } from './ids.mjs';
import { check, checkEnum, isIsoUtc, isNonEmptyString, isObject, notAnObject, result } from './validate.mjs';

export const SLOT_WINDOW_HOURS = 24;

const RUN_STATES = Object.freeze([
  'created', 'gathered', 'extracted', 'decided-by-rules', 'awaiting-judgment', 'awaiting-repair', 'judged',
  'awaiting-synthesis', 'synthesized', 'rendered', 'handed-off', 'awaiting-hand', 'hand-done', 're-rendered',
]);
export const SLOT_MET_STATES = Object.freeze(RUN_STATES.slice(RUN_STATES.indexOf('rendered')));
export const SCHEDULE_LINE_STATES = Object.freeze([...RUN_STATES, 'skipped']);
const SESSIONS = Object.freeze(['A', 'B', 'C', 'D', null]);

const runIdErrors = (v) => {
  if (v.runId === null) return [];
  const run = parseRunId(v.runId);
  if (!run) return ['runId: must be a runId or null'];
  return check(run.profile === v.profile, 'runId', `must be a run of profile ${v.profile}`);
};

/** @returns {{ ok: boolean, errors: string[] }} */
export const validateScheduleLine = (v) => {
  if (!isObject(v)) return notAnObject('scheduleLine');
  return result([
    ...check(isIsoUtc(v.slot), 'slot', 'must be an ISO-8601 UTC instant'),
    ...check(isNonEmptyString(v.profile), 'profile', 'must be the profile name'),
    ...runIdErrors(v),
    ...checkEnum(v.session, SESSIONS, 'session'),
    ...check(isIsoUtc(v.startedAt), 'startedAt', 'must be an ISO-8601 UTC instant'),
    ...check(isIsoUtc(v.endedAt), 'endedAt', 'must be an ISO-8601 UTC instant'),
    ...checkEnum(v.state, SCHEDULE_LINE_STATES, 'state'),
    ...check(v.exitCode === null || Number.isInteger(v.exitCode), 'exitCode', 'must be an integer or null'),
    ...(v.reason === undefined ? [] : check(isNonEmptyString(v.reason), 'reason', 'must be non-empty words when present')),
  ]);
};
