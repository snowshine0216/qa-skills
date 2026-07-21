// Orchestrator-run resumability state (Batch 4 extraction from run-eval-orchestrator.mjs).
//
// Persists {signature, runId, startedAt, dispatchTimes, caseDefs} so a re-invocation with the
// same case filter/cases-path/results-root resumes the same run instead of re-dispatching
// already-settled cases. The signature check means an unrelated invocation never adopts a
// stale state file.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

async function readOptionalJson(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

export function buildStateSignature({ caseFilter = null, casesPath = null, resultsRoot }) {
  return JSON.stringify({
    caseFilter,
    casesPath,
    resultsRoot,
  })
}

export async function loadOrchestratorState(statePath, signature) {
  const state = await readOptionalJson(statePath)
  if (!state) return null
  return state.signature === signature ? state : null
}

export async function persistOrchestratorState(statePath, state) {
  await mkdir(dirname(statePath), { recursive: true })
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
}

export async function clearOrchestratorState(statePath) {
  await rm(statePath, { force: true }).catch(() => {})
}
