// inertSteps: steps the recorded run proves had no effect, so the reduction's pre-pass may drop them (round 5).
// A title-bar Close is inert when, for CLOSE_SETTLE_MS after the press, the run stayed on the same page, showed no
// save question and loaded no page (round 4: Close bursts during a load did nothing in the run but leave the editor
// in a fresh replay session).
import { describe, expect, it } from 'vitest';
import { CLOSE_SETTLE_MS, inertReason, isTitleClose } from '../../lib/formal/inertSteps.mjs';

const EDIT = '/app/config/A/B/C/edit';
const HOME = '/app';
const st = (index, action, { t = index * 100, path = EDIT, saveDialog = false } = {}) => ({
  index,
  metadata: {
    timestamp: (1000 + t) * 1000, action, state: { url: 'https://h' + path }, violations: [],
    snapshots: [{ name: 'abstractLocation', value: { pathname: path, hash: '', query: [] } }, { name: 'saveDialog', value: saveDialog }],
  },
});
const close = { Click: { fingerprint: { tag: 'div', role: 'button', accessible_name: 'Close' }, point: { x: 1007.5, y: 19.5 } } };
const lowClose = { Click: { fingerprint: { tag: 'div', role: 'button', accessible_name: 'Close' }, point: { x: 500, y: 400 } } };
const undo = { Click: { fingerprint: { tag: 'span', role: 'button', accessible_name: 'Undo' }, point: { x: 28, y: 60 } } };

describe('isTitleClose', () => {
  it('is a click on a "Close" button near the top (the title bar; ask.ts reads y < 45)', () => {
    expect(isTitleClose(close)).toBe(true);
    expect(isTitleClose({ Click: { fingerprint: { accessibleName: 'Close' }, point: { x: 1, y: 44 } } })).toBe(true);
  });

  it('is not a dialog Close lower on the page, another button, or a non-click', () => {
    expect(isTitleClose(lowClose)).toBe(false);
    expect(isTitleClose(undo)).toBe(false);
    expect(isTitleClose('Wait')).toBe(false);
    expect(isTitleClose(null)).toBe(false);
  });
});

describe('inertReason', () => {
  it('names a title-bar Close after which the run stayed on the page with no save question for the settle time', () => {
    const states = [st(0, null), st(1, close, { t: 0 }), st(2, 'Wait', { t: 2000 }), st(3, undo, { t: 4000 }), st(4, 'Wait', { t: CLOSE_SETTLE_MS })];
    expect(inertReason(states, 1)).toBe('close with no effect');
  });

  it('counts a burst of Closes that all stayed as inert, each on its own evidence', () => {
    const states = [st(0, null), st(1, close, { t: 0 }), st(2, close, { t: 50 }), st(3, close, { t: 100 }), st(4, 'Wait', { t: 5200 })];
    expect([1, 2, 3].map(i => inertReason(states, i))).toEqual(['close with no effect', 'close with no effect', 'close with no effect']);
  });

  it('keeps a Close followed by a save question within the settle time', () => {
    const states = [st(0, null), st(1, close, { t: 0 }), st(2, 'Wait', { t: 300, saveDialog: true }), st(3, 'Wait', { t: 6000, saveDialog: true })];
    expect(inertReason(states, 1)).toBeNull();
  });

  it('keeps a Close followed by leaving the page within the settle time, even after other actions', () => {
    const states = [st(0, null), st(1, close, { t: 0 }), st(2, close, { t: 50 }), st(3, 'Wait', { t: 200, path: HOME }), st(4, 'Wait', { t: 6000, path: HOME })];
    expect(inertReason(states, 1)).toBeNull();
    expect(inertReason(states, 2)).toBeNull();
  });

  it('keeps a Close when a Reload, Back or Forward comes within the settle time (the load may have hidden its effect)', () => {
    for (const load of ['Reload', 'Back', 'Forward']) {
      const states = [st(0, null), st(1, close, { t: 0 }), st(2, load, { t: 1000 }), st(3, 'Wait', { t: 6000 })];
      expect(inertReason(states, 1)).toBeNull();
    }
  });

  it('keeps a Close when the recording ends before the settle time (no evidence)', () => {
    const states = [st(0, null), st(1, close, { t: 0 }), st(2, 'Wait', { t: 4000 })];
    expect(inertReason(states, 1)).toBeNull();
  });

  it('keeps a Close when the location was not recorded', () => {
    const bare = (index, action, t) => ({ index, metadata: { timestamp: (1000 + t) * 1000, action, snapshots: [], violations: [] } });
    expect(inertReason([bare(0, null, 0), bare(1, close, 0), bare(2, 'Wait', 6000)], 1)).toBeNull();
  });

  it('says nothing about steps that are not a title-bar Close', () => {
    const states = [st(0, null), st(1, undo, { t: 0 }), st(2, 'Wait', { t: 6000 })];
    expect(inertReason(states, 1)).toBeNull();
  });
});
