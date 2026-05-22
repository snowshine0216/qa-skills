// Pure-ish: run.json read/merge/write transitions. OQ-6 in plan §0 — re-validation
// happens upstream of this module; we just track work-completion state.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function initRunJson(paths, existing) {
  return {
    schema_version: 1,
    issue_key: paths.issueKey,
    started_at: new Date().toISOString(),
    phases: { phase0: 'complete', phase1: 'pending', phase2: 'pending' },
    inputs: {
      plan_path: paths.planPath,
      defects_path: paths.defectsPath,
      ledger_path: paths.ledgerPath,
    },
    existing_patterns: [...existing.patternIds],
    resume_from: null,
  }
}

export function readRunJson(runDir) {
  return JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
}

export function writeRunJson(runDir, state) {
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(state, null, 2))
}

export function markPhase(runDir, phase, value) {
  const state = readRunJson(runDir)
  const next = { ...state, phases: { ...state.phases, [phase]: value } }
  writeRunJson(runDir, next)
}
