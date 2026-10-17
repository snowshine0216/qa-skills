import { loadPhaseSpineProjectionInputs } from '../spineEvidence/spineProjectionIo.mjs'
import { buildProjectedChangeSourceContext } from '../changeImpact/projectedSourceContext.mjs'
import { buildProjectedChangeCoverage } from '../changeImpact/projectedChangeCoverage.mjs'
import { deriveProjectedSuggestions } from './projectedSuggestions.mjs'
// I/O: insert Automation suggestions on live v5 plans after CIF rewrite.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, readJson, readJsonOrFailure, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { generatorVisibleTraceabilityRows } from '../changeImpact/githubTraceability.mjs'
import { parseFindings } from '../changeImpact/parseFindings.mjs'
import { orderPatchNames, rawDiffDirName } from '../evidence/rawDiffLedger.mjs'
import { mintE2eRows } from './mintE2eRows.mjs'
import { mintUnitRows } from './mintUnitRows.mjs'
import {
  insertAutomationSuggestionsSection,
  renderAutomationSuggestions,
} from './renderAutomationSuggestions.mjs'

const PLAN_NAMES = Object.freeze(['qa_plan_final.md', 'qa_plan_refactored.md'])

function changeIdFromPatchName(name) {
  return name.replace(/\.part\d+\.patch$/, '').replace(/\.patch$/, '')
}

async function loadPatches(runDir, featureId) {
  const dir = join(runDir, 'context', rawDiffDirName(featureId))
  let names = []
  try {
    names = orderPatchNames(await readdir(dir))
  } catch (err) {
    if (err && err.code === 'ENOENT') return {}
    throw err
  }
  const grouped = new Map()
  for (const name of names) {
    const changeId = changeIdFromPatchName(name)
    grouped.set(changeId, [...(grouped.get(changeId) ?? []), name])
  }
  const patches = {}
  for (const [changeId, parts] of grouped) {
    const texts = await Promise.all(parts.map((part) => readFile(join(dir, part), 'utf8')))
    patches[changeId] = texts.join('')
  }
  return patches
}

export async function loadAutomationInputs(runDir) {
  const task = await readJson(join(runDir, 'task.json'), {})
  const run = await readJson(join(runDir, 'run.json'), {})
  const featureId = task.feature_id || run.feature_id
  const spineEvidence = await loadPhaseSpineProjectionInputs({ runDir, featureId, task })
  if (spineEvidence?.checkedProjection.mode === 'projected') {
    const sourceContext = buildProjectedChangeSourceContext({ verifiedInputs: spineEvidence })
    if (!sourceContext.ok) throw new Error(`CHANGE_IMPACT_PROJECTION_INVALID: ${sourceContext.failures.join('; ')}`)
    return { sourceContext, spineEvidence }
  }
  const [traceText, githubDiffText, spine, patchesByChangeId] = await Promise.all([
    readFile(join(runDir, 'context', `github_traceability_${featureId}.md`), 'utf8').catch(() => ''),
    readFile(join(runDir, 'context', `github_diff_${featureId}.md`), 'utf8').catch(() => ''),
    readJsonOrFailure(join(runDir, 'coverage_spine.json'), {}).then((result) => (
      result.value && typeof result.value === 'object' && !Array.isArray(result.value)
        ? result.value
        : {}
    )),
    loadPatches(runDir, featureId),
  ])
  return {
    rows: generatorVisibleTraceabilityRows(traceText),
    spine,
    githubDiffText,
    patchesByChangeId,
  }
}

export function renderAutomationForPlan(planText, inputs) {
  if (inputs.sourceContext) {
    const changeCoverage = buildProjectedChangeCoverage({ ...inputs, planText, mapping: inputs.spineEvidence.mapping })
    return renderAutomationSuggestions(deriveProjectedSuggestions({ changeCoverage, sourceContext: inputs.sourceContext }))
  }
  return renderAutomationSuggestions({
    unitRows: mintUnitRows(inputs.rows, {
      patchesByChangeId: inputs.patchesByChangeId,
      githubDiffText: inputs.githubDiffText,
    }),
    e2eRows: mintE2eRows(inputs.rows, {
      spine: inputs.spine,
      cifFindings: parseFindings(planText).rows,
    }),
  })
}

export async function rewriteAutomationPlans(runDir) {
  const inputs = await loadAutomationInputs(runDir)
  await Promise.all(PLAN_NAMES.map(async (name) => {
    const path = join(runDir, name)
    if (!(await fileExists(path))) return
    const current = await readFile(path, 'utf8')
    await writeFileAtomic(path, insertAutomationSuggestionsSection(current, renderAutomationForPlan(current, inputs)))
  }))
}
