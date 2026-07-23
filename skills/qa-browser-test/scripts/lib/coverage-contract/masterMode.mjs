// Pure: master-mode selection (ADR 0024 decision 4 / plan D4). Authoring is the
// deterministic default when the scenario declares a browser authoring row; otherwise
// its available browser consumption mode is master. A run-local per-source policy
// override wins with a persisted reason. "Master" applies to mode only — every browser
// Surface coordinate in that mode receives exhaustive Iterates: coverage.
import { BROWSER_PLATFORMS, platformOf } from '../test-plan/matrixExpansion.mjs'

export function selectMasterMode(scenario, policy = {}) {
  const override = policy?.overrides?.[scenario?.id]
  if (override) return { mode: override.mode, reason: override.reason }

  const matrix = scenario?.matrix || []
  const browserRows = matrix.filter((row) => BROWSER_PLATFORMS.has(platformOf(row.surface)))
  if (browserRows.length === 0) {
    return { mode: null, reason: 'no browser matrix rows declared' }
  }

  const hasAuthoring = browserRows.some((row) => row.mode === 'authoring')
  if (hasAuthoring) return { mode: 'authoring', reason: 'declared authoring' }

  return { mode: browserRows[0].mode, reason: 'available browser consumption mode' }
}

// Task 7 (coverage-contract v3): the execution contract already RECORDS the
// evidence-selected master coordinate PER CAMPAIGN (surface + mode + the
// producer's selection_reason, with rejected coordinates alongside) —
// consumption reads it verbatim and never re-derives a mode-global master.
export function selectContractMaster(campaign) {
  const master = campaign?.master ?? {}
  return { surface: master.surface ?? null, mode: master.mode ?? null, reason: master.selection_reason ?? null }
}
