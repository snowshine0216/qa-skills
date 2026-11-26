// replayAnchors: the window end (anchor) per property and the window start of the --from-load mode, all by rule.
// A rule that finds nothing fails loudly ("no anchor"): no window end is ever set implicitly (round 4).
import { describe, expect, it } from 'vitest';
import { anchorIndex, loadStart, windowFloor } from '../../lib/formal/replayAnchors.mjs';

const st = (index, action, { t = index * 100, snapshots = [], violations = [], url = 'https://h/R/edit' } = {}) => ({
  index, metadata: { timestamp: (1000 + t) * 1000, action, state: { url }, snapshots, violations },
});
const click = (x, y, fingerprint = { tag: 'span' }) => ({ Click: { fingerprint, point: { x, y } } });
const named = (name, x = 1, y = 1) => click(x, y, { tag: 'div', role: 'button', accessible_name: name });
const targets = list => ({ name: 'featureTargets', value: list });
const xT = (name, x, y) => ({ kind: 'x', name, point: { x, y }, ready: true, fingerprint: { tag: 'span' } });
const ready = targets([xT('Year', 10, 20), xT('DMCost111', 30, 40), xT('Profit', 50, 60), xT('Metric Names', 70, 80)]);
const tracker = (gone, watch, undoArmed = []) => ({ name: 'tracker', value: { gone, undoArmed, stats: {}, watch } });
const dialog = text => ({ name: 'errorDialog', value: text });
const violation = name => ({ name, violation: {} });
const synthetic = (kind, name) => ({ Custom: { name: 't32SyntheticClicks', arguments: [kind, name, 3, 50] } });

describe('anchorIndex: INV_RFR_RESETS_UNDO', () => {
  const undo = tracker([], [], ['Undo enabled after removing DMCost111']);

  it('ends at the last "x" on an object the Undo reading names, not a later "x" on another chip', () => {
    const states = [
      st(0, null, { snapshots: [ready] }), st(1, click(10, 20), { snapshots: [ready] }), st(2, click(30, 40), { snapshots: [ready] }),
      st(3, click(50, 60), { snapshots: [ready] }), st(4, 'Wait', { snapshots: [undo], violations: [violation('INV_RFR_RESETS_UNDO')] }),
    ];
    expect(anchorIndex(states, 'INV_RFR_RESETS_UNDO', 4)).toBe(2);
  });

  it('counts a synthetic "x" burst, an "x" on Metric Names (it removes every metric) and Remove All as removals', () => {
    const at = action => [st(0, null, { snapshots: [ready] }), st(1, action), st(2, 'Wait', { snapshots: [undo], violations: [violation('INV_RFR_RESETS_UNDO')] })];
    expect(anchorIndex(at(synthetic('x', 'DMCost111')), 'INV_RFR_RESETS_UNDO', 2)).toBe(1);
    expect(anchorIndex(at(click(70, 80)), 'INV_RFR_RESETS_UNDO', 2)).toBe(1);
    expect(anchorIndex(at(named('Remove All')), 'INV_RFR_RESETS_UNDO', 2)).toBe(1);
  });

  it('fails loudly when no removal of a named object precedes the onset', () => {
    const states = [st(0, null, { snapshots: [ready] }), st(1, click(10, 20)), st(2, 'Wait', { snapshots: [undo], violations: [violation('INV_RFR_RESETS_UNDO')] })];
    expect(() => anchorIndex(states, 'INV_RFR_RESETS_UNDO', 2)).toThrow(/no anchor: INV_RFR_RESETS_UNDO/);
  });
});

describe('anchorIndex and windowFloor: INV_PANELS_STAY', () => {
  const engine = dialog('Server Error\nThe analytical engine failed to process this report.');
  const states = [
    st(0, null, { snapshots: [ready] }), st(1, click(10, 20), { snapshots: [ready] }), st(2, click(30, 40), { snapshots: [engine] }),
    st(3, 'Wait', { snapshots: [engine] }), st(4, named('OK')), st(5, named('Undo')),
    st(6, 'Wait', { violations: [violation('INV_PANELS_STAY')] }),
  ];

  it('ends at the error-dialog OK press before the onset', () => {
    expect(anchorIndex(states, 'INV_PANELS_STAY', 6)).toBe(4);
  });

  it('keeps the press that raised the dialog in the window (the floor)', () => {
    expect(windowFloor(states, 'INV_PANELS_STAY', 4)).toBe(2);
    expect(windowFloor(states, 'INV_ASK', 4)).toBeNull();
  });

  it('reads an OK button recorded by its text only (the run records text_content "OK", no accessible name)', () => {
    const okText = { Click: { fingerprint: { tag: 'button', text_content: 'OK' }, point: { x: 690, y: 448 } } };
    const run = [st(0, null), st(1, click(30, 40), { snapshots: [engine] }), st(2, okText), st(3, 'Wait', { violations: [violation('INV_PANELS_STAY')] })];
    expect(anchorIndex(run, 'INV_PANELS_STAY', 3)).toBe(2);
  });

  it('fails loudly with no OK pressed on an error dialog (an OK with no dialog up does not count)', () => {
    const noDialog = [st(0, null), st(1, named('OK')), st(2, 'Wait', { violations: [violation('INV_PANELS_STAY')] })];
    expect(() => anchorIndex(noDialog, 'INV_PANELS_STAY', 2)).toThrow(/no anchor: INV_PANELS_STAY/);
  });
});

describe('anchorIndex: INV_GONE_STAYS_GONE', () => {
  it('ends at the removal press the tracker names: the "x" that started the watch stretch', () => {
    const states = [
      st(0, null, { snapshots: [ready, tracker([], [])] }),
      st(1, click(10, 20), { snapshots: [ready, tracker([], ['Year 0s ?'])] }),
      st(2, 'Wait', { snapshots: [tracker([], ['Year 0s ro'])] }),
      st(3, 'Wait', { snapshots: [tracker(['Year stayed (x)'], ['Year 10s ro'])], violations: [violation('INV_GONE_STAYS_GONE')] }),
    ];
    expect(anchorIndex(states, 'INV_GONE_STAYS_GONE', 3)).toBe(1);
  });

  it('reads a "back" reading and a Remove All removal the same way', () => {
    const states = [
      st(0, null, { snapshots: [tracker([], [])] }), st(1, named('Remove All'), { snapshots: [tracker([], ['Year 0s ro'])] }),
      st(2, 'Wait', { snapshots: [tracker(['Year back (removeAll)'], ['Year 2s ro'])], violations: [violation('INV_GONE_STAYS_GONE')] }),
    ];
    expect(anchorIndex(states, 'INV_GONE_STAYS_GONE', 2)).toBe(1);
  });

  it('fails loudly when the named removal press is not in the trace', () => {
    const states = [st(0, null), st(1, click(5, 5), { snapshots: [tracker(['Year back (x)'], ['Year 1s gone'])], violations: [violation('INV_GONE_STAYS_GONE')] })];
    expect(() => anchorIndex(states, 'INV_GONE_STAYS_GONE', 1)).toThrow(/no anchor: INV_GONE_STAYS_GONE/);
  });
});

describe('anchorIndex: the round-3 rules and the properties with no rule', () => {
  it('INV_ASK and CLICK_DROPPED fail loudly with no Close / no old enough "x" (no fallback to the onset)', () => {
    const ask = [st(0, null), st(1, click(5, 5)), st(2, 'Wait', { violations: [violation('INV_ASK')] })];
    expect(() => anchorIndex(ask, 'INV_ASK', 2)).toThrow(/no anchor: INV_ASK/);
    const drop = { name: 'dropReading', value: { dropped: ['x on Year: no request, still in the grid 10 s later'] } };
    const dropped = [st(0, null), st(1, click(5, 5)), st(2, 'Wait', { t: 20000, snapshots: [drop], violations: [violation('CLICK_DROPPED')] })];
    expect(() => anchorIndex(dropped, 'CLICK_DROPPED', 2)).toThrow(/no anchor: CLICK_DROPPED/);
  });

  it('keeps the onset for a property whose reading is the state the action made (an error dialog)', () => {
    const states = [st(0, null), st(1, click(5, 5), { violations: [violation('INV_ERR_noServerErrorDialog')] })];
    expect(anchorIndex(states, 'INV_ERR_noServerErrorDialog', 1)).toBe(1);
  });
});

describe('loadStart (--from-load)', () => {
  it('starts at the first state after the last page load before the anchor: Reload, Back or a navigation', () => {
    const states = [st(0, null), st(1, click(1, 1)), st(2, 'Reload'), st(3, click(2, 2)), st(4, click(3, 3))];
    expect(loadStart(states, 4)).toBe(3);
    const back = [st(0, null), st(1, named('Close'), { url: 'https://h/app' }), st(2, 'Back'), st(3, click(1, 1))];
    expect(loadStart(back, 3)).toBe(3);
    const nav = [st(0, null), st(1, click(1, 1), { url: 'https://h/S/edit' }), st(2, click(2, 2), { url: 'https://h/S/edit' })];
    expect(loadStart(nav, 2)).toBe(2);
  });

  it('does not count the anchor\'s own navigation (a Close that already left the editor in its state) as the load', () => {
    const states = [st(0, null), st(1, 'Reload'), st(2, click(1, 1)), st(3, named('Close'), { url: 'https://h/app' })];
    expect(loadStart(states, 3)).toBe(2);
  });

  it('ignores a load after the anchor and a hash change; with no load it is the whole run', () => {
    const states = [st(0, null), st(1, click(1, 1), { url: 'https://h/R/edit#x' }), st(2, click(2, 2)), st(3, 'Reload')];
    expect(loadStart(states, 2)).toBe(1);
  });
});
