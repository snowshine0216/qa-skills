// I/O: bind a requested-only Dynamic-template-v5 snapshot into an existing
// production runDir. Recorded prepareExperiment does the copy; omitted
// recorded args stay the BCIN-8194 six-family experiment tree.
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { prepareExperiment } from '../../../benchmarks/dynamic-template-v5/lib/preparation.mjs'
import { loadState } from '../workflowState/runStateIO.mjs'
import { requestedSnapshotFamilies } from './requestedSnapshotFamilies.mjs'

async function exists(path) {
  try { await access(path); return true } catch { return false }
}

export async function prepareLiveSnapshot({ featureId, runDir }) {
  if (await exists(join(runDir, 'source_snapshot.json'))) {
    return { skipped: true, run_dir: runDir }
  }
  const state = await loadState(featureId, runDir)
  return prepareExperiment({
    existingRunDir: runDir,
    sourceRunDir: runDir,
    featureId,
    requiredFamilies: requestedSnapshotFamilies(state.task),
    trialId: state.run?.run_key || 'live',
  })
}
