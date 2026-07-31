// skills/qa-artifact-map/scripts/lib/runState.mjs
//
// Small JSON sidecar reader/writer for <output-folder>/.qa-artifact-map-run.json
// — tracks whether the narrative-dispatch phase is pending / manifest_emitted /
// complete (pattern: skills/qa-plan-gap-miner/scripts/lib/runManifestState.mjs).
// RUN_STATE_FILENAME's literal value must stay in lockstep with walk.mjs's own
// RUN_STATE_SIDECAR constant (walk.mjs hardcodes its own copy rather than
// importing this module, per Task 1's existing design — runState.test.mjs pins
// the literal so the two cannot silently drift apart).
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { parseJsonNamed, writeJsonAtomicSync } from '../../../../lib/json-io.mjs'

export const RUN_STATE_FILENAME = '.qa-artifact-map-run.json'

function runStatePath(outputFolderAbsPath) {
  return join(outputFolderAbsPath, RUN_STATE_FILENAME)
}

export function initRunState({ target, issueKey, inputDigest }) {
  return {
    schema_version: 2,
    issue_key: issueKey,
    target: target?.id ?? null,
    input_digest: inputDigest,
    started_at: new Date().toISOString(),
    phases: { narrative: 'pending' },
  }
}

export function readRunState(outputFolderAbsPath) {
  const path = runStatePath(outputFolderAbsPath)
  return parseJsonNamed(readFileSync(path, 'utf8'), path)
}

export function writeRunState(outputFolderAbsPath, state) {
  writeJsonAtomicSync(runStatePath(outputFolderAbsPath), state)
}

// I/O at edge: preserve state only for the same artifact snapshot. A changed
// digest or damaged legacy sidecar starts a fresh pending narrative phase.
export function ensureRunState({ outputFolderAbsPath, target, issueKey, inputDigest }) {
  if (existsSync(runStatePath(outputFolderAbsPath))) {
    try {
      const existing = readRunState(outputFolderAbsPath)
      if (existing.input_digest === inputDigest) return existing
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
      console.warn(`[run-state] ${error.message} — replacing damaged state`)
    }
  }
  const state = initRunState({ target, issueKey, inputDigest })
  writeRunState(outputFolderAbsPath, state)
  return state
}

export function markPhase(outputFolderAbsPath, phase, value) {
  const state = readRunState(outputFolderAbsPath)
  const next = { ...state, phases: { ...state.phases, [phase]: value } }
  writeRunState(outputFolderAbsPath, next)
  return next
}
