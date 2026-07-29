// Pure-ish: run.json read/merge/write transitions. OQ-6 in plan §0 — re-validation
// happens upstream of this module; we just track work-completion state.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseJsonNamed } from '../../../../lib/json-io.mjs'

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

// Deliberately THROWS — a resume that cannot read its own manifest has nothing
// to resume from, and a swallowed read would continue against invented state.
// parseJsonNamed rather than JSON.parse only so that it throws with the path,
// the byte count and empty-vs-truncated attached: this is the last frame that
// still knows which file it was, and a bare `Unexpected end of JSON input` from
// here names no run directory at all.
export function readRunJson(runDir) {
  const path = join(runDir, 'run.json')
  return parseJsonNamed(readFileSync(path, 'utf8'), path)
}

export function writeRunJson(runDir, state) {
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(state, null, 2))
}

export function markPhase(runDir, phase, value) {
  const state = readRunJson(runDir)
  const next = { ...state, phases: { ...state.phases, [phase]: value } }
  writeRunJson(runDir, next)
}
