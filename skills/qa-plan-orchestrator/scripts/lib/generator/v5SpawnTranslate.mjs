// I/O: translate a recorded v5 next into a production SPAWN_MANIFEST envelope.
import { appendFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { completeAction, dispatchNext } from '../../../benchmarks/dynamic-template-v5/lib/armExecution.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'
import { agentNameForPhase } from '../spawn/agentNames.mjs'
import { prependCoveringBrief } from '../clarification/coveringBriefIo.mjs'
import { applyChangeImpactComplete, prependMintBrief } from './changeImpactWrap.mjs'
import { verifySpineCoverageReceipt } from '../spineEvidence/spineCoverageReceipt.mjs'
import { assertCurrentPlanSpineCoverage } from '../spineEvidence/planSpineCoverageIo.mjs'
import { appendOutlineContract, enforceV5OutlineLock } from './v5OutlineLock.mjs'
import { appendFanOutContract, ensureOutlineParts, stitchV5Draft } from './v5OutlineFanOut.mjs'

const liveOptions = (requiredFamilies) => ({ requiredFamilies, skipReportRefresh: true })

async function assertStrictSpineAuthority(runDir) {
  const task = await readJson(join(runDir, 'task.json'), {})
  if (task.spine_coverage_contract_version !== 1) return false
  const receipt = await readJson(join(runDir, 'context', 'spine_coverage_receipt.json'), null)
  const checked = await verifySpineCoverageReceipt({ receipt, packetRoot: runDir, expectedFeatureId: task.feature_id })
  if (!checked.ok) throw new Error(`SPINE_COVERAGE_STALE: ${checked.failures.join('; ')}`)
  return true
}

async function appendMappingRequirement(runDir, pending) {
  if (!['draft', 'refactor'].includes(pending?.action) || !pending?.prompt_path) return
  const current = await readFile(pending.prompt_path, 'utf8')
  if (current.includes('Strict spine output contract:')) return
  await appendFile(pending.prompt_path, `\n\nStrict spine output contract:\nWrite ${join(runDir, 'spine_mapping.json')} as a JSON object whose exact executable spine row IDs map to exact scenario titles or nonempty unique title arrays in the Markdown output. When bindings.execution_projection is present, map executable rows only; excluded/equivalent/technical rows remain audited in the reviewed projection and reuse direct executable targets. Every all-of witness must prove wholly within one listed live scenario, every listed target must contribute a complete witness, and all retained required coordinates/source targets must prove. Never use titles, Iterates, source/evidence annotations, OOS explanations, or API-only assertions as UI proof. Preserve supporting-context as already-not-required harness evidence without UI mapping. Keep all source-reviewed planned_technical_checks in exactly one marked JSON block after the Source Traceability Audit table; mirror every declaration and UI trigger exactly, and never claim planned checks were executed. Use the reviewed product contracts, preserve raw spine IDs and separate footer authoring chips/private whole-filter copy edit-save-reopen/source independence. Without projection retain the legacy exact-title string contract.\n`, 'utf8')
}

export async function dispatchV5Spawn({ runDir, phaseId, requiredFamilies }) {
  const strict = await assertStrictSpineAuthority(runDir)
  const pending = await dispatchNext(runDir, liveOptions(requiredFamilies))
  if (pending?.action === 'complete' || !pending?.prompt_path) return pending
  await prependMintBrief(runDir, pending)
  await prependCoveringBrief(runDir, pending)
  if (strict) await appendMappingRequirement(runDir, pending)
  await appendOutlineContract(runDir, pending)
  if (pending.action === 'draft') await appendFanOutContract(runDir, pending, await ensureOutlineParts({ runDir }))
  const prompt = await readFile(pending.prompt_path, 'utf8')
  return runSingleAgent(pending.action, prompt, pending.output_path, {
    phaseId,
    runDir,
    agentName: agentNameForPhase(phaseId),
  })
}

export async function completeV5Action({ runDir, action, requiredFamilies }) {
  await stitchV5Draft({ runDir, action })
  await enforceV5OutlineLock({ runDir, action })
  const strict = await assertStrictSpineAuthority(runDir)
  if (strict && ['draft', 'refactor'].includes(action)) {
    const task = await readJson(join(runDir, 'task.json'), {})
    await assertCurrentPlanSpineCoverage({ runDir, planPath: task.pending_action?.output_path })
  }
  const recordedNext = await completeAction(runDir, action, liveOptions(requiredFamilies))
  const liveNext = await applyChangeImpactComplete({ runDir, action, requiredFamilies })
  return liveNext ?? recordedNext
}
