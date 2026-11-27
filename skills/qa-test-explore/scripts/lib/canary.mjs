// The check of the checks (ADR 0061 decision 4): a grid-mode able-to-fail run (the pilot's run.sh MODE=grid) must
// break both planted rules; otherwise the explorer has stopped seeing what it should, and a loop B or C change that
// came before it is rolled back. Pure.
export const PLANTED = Object.freeze(['INV_GONE_STAYS_GONE', 'INV_RFR_RESETS_UNDO']);

export function canaryVerdict(classes) {
  const missing = PLANTED.filter(p => !classes.some(c => c.property === p));
  return { pass: missing.length === 0, missing };
}
