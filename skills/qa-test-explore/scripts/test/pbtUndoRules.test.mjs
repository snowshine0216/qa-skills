// spec/undoRules.ts (X9a): the INV_RFR_RESETS_UNDO reading. X9 attempt 1 never took it (undoChecked 0 in both grid
// canaries): a panel tab, Switch to SQL View or Page-by click came 50-400 ms after each "x", before UNDO_SETTLE_MS, and
// dropped the pending reading. So a removal now holds exploration (only Wait) until the reading is taken, for at most
// holdMs, and every way a reading ends is counted.
import { describe, expect, it } from 'vitest';
import { armUndo, dropUndo, holdForUndo, stepUndo } from '../../profiles/report-editor/spec/undoRules.ts';

const T = { settleMs: 800, giveUpMs: 15000 };
const view = (chips, over = {}) => ({ chips, spinning: false, undoEnabled: false, ...over });

describe('armUndo', () => {
  it('arms a reading for the removed names', () => {
    expect(armUndo(null, ['Region'], 100)).toEqual({ pending: { names: ['Region'], at: 100, appliedAt: null }, replaced: false });
  });

  it('replaces an unread reading with the newest removal only, and says so', () => {
    const before = { names: ['Region'], at: 100, appliedAt: 150 };
    const out = armUndo(before, ['Year'], 300);
    expect(out).toEqual({ pending: { names: ['Year'], at: 300, appliedAt: null }, replaced: true });
    expect(before).toEqual({ names: ['Region'], at: 100, appliedAt: 150 });
  });

  it('keeps the pending reading when the click removed no named object', () => {
    const before = { names: ['Region'], at: 100, appliedAt: null };
    expect(armUndo(before, ['', ''], 300)).toEqual({ pending: before, replaced: false });
    expect(armUndo(null, [], 300)).toEqual({ pending: null, replaced: false });
  });
});

describe('dropUndo', () => {
  it('drops a pending reading and says whether there was one', () => {
    expect(dropUndo({ names: ['Region'], at: 1, appliedAt: null })).toEqual({ pending: null, dropped: true });
    expect(dropUndo(null)).toEqual({ pending: null, dropped: false });
  });
});

describe('stepUndo', () => {
  const p = { names: ['Region'], at: 1000, appliedAt: null };

  it('does nothing without a pending reading', () => {
    expect(stepUndo(null, view([]), 5000, T)).toEqual({ pending: null, outcome: 'none', armed: [] });
  });

  it('waits while the grid still shows the removed chip', () => {
    expect(stepUndo(p, view(['Region', 'Year']), 2000, T)).toEqual({ pending: p, outcome: 'waiting', armed: [] });
  });

  it('gives up on a removal the grid never shows', () => {
    expect(stepUndo(p, view(['Region']), 1000 + 15001, T)).toEqual({ pending: null, outcome: 'unapplied', armed: [] });
  });

  it('marks the moment the grid shows the removal', () => {
    expect(stepUndo(p, view(['Year']), 1200, T)).toEqual({ pending: { ...p, appliedAt: 1200 }, outcome: 'applied', armed: [] });
  });

  it('reads Undo once settleMs after the grid showed the removal, with no spinner', () => {
    const applied = { ...p, appliedAt: 1200 };
    expect(stepUndo(applied, view(['Year']), 1900, T).outcome).toBe('waiting');
    expect(stepUndo(applied, view(['Year'], { spinning: true }), 2500, T).outcome).toBe('waiting');
    expect(stepUndo(applied, view(['Year']), 2000, T)).toEqual({ pending: null, outcome: 'checked', armed: [] });
  });

  it('reports an enabled Undo after the removal (the grid-mode able-to-fail break)', () => {
    const applied = { names: ['Region', 'Cost'], at: 1000, appliedAt: 1200 };
    expect(stepUndo(applied, view([], { undoEnabled: true }), 2100, T))
      .toEqual({ pending: null, outcome: 'checked', armed: ['Undo enabled after removing Region, Cost'] });
  });

  it('counts an unreadable Undo as checked, with no violation', () => {
    const applied = { ...p, appliedAt: 1200 };
    expect(stepUndo(applied, view([], { undoEnabled: null }), 2100, T)).toEqual({ pending: null, outcome: 'checked', armed: [] });
  });
});

describe('holdForUndo', () => {
  it('holds exploration for holdMs after the removal while its reading is pending', () => {
    const p = { names: ['Region'], at: 1000, appliedAt: null };
    expect(holdForUndo(p, 1000, 4000)).toBe(true);
    expect(holdForUndo(p, 4999, 4000)).toBe(true);
    expect(holdForUndo(p, 5000, 4000)).toBe(false);
  });

  it('does not hold once the reading is taken or dropped', () => {
    expect(holdForUndo(null, 1000, 4000)).toBe(false);
  });
});
