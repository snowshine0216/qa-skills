// reduceUnits: the pre-pass (steps that cannot matter) and the reduction units ddmin works on (a seam bound to the
// action it preceded).
import { describe, expect, it } from 'vitest';
import { bindUnits, prePass, unitPositions, unitSteps } from '../../lib/formal/reduceUnits.mjs';

const x = (index, name) => ({ index, type: 'chipX', name, point: { x: 1, y: 1 }, fingerprint: { tag: 'span' } });
const click = (index, fingerprint = { tag: 'div', role: 'button', accessibleName: 'OK' }) => ({ index, type: 'click', point: { x: 2, y: 2 }, fingerprint });
const pause = (index, ms = 400) => ({ index, type: 'pause', ms });
const seam = index => ({ index, type: 'seam', kind: 'failTemplateUpdate', mode: 'network', holdMs: 0 });
const scroll = (index, noEffect) => ({ index, type: 'scroll', origin: { x: 1, y: 1 }, dy: 50, ...(noEffect ? { noEffect: true } : {}) });

describe('prePass', () => {
  it('drops waits, steps with no replay, scrolls with no effect and clicks with no fingerprint, and says why', () => {
    const steps = [x(1, 'Year'), pause(2), click(3, {}), scroll(4, true), scroll(5, false), { index: 6, type: 'skip', note: 'SetViewport' },
      { index: 7, type: 'doubleClick', point: { x: 1, y: 1 }, fingerprint: { tag: null, textContent: '' } }, click(8)];
    const r = prePass(steps);
    expect(r.kept).toEqual([0, 4, 7]);
    expect(r.dropped).toEqual([
      { position: 1, index: 2, type: 'pause', reason: 'wait' },
      { position: 2, index: 3, type: 'click', reason: 'click with no fingerprint' },
      { position: 3, index: 4, type: 'scroll', reason: 'scroll with no effect' },
      { position: 5, index: 6, type: 'skip', reason: 'no replay' },
      { position: 6, index: 7, type: 'doubleClick', reason: 'click with no fingerprint' },
    ]);
  });

  it('drops a step the recorded run proved inert (replayPlan marks it), with its reason', () => {
    const steps = [{ ...click(1, { tag: 'div', role: 'button', accessibleName: 'Close' }), inert: 'close with no effect' }, x(2, 'Year'), click(3)];
    const r = prePass(steps);
    expect(r.kept).toEqual([1, 2]);
    expect(r.dropped).toEqual([{ position: 0, index: 1, type: 'click', reason: 'close with no effect' }]);
  });

  it('keeps hovers, seams and named hover-clicks (their target is named, not fingerprinted)', () => {
    const steps = [{ index: 1, type: 'hover', point: { x: 1, y: 1 }, fingerprint: {} }, seam(2), { index: 3, type: 'hoverClick', kind: 'x', name: 'Year', times: 1, gapMs: 0 }];
    expect(prePass(steps).kept).toEqual([0, 1, 2]);
  });
});

describe('bindUnits', () => {
  it('makes one unit per step, except that a seam joins the next action (pauses between stay their own units)', () => {
    const steps = [seam(1), pause(2), x(3, 'Year'), click(4), seam(5), x(6, 'Region')];
    expect(bindUnits(steps, [0, 1, 2, 3, 4, 5])).toEqual([[1], [0, 2], [3], [4, 5]]);
  });

  it('binds only among the given positions, and keeps a trailing seam as its own unit', () => {
    const steps = [seam(1), pause(2), x(3, 'Year'), seam(4)];
    expect(bindUnits(steps, [0, 2, 3])).toEqual([[0, 2], [3]]);
  });
});

describe('unitPositions / unitSteps', () => {
  const steps = [seam(1), pause(2), x(3, 'Year'), click(4), seam(5), x(6, 'Region')];
  const units = bindUnits(steps, [0, 1, 2, 3, 4, 5]);

  it('turns chosen units back into window positions in window order: a kept action keeps its seam before it', () => {
    expect(unitPositions(units, [3, 1])).toEqual([0, 2, 4, 5]);
    expect(unitSteps(steps, units, [1]).map(s => s.index)).toEqual([1, 3]);
  });

  it('drops a seam with its action', () => {
    expect(unitSteps(steps, units, [0, 2]).map(s => s.type)).toEqual(['pause', 'click']);
  });
});
