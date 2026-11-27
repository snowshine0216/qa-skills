// spec/askRules.ts (INV_ASK: an unsaved change makes Close ask the save question; BCIN-10868, BCIN-10888) and
// spec/dropRules.ts (CLICK_DROPPED: a chip "x" that sends no request and leaves no change; BCIN-10935). Each test
// group includes the able-to-fail case: the reading the defect produces breaks the property.
import { describe, expect, it } from 'vitest';
import { askState, freshAsk, OPEN_SETTLE_MS, onClose, onSaved, onUncertain } from '../../profiles/report-editor/spec/askRules.ts';
import { DROP_MS, dropStep } from '../../profiles/report-editor/spec/dropRules.ts';

const PUT = '/MicroStrategyLibrary/api/model/reports/<id>';
const MANIP = '/MicroStrategyLibrary/api/documents/<id>/instances/<id>/manipulations';
const req = (id, at, method, path, status = 200) => ({ id, at, method, path, seam: null, status });
const view = (o) => ({ now: 0, onEdit: true, saveDialog: false, newPage: false, requests: [], ...o });

// An editor session that started at t=0 and made two accepted removals (report-mode x: PUT + manipulations).
const changed = () => {
  const [a] = askState(freshAsk(), view({ now: 0 }));
  const [b] = askState(a, view({ now: 12000, requests: [req(1, 10000, 'PUT', PUT), req(2, 10500, 'POST', MANIP), req(3, 11000, 'PUT', PUT)] }));
  return b;
};

describe('askState: INV_ASK', () => {
  it('counts 2xx template updates as changes, once each, but not the opening ones', () => {
    const [a] = askState(freshAsk(), view({ now: 1000 }));
    const opening = req(1, 1000 + OPEN_SETTLE_MS - 1, 'PUT', PUT);
    const [b] = askState(a, view({ now: 9000, requests: [opening, req(2, 8000, 'PUT', PUT), req(3, 8100, 'PUT', PUT, 500), req(4, 8200, 'PUT', PUT, null)] }));
    expect(b.changeIds).toEqual([2]);
    const [c] = askState(b, view({ now: 9500, requests: [opening, req(2, 8000, 'PUT', PUT), req(4, 8200, 'PUT', PUT, 200)] }));
    expect(c.changeIds).toEqual([2, 4]);
  });

  it('a manipulation alone is not a change (run r2-F4-10888: a page-by pick and Resume go through manipulations)', () => {
    const [a] = askState(freshAsk(), view({ now: 0 }));
    expect(askState(a, view({ now: 9000, requests: [req(1, 8000, 'POST', MANIP)] }))[0].changeIds).toEqual([]);
  });

  it('a new page on the editor (a Reload: a fresh instance) starts a fresh session; the old changes are gone', () => {
    const [after] = askState(changed(), view({ now: 30000, newPage: true, requests: [req(1, 29000, 'GET', PUT)] }));
    expect(after).toEqual({ ...freshAsk(), session: 30000 });
  });

  it('able to fail: a change, then Close, then the editor left with no save question (the BCIN-10868/10888 symptom)', () => {
    const closed = onClose(changed(), 20000);
    expect(closed.close).toEqual({ at: 20000, dirty: true, asked: false, clean: false });
    const [after, v] = askState(closed, view({ now: 22000, onEdit: false }));
    expect(v).toBe('Close left the editor with no save question after 2 unsaved changes');
    expect(after).toEqual(freshAsk());
  });

  it('holds when the save question came up before the editor was left (Don\'t Save)', () => {
    const [asked] = askState(onClose(changed(), 20000), view({ now: 21000, saveDialog: true }));
    expect(asked.close.asked).toBe(true);
    expect(askState(asked, view({ now: 25000, onEdit: false }))[1]).toBeNull();
  });

  it('holds with no change (a never-touched editor closes silently, P6) and after Undo/Redo (unknown)', () => {
    const [clean] = askState(freshAsk(), view({ now: 0 }));
    expect(askState(onClose(clean, 9000), view({ now: 9500, onEdit: false }))[1]).toBeNull();
    const undone = onClose(onUncertain(changed(), 'Undo'), 20000);
    expect(undone.close.dirty).toBe(false);
    expect(askState(undone, view({ now: 21000, onEdit: false }))[1]).toBeNull();
  });

  it('forgets a Close that was cancelled, or that did nothing for 15 s', () => {
    const [asked] = askState(onClose(changed(), 20000), view({ now: 21000, saveDialog: true }));
    expect(askState(asked, view({ now: 22000 }))[0].close).toBeNull();
    expect(askState(onClose(changed(), 20000), view({ now: 36000 }))[0].close).toBeNull();
    expect(askState(onClose(changed(), 20000), view({ now: 30000 }))[0].close).not.toBeNull();
  });

  it('never edits its input', () => {
    const before = changed();
    const copy = JSON.parse(JSON.stringify(before));
    onClose(before, 1);
    askState(before, view({ now: 99999, onEdit: false }));
    expect(before).toEqual(copy);
  });
});

describe('dropStep: CLICK_DROPPED', () => {
  const click = (o) => ({ name: 'Category', at: 1000, trusted: true, quiet: true, ...o });
  const due = 1000 + DROP_MS;

  it('keeps a click pending until DROP_MS have passed', () => {
    expect(dropStep([click()], { now: due - 1, requests: [], chips: ['Category'] })).toMatchObject({ pending: [click()], dropped: [] });
  });

  it('able to fail: no template update after the click and the chip still there (the BCIN-10935 symptom)', () => {
    const held = req(1, 500, 'PUT', PUT, null);
    const r = dropStep([click()], { now: due, requests: [held, req(2, 4000, 'POST', MANIP)], chips: ['Region', 'Category'] });
    expect(r.dropped).toEqual([`x on Category: no request, still in the grid ${DROP_MS / 1000} s later`]);
    expect(r.pending).toEqual([]);
  });

  it('holds when the click sent its own template update, or the chip is gone', () => {
    expect(dropStep([click()], { now: due, requests: [req(1, 1200, 'PUT', PUT)], chips: ['Category'] }).dropped).toEqual([]);
    expect(dropStep([click()], { now: due, requests: [], chips: ['Region'] }).dropped).toEqual([]);
  });

  it('in grid mode (no template update ever seen) any edit request after the click counts', () => {
    expect(dropStep([click()], { now: due, requests: [req(1, 1500, 'POST', MANIP)], chips: ['Category'] }).dropped).toEqual([]);
    expect(dropStep([click()], { now: due, requests: [req(1, 1000 + DROP_MS + 1, 'POST', MANIP)], chips: ['Category'] }).dropped).toHaveLength(1);
  });

  it('a synthetic click or one made while busy is counted apart, never a violation', () => {
    const r = dropStep([click({ trusted: false }), click({ quiet: false, name: 'Region' })], { now: due, requests: [], chips: ['Category', 'Region'] });
    expect(r).toMatchObject({ dropped: [], syntheticDropped: 1, busyDropped: 1, resolved: 2 });
  });
});

describe('onSaved: a completed save (X4 save fence)', () => {
  const reqs = [req(1, 10000, 'PUT', PUT), req(3, 11000, 'PUT', PUT)];

  it('clears the counted changes and ignores template updates at or before the save', () => {
    const saved = onSaved(changed(), 13000);
    expect(saved.changeIds).toEqual([]);
    const [after] = askState(saved, view({ now: 14000, requests: [...reqs, req(4, 12900, 'PUT', PUT)] }));
    expect(after.changeIds).toEqual([]);
  });

  it('counts a change made after the save again', () => {
    const [after] = askState(onSaved(changed(), 13000), view({ now: 16000, requests: [...reqs, req(5, 15000, 'PUT', PUT)] }));
    expect(after.changeIds).toEqual([5]);
  });

  it('a Close right after the save is clean, not dirty: INV_ASK holds when no question comes', () => {
    const closed = onClose(onSaved(changed(), 13000), 14000);
    expect(closed.close).toEqual({ at: 14000, dirty: false, asked: false, clean: true });
    expect(askState(closed, view({ now: 15000, onEdit: false }))[1]).toBeNull();
  });

  it('a change after the save makes the Close dirty and not clean', () => {
    const [changedAgain] = askState(onSaved(changed(), 13000), view({ now: 16000, requests: [...reqs, req(5, 15000, 'PUT', PUT)] }));
    expect(onClose(changedAgain, 17000).close).toEqual({ at: 17000, dirty: true, asked: false, clean: false });
  });

  it('a new editor page forgets the save', () => {
    const [fresh] = askState(onSaved(changed(), 13000), view({ now: 30000, newPage: true }));
    expect(onClose(fresh, 31000).close.clean).toBe(false);
  });
});
