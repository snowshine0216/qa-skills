// pbt/okRules.ts (round 2, owner decision a): when the spec may press an error dialog's OK, when an OK counts as
// having left the boundary, and the reading window after an OK that keeps Reload back until INV_PANELS_STAY is read.
import { describe, expect, it } from 'vitest';
import {
  afterOkPhase, errorOkAllowed, LEFT_WITHIN_MS, markPath, pressedOk,
} from '../../../../../docs/plans/2026-11-25-formal-integration/pbt/okRules.ts';

const ENGINE = 'Server Error The analytical engine failed to process this report.';
const EDIT = '/MicroStrategyLibrary/app/config/A/P/R/K53--K46/edit';

describe('errorOkAllowed', () => {
  it('allows the OK of a server or engine error dialog while no earlier OK left the boundary', () => {
    expect(errorOkAllowed(ENGINE, [])).toEqual({ allow: true, reason: 'stays inside' });
    expect(errorOkAllowed(ENGINE, [{ at: 1, path: EDIT, left: false }]).allow).toBe(true);
  });

  it('blocks it when there is no error dialog', () => {
    expect(errorOkAllowed(null, []).allow).toBe(false);
  });

  it('keeps blocking the session-timeout dialog: its OK goes to the login page', () => {
    expect(errorOkAllowed('Session Timed Out Your session has timed out. Please log in again.', []))
      .toEqual({ allow: false, reason: 'session timeout dialog' });
    expect(errorOkAllowed('Error: your session has expired', []).allow).toBe(false);
  });

  it('keeps blocking after an earlier OK in this run left the boundary (R6: the OK went to Library home)', () => {
    expect(errorOkAllowed(ENGINE, [{ at: 1, path: EDIT, left: true }]))
      .toEqual({ allow: false, reason: 'an earlier OK left the boundary' });
  });
});

describe('pressedOk, markPath', () => {
  it('records a press without touching the earlier list', () => {
    const before = [{ at: 1, path: EDIT, left: false }];
    const after = pressedOk(before, 5, EDIT);
    expect(after).toEqual([...before, { at: 5, path: EDIT, left: false }]);
    expect(before).toHaveLength(1);
  });

  it('a state on another path soon after the OK counts as leaving; the same path (a reload) does not', () => {
    const p = pressedOk([], 1000, EDIT);
    expect(markPath(p, '/MicroStrategyLibrary/app', 3000)[0].left).toBe(true);
    expect(markPath(p, EDIT, 3000)[0].left).toBe(false);
    expect(markPath(p, '/MicroStrategyLibrary/app', 1001 + LEFT_WITHIN_MS)[0].left).toBe(false);
    expect(markPath([], EDIT, 5)).toEqual([]);
  });

  it('a title-bar Close pressed after the OK takes the blame for the route change (run r2-F4-10888: OK, then Close to home)', () => {
    const p = pressedOk([], 1000, EDIT);
    expect(markPath(p, '/MicroStrategyLibrary/app', 3000, 2000)[0].left).toBe(false);
    expect(markPath(p, '/MicroStrategyLibrary/app', 3000, 900)[0].left).toBe(true);
  });

  it('only the last press is judged; an earlier "left" stays', () => {
    const p = [{ at: 1, path: EDIT, left: true }, { at: 1000, path: EDIT, left: false }];
    expect(markPath(p, EDIT, 2000)).toEqual(p);
  });
});

describe('afterOkPhase', () => {
  it('none before any OK, reading inside the window, done after it', () => {
    const p = pressedOk([], 1000, EDIT);
    expect(afterOkPhase([], 5000, 18000)).toBe('none');
    expect(afterOkPhase(p, 1000 + 17999, 18000)).toBe('reading');
    expect(afterOkPhase(p, 1000 + 18000, 18000)).toBe('done');
  });
});
