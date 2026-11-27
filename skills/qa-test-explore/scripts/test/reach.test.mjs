import { describe, it, expect } from 'vitest';
import { reachOf } from '../lib/reach.mjs';

const target = (kind, x) => ({ kind, name: kind + x, ready: true, point: { x, y: 100 }, fingerprint: {}, top: {} });
const state = (index, targets, action = 'Wait') => ({ index, metadata: { timestamp: index * 1e6, action, snapshots: [{ name: 'featureTargets', value: targets }] } });
const click = x => ({ Click: { fingerprint: { tag: 'span' }, point: { x, y: 100 } } });

describe('reachOf', () => {
  it('counts the states each feature kind was offered in and the clicks that hit it', () => {
    const states = [
      state(0, [target('x', 10), target('removeAll', 20)]),
      state(1, [target('x', 10), target('removeAll', 20)], click(10)),
      state(2, [target('x', 10)], click(20)),
      state(3, [], click(10)),
    ];
    expect(reachOf(states)).toEqual({ x: { offered: 3, clicked: 2 }, removeAll: { offered: 2, clicked: 1 } });
  });
  it('is empty for a trace with no feature targets', () => {
    expect(reachOf([state(0, []), state(1, [], 'Reload')])).toEqual({});
  });
});
