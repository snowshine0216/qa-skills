// lib/strategy-test/runStateStore.mjs
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from './costRecordingCli.mjs'

export const STATUSES = Object.freeze({
  ACTIVE: 'active',
  FINALIZED: 'finalized',
  FINALIZED_WITH_CONFLICTS: 'finalized_with_conflicts',
  FINALIZE_FAILED: 'finalize_failed',
})

const STATE_FILE = 'run_state.json'

export function emptyCheckpoint() {
  return {
    preexisting_modified_files: null,
    prewrite_doc_file_hashes: {},
    planned_doc_file_hashes: {},
    applied_doc_files: [],
    already_promoted: [],
    staged_doc_files: [],
    closed_stages: [],
  }
}

export async function seedRunState(runDir, { runId }) {
  const state = {
    run_id: runId,
    status: STATUSES.ACTIVE,
    finalize_checkpoint: emptyCheckpoint(),
  }
  await writeJsonAtomic(join(runDir, STATE_FILE), state)
  return state
}

export async function readRunState(runDir) {
  let raw
  try {
    raw = await readFile(join(runDir, STATE_FILE), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return { ok: false, code: 'RUN_NOT_ACTIVE' }
    return { ok: false, code: 'RUN_STATE_CORRUPT' }
  }
  try {
    return { ok: true, state: JSON.parse(raw) }
  } catch {
    return { ok: false, code: 'RUN_STATE_CORRUPT' }
  }
}

export async function writeRunState(runDir, state) {
  await writeJsonAtomic(join(runDir, STATE_FILE), state)
}

export function updateCheckpoint(state, patch) {
  return {
    ...state,
    finalize_checkpoint: { ...state.finalize_checkpoint, ...patch },
  }
}

export function appendClosedStage(state, stageName) {
  const current = state.finalize_checkpoint.closed_stages
  if (current.includes(stageName)) return state
  return updateCheckpoint(state, { closed_stages: [...current, stageName] })
}

export async function hashFile(absPath) {
  let content
  try { content = await readFile(absPath) } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  return createHash('sha256').update(content).digest('hex')
}

export function hashString(text) {
  return createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex')
}
