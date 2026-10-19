import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { assertPreparationRun, captureInputs } from './planSync/inputs.mjs'
import { loadContract } from './planSync/contract.mjs'
import { loadAdoption } from './planSync/adoption.mjs'
import { prepareCandidate } from './planSync/candidate.mjs'
import { publishCandidate } from './planSync/publication.mjs'
import { safeDiagnostic } from './planSync/diagnostics.mjs'

// Preparation only. No stage, dispatcher, browser, authentication or object creator
// is reachable here. Credentials are explicit ephemeral validation context only.
export async function syncPlan(runDir, { dryRun = false, adoptionPath = null, requireLibraryPool = false,
  planAccess, runtimeConfig, _publicationHooks = {} } = {}) {
  let tempDir = null
  try {
    const root = resolve(runDir)
    const task = await assertPreparationRun(root)
    const captured = await captureInputs(root)
    const current = await loadContract(root)
    const adoption = await loadAdoption(adoptionPath, current.manifest, captured)
    tempDir = await mkdtemp(join(tmpdir(), 'qbt-plan-sync-'))
    const candidate = await prepareCandidate(root, tempDir, { current, task, adoption, captured,
      options: { requireLibraryPool, planAccess, runtimeConfig } })
    const result = { status: dryRun ? 'valid' : candidate.changed ? 'synchronized' : 'unchanged',
      run_path: root, manifest_hash: candidate.contract.manifest.content_hash, snapshot_sha256: candidate.snapshot.sha256,
      counts: candidate.counts, diagnostic_codes: [] }
    if (dryRun || !candidate.changed) return result
    return { ...result, ...await publishCandidate(root, candidate, _publicationHooks) }
  } catch (error) {
    const diagnostic = safeDiagnostic(error)
    throw Object.assign(new Error(diagnostic.code), diagnostic)
  } finally {
    if (tempDir) await rm(tempDir, { recursive: true, force: true })
  }
}
