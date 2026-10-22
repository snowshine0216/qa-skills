import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { captureExecutionFinding } from './lifecycle.mjs'
import { readExecutionFindings, assertReadableFindingCategories } from './storage.mjs'
import { findingsForUnit, findingsPauseUnit } from './resume.mjs'
import { confinedPath } from './validation.mjs'

const hash = (value) => createHash('sha256').update(value).digest('hex')
const unknown = 'Unavailable — not present in the historical artifact.'
const errorText = (result) => (result.errors ?? []).map((row) =>
  typeof row === 'string' ? row : row.message ?? row.detail).filter(Boolean).join('\n')
function reconstructedFinding({ scenario, result, sourcePath, digest, now, mode }) {
  const observationTime = result.errors?.find((row) => row.captured_at)?.captured_at ?? result.completed_at ?? unknown
  const name = scenario.title ?? unknown
  const actual = errorText(result) || (result.observations ?? []).filter((row) => typeof row === 'string').join('\n') || unknown
  return { category: 'issue', record_id: `reconstructed-${hash(sourcePath).slice(0, 24)}`,
    observation_id: `reconstructed-${digest}`, observed_at: observationTime,
    title: `${name}: historical ${result.status} observation`, context: { unit_id: scenario.id, mode },
    affected_cases: [{ id: scenario.id, name }], steps: [], actual,
    observation: `Reconstructed from the historical executor artifact; the recorded status was ${result.status}. ${actual}`,
    current_state: 'Unavailable — historical artifact does not establish current browser or object state.',
    next_action: `Before resuming ${name}, inspect the current browser, confirm the actual URL and account, and record the observed state and exact next action.`,
    limitations: 'Historical reconstruction is partial and grants no execution credit. No URL, account or attempted steps were inferred from the plan or configured defaults.',
    provenance: { kind: 'reconstructed', source_path: sourcePath, source_sha256: digest,
      observation_time: observationTime, reconstructed_at: now } }
}
async function reconstructUnit(runDir, scenario, now, mode) {
  const sourcePath = `scenarios/${scenario.id}/result.json`
  let bytes
  try { bytes = await readFile(confinedPath(runDir, sourcePath)) }
  catch (error) { if (error.code === 'ENOENT') return; throw error }
  const result = JSON.parse(bytes)
  if (!['fail', 'error', 'blocked'].includes(result.status)) return
  const finding = reconstructedFinding({ scenario, result, sourcePath, digest: hash(bytes), now, mode })
  await captureExecutionFinding({ runDir, finding, now })
}
// Only the current normal execution candidates are considered; this is no history sweep.
export async function reconstructExecutionHandoff({ runDir, scenarios, mode = 'normal', now = new Date().toISOString() }) {
  const existing = readExecutionFindings(runDir)
  assertReadableFindingCategories(existing, 'issue')
  for (const scenario of scenarios) {
    if (!findingsPauseUnit(existing, scenario.id)
      && !findingsForUnit(existing, scenario.id).length) await reconstructUnit(runDir, scenario, now, mode)
  }
}
