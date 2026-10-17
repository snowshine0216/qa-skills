import { buildProjectedChangeSourceContext } from '../changeImpact/projectedSourceContext.mjs'
import { buildProjectedChangeCoverage } from '../changeImpact/projectedChangeCoverage.mjs'
import { loadPhaseSpineProjectionInputs } from '../spineEvidence/spineProjectionIo.mjs'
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
  const spineEvidence = await loadPhaseSpineProjectionInputs({ runDir, featureId, task })
  const spine = spineEvidence?.spine ?? await readJson(join(runDir, 'coverage_spine.json'), {})
  const platformMatrix = Array.isArray(spine.platform_matrix) ? spine.platform_matrix : []
  const sourceContext = spineEvidence?.checkedProjection.mode === 'projected' ? buildProjectedChangeSourceContext({ verifiedInputs: spineEvidence }) : null
  if (sourceContext && !sourceContext.ok) throw new Error(`CHANGE_IMPACT_PROJECTION_INVALID: ${sourceContext.failures.join('; ')}`)
  const atoms = sourceContext?.atoms ?? mintFindings(generatorVisibleTraceabilityRows(traceText), platformMatrix)

  return { featureId, platformMatrix, atoms, spine, spineEvidence, sourceContext }
}

export async function prependMintBrief(runDir, pending) {
  if (!MINT_ACTIONS.has(pending?.action) || !pending?.prompt_path) return pending
  const { atoms, sourceContext } = await loadMintInputs(runDir)
  const brief = renderMintBrief(atoms, { sourceContext })
  await writeFileAtomic(join(runDir, 'change_impact_mint_brief.md'), brief)
  const recorded = await readFile(pending.prompt_path, 'utf8')
  await writeFileAtomic(pending.prompt_path, `${brief.trim()}\n\n${recorded}`)
  return pending
}

async function rewritePlans(runDir, inputs) {
  await Promise.all(PLAN_NAMES.map(async (name) => {
    const path = join(runDir, name)
    if (!(await fileExists(path))) return
    const current = await readFile(path, 'utf8')
    const changeCoverage = inputs.sourceContext ? buildProjectedChangeCoverage({ ...inputs, planText: current, mapping: inputs.spineEvidence.mapping }) : null
    const section = renderFindings(scoreFindings(inputs.atoms, current, changeCoverage ? { changeCoverage } : {}))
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
  await writeJsonAtomic(join(runDir, 'plan_validation.json'), live)
  await writeJsonAtomic(taskPath, { ...task, dynamic_state })
  return nextAction(dynamic_state)
}

export async function applyChangeImpactComplete({ runDir, action, requiredFamilies }) {
  if (!MINT_ACTIONS.has(action)) return null
  const inputs = await loadMintInputs(runDir)
  const { platformMatrix, spine, spineEvidence } = inputs
  try {
    await rewritePlans(runDir, inputs)
    await rewriteAutomationPlans(runDir)
  } catch (error) {
    if (!/^(?:CHANGE_IMPACT_PROJECTION_INVALID|AUTOMATION_PROVENANCE_INVALID):/.test(error.message)) throw error
  }
  return persistLiveGaps(runDir, requiredFamilies, { platformMatrix, spine, spineEvidence })
}
