// Pure rules for the INV_RFR_RESETS_UNDO reading (X9a). A removal arms a reading of Undo for that removal; the
// reading is taken once the grid shows the removal and settleMs have passed with no spinner. While a reading is
// pending, exploration holds (spec.ts offers only Wait) for at most holdMs after the removal: in X9 attempt 1 a panel
// tab, Switch to SQL View or Page-by click came 50-400 ms after each "x" and dropped the reading (undoChecked 0 in
// both grid canaries). The tracker counts how each reading ends (undoChecked, undoUnapplied, undoDropped, undoReplaced).
// No imports, no DOM: tracker.ts runs these in the page; vitest tests them (skills/qa-test-explore/scripts/test/pbtUndoRules.test.mjs).

export type Pending = { names: string[]; at: number; appliedAt: number | null };
export type UndoView = { chips: string[]; spinning: boolean; undoEnabled: boolean | null };
export type UndoTiming = { settleMs: number; giveUpMs: number };
export type UndoOutcome = "none" | "waiting" | "applied" | "unapplied" | "checked";
export type UndoStep = { pending: Pending | null; outcome: UndoOutcome; armed: string[] };

// Every pending name is a removal, so the newest one alone decides when to read: an older name whose chip never left
// the grid (a click the product dropped) can no longer keep the reading waiting.
export const armUndo = (p: Pending | null, names: string[], now: number): { pending: Pending | null; replaced: boolean } => {
  const ns = names.filter(Boolean);
  if (ns.length === 0) return { pending: p, replaced: false };
  return { pending: { names: ns, at: now, appliedAt: null }, replaced: p !== null };
};

// Another edit may arm Undo by itself, so the pending reading can no longer be tied to the removal.
export const dropUndo = (p: Pending | null): { pending: null; dropped: boolean } => ({ pending: null, dropped: p !== null });

const step = (pending: Pending | null, outcome: UndoOutcome, armed: string[] = []): UndoStep => ({ pending, outcome, armed });

export const stepUndo = (p: Pending | null, v: UndoView, now: number, t: UndoTiming): UndoStep => {
  if (!p) return step(null, "none");
  const applied = p.names.every((n) => !v.chips.includes(n));
  if (!applied) return now - p.at > t.giveUpMs ? step(null, "unapplied") : step(p, "waiting");
  if (p.appliedAt === null) return step({ ...p, appliedAt: now }, "applied");
  if (now - p.appliedAt < t.settleMs || v.spinning) return step(p, "waiting");
  return step(null, "checked", v.undoEnabled === true ? ["Undo enabled after removing " + p.names.join(", ")] : []);
};

export const holdForUndo = (p: Pending | null, now: number, holdMs: number): boolean => p !== null && now - p.at < holdMs;
