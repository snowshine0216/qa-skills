// replayWindow: a `bombadil trace --json` run and a violation to the action window and its replay steps.
import { describe, expect, it } from 'vitest';
import {
  anchorIndex, findOnset, fingerprintDiffs, parseTraceText, replayPlan, stepOf, windowRange,
} from '../../lib/formal/replayWindow.mjs';

const X_PATH = 'body > div[0] > ul > li > span';
const st = (index, action, { t = index * 100, snapshots = [], violations = [] } = {}) => ({
  index, metadata: { timestamp: (1000 + t) * 1000, action, state: { url: 'https://h/edit' }, snapshots, violations },
});
const click = (x, y, fingerprint = { tag: 'span', structural_path: X_PATH }) => ({ Click: { fingerprint, point: { x, y } } });
const targets = list => ({ name: 'featureTargets', value: list });
const xTarget = (name, x, y, ready = true) => ({ kind: 'x', name, point: { x, y }, ready, fingerprint: { tag: 'span' } });
const tracker = (gone, watch, undoArmed = []) => ({ name: 'tracker', value: { gone, undoArmed, stats: {}, watch } });
const violation = name => ({ name, violation: {} });

describe('parseTraceText', () => {
  it('reads the JSON-lines form bombadil trace --json writes, and a JSON array', () => {
    const a = st(0, null);
    const b = st(1, 'Wait');
    expect(parseTraceText(`${JSON.stringify(a)}\n${JSON.stringify(b)}\n`)).toEqual([a, b]);
    expect(parseTraceText(JSON.stringify([a, b]))).toEqual([a, b]);
  });
});

describe('findOnset', () => {
  it('returns the first state index that lists the property among its violations', () => {
    const states = [st(0, null), st(1, 'Wait'), st(2, 'Wait', { violations: [violation('P')] }), st(3, 'Wait', { violations: [violation('P')] })];
    expect(findOnset(states, 'P')).toBe(2);
    expect(findOnset(states, 'Q')).toBeNull();
  });
});

describe('windowRange', () => {
  it('takes the last n non-Wait actions up to the end index, Waits between them included', () => {
    const states = [st(0, null), st(1, click(1, 1)), st(2, 'Wait'), st(3, click(2, 2)), st(4, 'Wait'), st(5, click(3, 3))];
    expect(windowRange(states, 5, 2)).toEqual({ from: 3, to: 5 });
    expect(windowRange(states, 5, 8)).toEqual({ from: 1, to: 5 });
  });
});

describe('anchorIndex', () => {
  it('moves a "stayed" violation back to the state where the tracker first watched the object: the 10 s timer started at the x', () => {
    const states = [
      st(0, null, { snapshots: [tracker([], [])] }),
      st(1, click(5, 5), { snapshots: [tracker([], ['Year 0s ro'])] }),
      st(2, 'Wait', { snapshots: [tracker([], ['Year 5s ro'])] }),
      st(3, 'Wait', { snapshots: [tracker(['Year stayed (x)'], ['Year 10s ro'])], violations: [violation('INV_GONE_STAYS_GONE')] }),
    ];
    expect(anchorIndex(states, 'INV_GONE_STAYS_GONE', 3)).toBe(1);
  });

  it('keeps the onset for other properties and for a "back" reading', () => {
    const states = [st(0, null), st(1, click(5, 5), { snapshots: [tracker(['Year back (x)'], ['Year 1s gone'])] })];
    expect(anchorIndex(states, 'INV_GONE_STAYS_GONE', 1)).toBe(1);
    expect(anchorIndex(states, 'INV_ERR_noServerErrorDialog', 1)).toBe(1);
  });
});

describe('stepOf', () => {
  const prev = st(0, null, { snapshots: [targets([xTarget('Year', 10, 20), xTarget('Region', 30, 40, false)])] });

  it('turns a click on a ready chip "x" into a named chip-x step that keeps the point and fingerprint', () => {
    const step = stepOf(prev, st(1, click(10, 20)));
    expect(step).toEqual({ index: 1, type: 'chipX', name: 'Year', point: { x: 10, y: 20 }, fingerprint: { tag: 'span', structuralPath: X_PATH } });
  });

  it('turns a hover click (the control was not on top) into a hover only: in the run the press landed on the overlay', () => {
    const step = stepOf(prev, st(1, click(30, 40, { tag: 'div', structural_path: 'body > div[10] > div[1]' })));
    expect(step.type).toBe('hover');
    expect(step.point).toEqual({ x: 30, y: 40 });
    expect(step.note).toMatch(/landed on div/);
  });

  it('keeps any other click at its point, with the fingerprint in camelCase', () => {
    const step = stepOf(prev, st(1, click(99, 9, { tag: 'span', role: 'button', accessible_name: 'Undo' })));
    expect(step).toEqual({ index: 1, type: 'click', point: { x: 99, y: 9 }, fingerprint: { tag: 'span', role: 'button', accessibleName: 'Undo' } });
  });

  it('maps the other Bombadil action kinds', () => {
    const at = action => stepOf(prev, st(1, action));
    expect(at({ DoubleClick: { fingerprint: { tag: 'div' }, point: { x: 1, y: 2 } } })).toMatchObject({ type: 'doubleClick', point: { x: 1, y: 2 } });
    expect(at({ TypeText: { text: 'abc' } })).toMatchObject({ type: 'typeText', text: 'abc' });
    expect(at({ PressKey: { code: 27 } })).toMatchObject({ type: 'pressKey', code: 27 });
    expect(at({ ScrollUp: { origin: { x: 1, y: 1 }, distance: 50 } })).toMatchObject({ type: 'scroll', origin: { x: 1, y: 1 }, dy: -50 });
    expect(at({ ScrollDown: { origin: { x: 1, y: 1 }, distance: 50 } })).toMatchObject({ type: 'scroll', dy: 50 });
    expect(at({ MouseDrag: { from: { x: 1, y: 1 }, to: { x: 5, y: 5 }, steps: 10, delayMillis: 20 } })).toMatchObject({ type: 'drag', from: { x: 1, y: 1 }, to: { x: 5, y: 5 }, steps: 10 });
    expect(at('Reload')).toMatchObject({ type: 'reload' });
    expect(at({ SetViewport: { width: 1, height: 1 } })).toMatchObject({ type: 'skip' });
  });

  it('maps the spec custom action to a real hover-then-click on the named chip or control', () => {
    const step = stepOf(prev, st(1, { Custom: { name: 't32SyntheticClicks', arguments: ['x', 'Region', 3, 40] } }));
    expect(step).toEqual({ index: 1, type: 'hoverClick', kind: 'x', name: 'Region', times: 3, gapMs: 40 });
    const viaArgs = stepOf(prev, st(1, { Custom: { name: 't32SyntheticClicks', args: ['button', 'Undo', 1, 0] } }));
    expect(viaArgs).toMatchObject({ kind: 'button', name: 'Undo', times: 1 });
  });

  it('maps the round-2 seam action to a seam step, so the replay re-arms the same seam at the same step', () => {
    const step = stepOf(prev, st(1, { Custom: { name: 't33Seam', arguments: ['slowTemplateUpdate', 'hold', 5000] } }));
    expect(step).toEqual({ index: 1, type: 'seam', kind: 'slowTemplateUpdate', mode: 'hold', holdMs: 5000 });
    expect(stepOf(prev, st(1, { Custom: { name: 't33Seam', args: ['failTemplateUpdate', 'network', 0] } })))
      .toMatchObject({ type: 'seam', kind: 'failTemplateUpdate', mode: 'network' });
  });

  it('turns a Wait into a pause as long as the run waited, capped at 10 s', () => {
    expect(stepOf(st(0, null, { t: 0 }), st(1, 'Wait', { t: 400 }))).toEqual({ index: 1, type: 'pause', ms: 400 });
    expect(stepOf(st(0, null, { t: 0 }), st(1, 'Wait', { t: 60000 })).ms).toBe(10000);
  });
});

describe('fingerprintDiffs', () => {
  it('lists the recorded fields the element now at the point does not share', () => {
    expect(fingerprintDiffs({ tag: 'span', role: 'button', accessibleName: 'Undo', structuralPath: 'x' }, { tag: 'span', role: 'button', accessibleName: 'Undo' })).toEqual([]);
    expect(fingerprintDiffs({ tag: 'span', accessibleName: 'Undo' }, { tag: 'div', accessibleName: 'Redo' })).toEqual(['tag', 'accessibleName']);
  });
});

describe('replayPlan', () => {
  const states = [
    st(0, null, { snapshots: [targets([xTarget('Year', 10, 20)]), tracker([], [])] }),
    st(1, click(10, 20), { snapshots: [targets([]), tracker([], ['Year 0s ro'])] }),
    st(2, 'Wait', { t: 150, snapshots: [tracker([], ['Year 4s ro'])] }),
    st(3, 'Wait', { t: 200, snapshots: [tracker(['Year stayed (x)'], ['Year 10s ro'])], violations: [violation('INV_GONE_STAYS_GONE')] }),
  ];

  it('anchors, windows and converts, and carries the oracle', () => {
    const plan = replayPlan(states, 'INV_GONE_STAYS_GONE', { window: 8 });
    expect(plan.onset).toBe(3);
    expect(plan.anchor).toBe(1);
    expect(plan.from).toBe(1);
    expect(plan.steps.map(s => s.type)).toEqual(['chipX']);
    expect(plan.oracle.kind).toBe('goneStaysGone');
  });

  it('uses an explicit onset as the window end', () => {
    const plan = replayPlan(states, 'INV_GONE_STAYS_GONE', { window: 8, onset: 2 });
    expect(plan.anchor).toBe(2);
    expect(plan.steps.map(s => s.type)).toEqual(['chipX', 'pause']);
  });

  it('takes a later violation with `at` (another class of the same property): its onset and its reading', () => {
    const later = [
      ...states,
      st(4, click(10, 20), { snapshots: [tracker([], ['Year 0s ro'])] }),
      st(5, 'Wait', { snapshots: [tracker(['Year back (x)'], ['Year 1s ro'])], violations: [violation('INV_GONE_STAYS_GONE')] }),
    ];
    const plan = replayPlan(later, 'INV_GONE_STAYS_GONE', { window: 1, at: 5 });
    expect(plan.onset).toBe(5);
    expect(plan.oracle.objects).toEqual([{ name: 'Year', how: 'back', via: 'x' }]);
    expect(() => replayPlan(later, 'INV_GONE_STAYS_GONE', { at: 4 })).toThrow(/not violated at state 4/);
  });

  it('refuses a property that never broke in the run', () => {
    expect(() => replayPlan(states, 'INV_RFR_RESETS_UNDO', {})).toThrow(/never violated/);
  });
});
