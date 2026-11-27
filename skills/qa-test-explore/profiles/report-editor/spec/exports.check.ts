// Type-level check, run by check.sh (never loaded by Bombadil): spec.ts exports every model rule, product oracle
// and action generator that T3.2 names. A missing or mistyped export fails `tsc --noEmit`.
import type { Formula } from "@antithesishq/bombadil";
import type { ActionGenerator } from "@antithesishq/bombadil/actions";
import type { ActionTemplate } from "@antithesishq/bombadil/browser";
import type { Fingerprint } from "@antithesishq/bombadil/browser";
import * as spec from "./spec.ts";
import { safeTarget } from "./safety.ts";
import type { Burst, Target } from "./targets.ts";

// Every feature click is checked against the element on top at its point (review 2026-11-25: a hover click used
// the top element's fingerprint without the D6 rules, so a menu item such as "Save" over a chip "x" was clickable).
const topOfTarget: Target["top"] = {} as Fingerprint;
const topOfBurst: Burst["top"] = null;
const safetyRule: (t: { top: Fingerprint; point: { x: number; y: number } }) => boolean = safeTarget;

const modelRules: Formula[] = [spec.INV_GONE_STAYS_GONE, spec.INV_RFR_RESETS_UNDO, spec.INV_GRID_IN_REPORT];
const productOracles: Formula[] = [
  spec.INV_STALE_GRID,
  spec.INV_PANELS_STAY,
  spec.INV_LOAD_spinnerClears,
  spec.INV_ERR_noServerErrorDialog,
];
const runGuards: Formula[] = [spec.INV_SESSION_kept, spec.INV_BUSY_clears];
// Round 2 (2026-11-26): the catalog's INV_ASK and CLICK_DROPPED, and the per-state seam snapshot.
const round2: Formula[] = [spec.INV_ASK, spec.CLICK_DROPPED, spec.SEAMS_recorded];
// X4 save fence (qa-test-explore): the two save checks.
const saveChecks: Formula[] = [spec.INV_SAVED_CLEAN, spec.INV_SAVE_ROUNDTRIP];
const generators: ActionGenerator<ActionTemplate>[] = [
  spec.explore,
  spec.burstRepeat,
  spec.recoverFromError,
  spec.waitWhileBusy,
  spec.waitForUndo,
  spec.escapeStuck,
  spec.backFromHome,
  spec.saveAsInRunFolder,
  spec.leaveSaveDialog,
];

export const checked = [topOfTarget, topOfBurst, safetyRule].length + modelRules.length + productOracles.length + runGuards.length + round2.length + saveChecks.length + generators.length;
