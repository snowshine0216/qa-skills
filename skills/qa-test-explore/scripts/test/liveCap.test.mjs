// The live cap: which unknown classes get a replay this run, and why the others wait.
import { describe, expect, it } from 'vitest';
import { planReplays, remainingMinutes } from '../lib/liveCap.mjs';

const cls = (id, property, first, known = null) => ({ id, property, item: null, run: 1, first, known });
const knownDefect = { id: 'K1', kind: 'defect', ref: 'BCIN-10868' };

describe('planReplays', () => {
  it('replays nothing when there are no classes', () => {
    expect(planReplays({ classes: [], usedMinutes: 20 })).toEqual({ replay: [], deferred: [] });
  });

  it('only unknown classes are candidates; known ones are neither replayed nor deferred', () => {
    const classes = [cls('c1', 'A', 5, knownDefect), cls('c2', 'B', 9)];
    expect(planReplays({ classes, usedMinutes: 20 })).toEqual({ replay: ['c2'], deferred: [] });
  });

  it('takes one class per property first, earliest first, then the rest by first index', () => {
    const classes = [cls('a2', 'A', 30), cls('a1', 'A', 3), cls('b1', 'B', 10)];
    const plan = planReplays({ classes, usedMinutes: 0, capMinutes: 1000, maxClasses: 3, estimateMinutes: 10 });
    expect(plan).toEqual({ replay: ['a1', 'b1', 'a2'], deferred: [] });
  });

  it('defers classes past the per-run class limit', () => {
    const classes = [cls('a1', 'A', 3), cls('a2', 'A', 4), cls('b1', 'B', 10)];
    const plan = planReplays({ classes, usedMinutes: 0, capMinutes: 1000, estimateMinutes: 10 });
    expect(plan).toEqual({ replay: ['a1', 'b1'], deferred: [{ classId: 'a2', reason: 'over the per-run class limit' }] });
  });

  it('defers a class whose estimate would push the used minutes past the cap, with the sum in the reason', () => {
    const classes = [cls('a1', 'A', 3), cls('b1', 'B', 10)];
    const plan = planReplays({ classes, usedMinutes: 20 });
    expect(plan).toEqual({ replay: ['a1'], deferred: [{ classId: 'b1', reason: 'live cap: 80+60 > 90 min' }] });
  });

  it('allows a replay that lands exactly on the cap', () => {
    const plan = planReplays({ classes: [cls('a1', 'A', 3)], usedMinutes: 30 });
    expect(plan).toEqual({ replay: ['a1'], deferred: [] });
  });

  it('gives the cap reason inside the class limit and the limit reason past it', () => {
    const classes = [cls('a1', 'A', 1), cls('b1', 'B', 2), cls('c1', 'C', 3)];
    const plan = planReplays({ classes, usedMinutes: 50 });
    expect(plan).toEqual({
      replay: [],
      deferred: [
        { classId: 'a1', reason: 'live cap: 50+60 > 90 min' },
        { classId: 'b1', reason: 'live cap: 50+60 > 90 min' },
        { classId: 'c1', reason: 'over the per-run class limit' },
      ],
    });
  });

  it('does not reorder or change the classes passed in', () => {
    const classes = Object.freeze([Object.freeze(cls('b1', 'B', 9)), Object.freeze(cls('a1', 'A', 2))]);
    planReplays({ classes, usedMinutes: 0 });
    expect(classes.map(c => c.id)).toEqual(['b1', 'a1']);
  });
});

describe('remainingMinutes', () => {
  it('is the cap minus the used minutes', () => {
    expect(remainingMinutes({ usedMinutes: 20, capMinutes: 90 })).toBe(70);
  });

  it('defaults the cap to 90 minutes', () => {
    expect(remainingMinutes({ usedMinutes: 25 })).toBe(65);
  });

  it('never goes below zero', () => {
    expect(remainingMinutes({ usedMinutes: 120, capMinutes: 90 })).toBe(0);
  });
});
