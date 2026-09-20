// I/O: mint-brief prepend and post-complete Change-impact insert on live v5.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, readJson, writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { nextAction } from '../../../benchmarks/dynamic-template-v5/lib/workflow.mjs'
import { generatorVisibleTraceabilityRows } from '../changeImpact/githubTraceability.mjs'
import { renderMintBrief } from '../changeImpact/mintBrief.mjs'
import { mintFindings } from '../changeImpact/mintFindings.mjs'
import { insertChangeImpactSection, renderFindings } from '../changeImpact/renderFindings.mjs'
import { scoreFindings } from '../changeImpact/scoreFindings.mjs'
import { rewriteAutomationPlans } from '../automationSuggestions/rewritePlans.mjs'
import { livePlanContract } from './livePlanContract.mjs'

const PLAN_NAMES = Object.freeze(['qa_plan_final.md', 'qa_plan_refactored.md'])
const MINT_ACTIONS = new Set(['draft', 'refactor'])

export async function loadMintInputs(runDir) {
  const task = await readJson(join(runDir, 'task.json'), {})
  const run = await readJson(join(runDir, 'run.json'), {})
  const featureId = task.feature_id || run.feature_id
  const traceText = await readFile(join(runDir, 'context', `github_traceability_${featureId}.md`), 'utf8').catch(() => '')
  const spine = await readJson(join(runDir, 'coverage_spine.json'), {})
  const platformMatrix = Array.isArray(spine.platform_matrix) ? spine.platform_matrix : []
  const atoms = mintFindings(generatorVisibleTraceabilityRows(traceText), platformMatrix)
  const strict = task.spine_coverage_contract_version === 1
  const spineEvidence = strict ? {
    mapping: await readJson(join(runDir, 'spine_mapping.json'), {}),
    obligationLedger: await readJson(join(runDir, 'context', 'spine_source_obligations.json'), {}),
    bindings: await readJson(join(runDir, 'context', 'spine_obligation_bindings.json'), {}),
    receipt: await readJson(join(runDir, 'context', 'spine_coverage_receipt.json'), {}),
  } : null
  return { featureId, platformMatrix, atoms, spine, spineEvidence }
}

export async function prependMintBrief(runDir, pending) {
  if (!MINT_ACTIONS.has(pending?.action) || !pending?.prompt_path) return pending
  const { atoms } = await loadMintInputs(runDir)
  const brief = renderMintBrief(atoms)
  await writeFileAtomic(join(runDir, 'change_impact_mint_brief.md'), brief)
  const recorded = await readFile(pending.prompt_path, 'utf8')
  await writeFileAtomic(pending.prompt_path, `${brief.trim()}\n\n${recorded}`)
  return pending
}

async function rewritePlans(runDir, atoms) {
  await Promise.all(PLAN_NAMES.map(async (name) => {
    const path = join(runDir, name)
    if (!(await fileExists(path))) return
    const current = await readFile(path, 'utf8')
    const section = renderFindings(scoreFindings(atoms, current))
    await writeFileAtomic(path, insertChangeImpactSection(current, section))
  }))
}

async function persistLiveGaps(runDir, requiredFamilies, liveOptions) {
  const taskPath = join(runDir, 'task.json')
  const [task, run, brief] = await Promise.all([
    readJson(taskPath),
    readJson(join(runDir, 'run.json')),
    readJson(join(runDir, 'coverage_brief.json'), {}),
  ])
  const planFile = (await fileExists(join(runDir, 'qa_plan_final.md')))
    ? 'qa_plan_final.md'
    : 'qa_plan_refactored.md'
  const planText = await readFile(join(runDir, planFile), 'utf8')
  const live = livePlanContract(planText, {
    brief,
    requiredFamilies,
    templateSha256: run.experiment?.template_sha256 ?? null,
    featureId: task.feature_id || run.feature_id,
  }, liveOptions)
  const dynamic_state = { ...task.dynamic_state, validation: live }
  await writeJsonAtomic(taskPath, { ...task, dynamic_state })
  return nextAction(dynamic_state)
}

export async function applyChangeImpactComplete({ runDir, action, requiredFamilies }) {
  if (!MINT_ACTIONS.has(action)) return null
  const { atoms, platformMatrix, spine, spineEvidence } = await loadMintInputs(runDir)
  await rewritePlans(runDir, atoms)
  await rewriteAutomationPlans(runDir)
  return persistLiveGaps(runDir, requiredFamilies, { platformMatrix, spine, spineEvidence })
}
