// Type-level check, run by check.sh (never loaded by Bombadil): spec.ts exports every model rule, product oracle
// and action generator that T3.2 names. A missing or mistyped export fails `tsc --noEmit`.
import type { Formula } from "@antithesishq/bombadil";
import type { ActionGenerator } from "@antithesishq/bombadil/actions";
import type { ActionTemplate } from "@antithesishq/bombadil/browser";
import * as spec from "./spec.ts";

const modelRules: Formula[] = [spec.INV_GONE_STAYS_GONE, spec.INV_RFR_RESETS_UNDO, spec.INV_GRID_IN_REPORT];
const productOracles: Formula[] = [
  spec.INV_STALE_GRID,
  spec.INV_PANELS_STAY,
  spec.INV_LOAD_spinnerClears,
  spec.INV_ERR_noServerErrorDialog,
];
const runGuards: Formula[] = [spec.INV_SESSION_kept, spec.INV_BUSY_clears];
const generators: ActionGenerator<ActionTemplate>[] = [
  spec.explore,
  spec.burstRepeat,
  spec.recoverFromError,
  spec.waitWhileBusy,
  spec.escapeStuck,
];

export const checked = modelRules.length + productOracles.length + runGuards.length + generators.length;
