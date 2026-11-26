// pbt/replay-seam.mjs: the replay's INV_ASK and CLICK_DROPPED observations from the recorder, the per-step samples
// and the page's request log (the pure part; armSeam and recordRequests need a live page).
import { describe, expect, it } from 'vitest';
import { askObservation, dropObservation } from '../../../../../docs/plans/2026-11-25-formal-integration/pbt/replay-seam.mjs';

const PUT = '/MicroStrategyLibrary/api/model/reports/<id>';
const MANIP = '/MicroStrategyLibrary/api/documents/<id>/instances/<id>/manipulations';
const EDIT = 'https://h/MicroStrategyLibrary/app/config/A/P/R/K53--K46/edit';
const HOME = 'https://h/MicroStrategyLibrary/app';
const r = (at, method, path, status = 200) => ({ at, method, path, status });
const sample = (t, url, o = {}) => ({ t, url, saveQuestion: false, chips: [], ...o });

describe('askObservation', () => {
  const requests = [r(1000, 'PUT', PUT), r(8000, 'PUT', PUT), r(8100, 'POST', MANIP), r(8200, 'PUT', PUT), r(9000, 'PUT', PUT, 500)];

  it('counts the changes after the editor opened and before the Close (no settle: the session opens before step 1), and reads what followed the Close', () => {
    const rec = { close: [10000], xAt: [] };
    expect(askObservation(rec, [sample(9000, EDIT), sample(13000, HOME)], requests, 0))
      .toEqual({ closePressed: true, changes: 3, saveQuestionSeen: false, leftEditor: true });
    expect(askObservation(rec, [sample(13000, HOME)], requests, 1500).changes).toBe(2);
    expect(askObservation(rec, [sample(13000, EDIT, { saveQuestion: true })], requests, 0))
      .toMatchObject({ saveQuestionSeen: true, leftEditor: false });
  });

  it('no Close: nothing to read', () => {
    expect(askObservation({ close: [], xAt: [] }, [sample(1, HOME)], requests, 0)).toEqual({ closePressed: false, changes: 0, saveQuestionSeen: false, leftEditor: false });
  });
});

describe('dropObservation', () => {
  it('report mode: only a template update after the press counts as its request; the chip read 10 s later', () => {
    const rec = { close: [], xAt: [{ name: 'Region', at: 1000 }, { name: 'Category', at: 2000 }] };
    const requests = [r(1100, 'PUT', PUT, null), r(7000, 'POST', MANIP)];
    const samples = [sample(5000, EDIT, { chips: ['Category'] }), sample(12500, EDIT, { chips: ['Category'] })];
    expect(dropObservation(rec, samples, requests)).toEqual([
      { name: 'Region', sent: true, stillThere: false },
      { name: 'Category', sent: false, stillThere: true },
    ]);
  });

  it('grid mode (no template update at all): any edit request counts', () => {
    const rec = { close: [], xAt: [{ name: 'Region', at: 1000 }] };
    expect(dropObservation(rec, [sample(12000, EDIT, { chips: ['Region'] })], [r(1500, 'POST', MANIP)])[0].sent).toBe(true);
  });
});
