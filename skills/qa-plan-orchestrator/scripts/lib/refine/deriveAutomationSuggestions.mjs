// PURE: replace ## Automation suggestions from current generator-visible GitHub.
// Frozen-bound and leftover comprehensive Refine skip; live simplified (including
// omitted generator) re-mints and re-inserts. I/O lives in deriveAutomationSuggestionsForRun.
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { loadAutomationInputs, renderAutomationForPlan } from '../automationSuggestions/rewritePlans.mjs'
import { insertAutomationSuggestionsSection } from '../automationSuggestions/renderAutomationSuggestions.mjs'
import { generatorVisibleTraceabilityRows } from '../changeImpact/githubTraceability.mjs'

export function deriveAutomationSuggestions({
  plan,
  traceabilityText,
  spine,
  githubDiffText,
  patchesByChangeId,
  frozenBound,
  generator,
  sourceContext,
  spineEvidence,
}) {
  if (frozenBound === true) return plan
  if (generator === 'comprehensive') return plan
  return insertAutomationSuggestionsSection(plan, renderAutomationForPlan(plan, {
    sourceContext, spineEvidence,
    rows: generatorVisibleTraceabilityRows(traceabilityText),
    spine: spine ?? {},
    githubDiffText: githubDiffText ?? '',
    patchesByChangeId: patchesByChangeId ?? {},
  }))
}

export async function deriveAutomationSuggestionsForRun({ plan, runDir }) {
  const task = await readJson(join(runDir, 'task.json'), {})
  if (task?.frozen_evidence === true) return plan
  if (task?.generator === 'comprehensive') return plan
  const inputs = await loadAutomationInputs(runDir)
  return insertAutomationSuggestionsSection(plan, renderAutomationForPlan(plan, inputs))
}
