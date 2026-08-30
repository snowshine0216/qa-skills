import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  validateExecutableSteps,
  validateNoDraftUsageSection,
} from '../../../scripts/lib/reviewContracts/executableStepsContract.mjs'
import { renderCoverageBrief, validateCoverageBrief } from './analysisContract.mjs'
import { validateDynamicPlan } from './planContract.mjs'

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
const writeJson = (path, value) => writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')

function extraDraftGaps(outputText) {
  return [
    ...validateExecutableSteps(outputText).failures,
    ...validateNoDraftUsageSection(outputText).failures,
  ]
}

async function promoteAnalysis(runDir, outputText, requiredFamilies) {
  const parsed = JSON.parse(outputText)
  const snapshot = await readJson(join(runDir, 'source_snapshot.json')).catch(() => ({}))
  const validation = validateCoverageBrief(parsed, {
    expectedFeatureId: snapshot.feature_id || 'BCIN-8194',
    requiredFamilies,
  })
  if (!validation.ok) throw new Error(`invalid coverage brief: ${validation.errors.join('; ')}`)
  await writeFile(join(runDir, 'coverage_brief.md'), renderCoverageBrief(validation.brief), 'utf8')
  return { coverageValidation: validation, statePatch: {} }
}

async function validatePlanOutput(runDir, outputText, run, action, requiredFamilies) {
  const brief = await readJson(join(runDir, 'coverage_brief.json'))
  const snapshot = await readJson(join(runDir, 'source_snapshot.json')).catch(() => ({}))
  const recorded = validateDynamicPlan(outputText, {
    brief,
    requiredFamilies,
    templateSha256: run.experiment.template_sha256,
    featureId: snapshot.feature_id || 'BCIN-8194',
  })
  const blocking_gaps = [...new Set([...recorded.blocking_gaps, ...extraDraftGaps(outputText)])]
  const validation = {
    ...recorded,
    blocking_gaps,
    deterministic_quality: blocking_gaps.length === 0 ? 1 : 0,
  }
  await writeJson(join(runDir, 'plan_validation.json'), validation)
  if (action === 'refactor') await copyFile(join(runDir, 'qa_plan_refactored.md'), join(runDir, 'qa_plan_final.md'))
  return { planValidation: validation, statePatch: { validation } }
}

const reviewFindings = (text) => String(text).split('\n')
  .filter((line) => /^\s*(?:[-*]\s*)?BLOCKING_FINDING\b/i.test(line))
  .map((line) => line.trim())

export async function evaluateOutput(runDir, action, outputText, run, requiredFamilies) {
  if (action === 'analyze') return promoteAnalysis(runDir, outputText, requiredFamilies)
  if (action === 'draft' || action === 'refactor') {
    return validatePlanOutput(runDir, outputText, run, action, requiredFamilies)
  }
  return { statePatch: { review: { blocking_findings: reviewFindings(outputText) } } }
}

export function gateFor(action, evaluation) {
  if (action === 'analyze') {
    return { gate: 'coverage_brief_contract', verdict: evaluation.coverageValidation.ok ? 'pass' : 'fail', violations: evaluation.coverageValidation.errors }
  }
  if (action === 'draft' || action === 'refactor') {
    const gaps = evaluation.planValidation.blocking_gaps
    return { gate: 'dynamic_plan_contract', verdict: gaps.length === 0 ? 'pass' : 'fail', violations: gaps }
  }
  return { gate: 'conditional_review_findings', verdict: 'pass', violations: [] }
}
