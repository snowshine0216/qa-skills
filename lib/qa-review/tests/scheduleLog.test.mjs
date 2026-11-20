// schedule-log.jsonl lines (SPEC-scheduler, clarified in T21): the minimal shape the scheduler writes
// and areview.on-schedule reads. Pure: real values, no mocks.
import { describe, expect, it } from 'vitest';
import { STATES } from '../../../skills/automation-review/scripts/lib/runstate/state.mjs';
import * as scheduleLog from '../scheduleLog.mjs';
import { SCHEDULE_LINE_STATES, SLOT_MET_STATES, SLOT_WINDOW_HOURS, validateScheduleLine } from '../scheduleLog.mjs';

const line = (over = {}) => ({
  slot: '2026-11-20T05:30:00Z', profile: 'afternoon', runId: 'afternoon:2026-11-20', session: 'A',
  startedAt: '2026-11-20T05:30:04Z', endedAt: '2026-11-20T06:10:00Z', state: 'handed-off', exitCode: 0,
  ...over,
});

describe('validateScheduleLine', () => {
  it('a session line and a gate-skip line are valid', () => {
    expect(validateScheduleLine(line())).toEqual({ ok: true, errors: [] });
    expect(validateScheduleLine(line({ runId: null, session: null, state: 'skipped', reason: 'not-due', exitCode: 0 }))).toEqual({ ok: true, errors: [] });
    expect(validateScheduleLine(line({ session: 'B', state: 're-rendered', exitCode: null }))).toEqual({ ok: true, errors: [] });
  });

  it('sessions C (file) and D (fix) are valid sessions (SPEC-actions "Scheduler changes")', () => {
    expect(validateScheduleLine(line({ session: 'C', state: 're-rendered' }))).toEqual({ ok: true, errors: [] });
    expect(validateScheduleLine(line({ session: 'D', state: 're-rendered' }))).toEqual({ ok: true, errors: [] });
  });

  it.each([
    [{ slot: '2026-11-20 05:30' }, 'slot'],
    [{ profile: '' }, 'profile'],
    [{ runId: 'afternoon' }, 'runId'],
    [{ session: 'E' }, 'session'],
    [{ startedAt: 'yesterday' }, 'startedAt'],
    [{ endedAt: null }, 'endedAt'],
    [{ state: 'rendering' }, 'state'],
    [{ exitCode: 1.5 }, 'exitCode'],
    [{ state: 'skipped', reason: '' }, 'reason'],
  ])('%j → an error on %s', (over, path) => {
    const out = validateScheduleLine(line(over));
    expect(out.ok).toBe(false);
    expect(out.errors[0]).toMatch(new RegExp(`^${path}:`));
  });

  it('a run line names the run of its own profile', () => {
    expect(validateScheduleLine(line({ runId: 'reporteditor:2026-11-20' })).errors).toEqual(['runId: must be a run of profile afternoon']);
  });

  it('not an object', () => {
    expect(validateScheduleLine(null)).toEqual({ ok: false, errors: ['scheduleLine: must be an object'] });
  });
});

describe('slot constants (SPEC-scheduler "Owner change 2026-11-19": weekday slots, lib/schedule/slots.mjs)', () => {
  it('met within 24 h by a run at rendered or later; there is no fixed slot interval any more', () => {
    expect(SLOT_WINDOW_HOURS).toBe(24);
    expect(scheduleLog).not.toHaveProperty('SLOT_EVERY_HOURS');
    expect(SLOT_MET_STATES).toEqual(['rendered', 'handed-off', 'awaiting-hand', 'hand-done', 're-rendered']);
    expect(SCHEDULE_LINE_STATES).toContain('skipped');
    expect(SCHEDULE_LINE_STATES).toContain('created');
  });
});

describe('the run states mirror automation-review\'s state machine (the writer)', () => {
  it('every run state, in order, plus skipped', () => {
    expect(SCHEDULE_LINE_STATES).toEqual([...STATES, 'skipped']);
    expect(SLOT_MET_STATES).toEqual(STATES.slice(STATES.indexOf('rendered')));
  });
});
