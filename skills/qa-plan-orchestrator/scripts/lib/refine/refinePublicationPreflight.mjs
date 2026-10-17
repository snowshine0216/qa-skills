import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { assertScenarioActionQuality } from '../final/assertScenarioActionQuality.mjs'
import { assertCurrentPlanSpineCoverage } from '../spineEvidence/planSpineCoverageIo.mjs'
import { restoreAcceptedSpineAuthority } from '../spineEvidence/spineCoverageAttempt.mjs'
import { rollbackRefineAuthorityTransaction } from './refineAuthorityTransaction.mjs'
import { assertReentryTree } from '../final/publishedPlanRecord.mjs'
import { loadPhaseSpineProjectionInputs } from '../spineEvidence/spineProjectionIo.mjs'
import { sha256 } from '../spineEvidence/spineCoverageReceipt.mjs'
import { canonical } from '../spineEvidence/spineProjectionSchema.mjs'
import { buildProjectedChangeSourceContext } from '../changeImpact/projectedSourceContext.mjs'
import { buildProjectedChangeCoverage } from '../changeImpact/projectedChangeCoverage.mjs'
import { liveChangeImpactGaps } from '../generator/livePlanContract.mjs'
import { liveAutomationGaps } from '../automationSuggestions/automationGaps.mjs'
import { parseFindings } from '../changeImpact/parseFindings.mjs'
import { parseAutomationSuggestions } from '../automationSuggestions/parseAutomationSuggestions.mjs'

async function checkedPublicationInputs(runDir, task, planText) {
  const input = await loadPhaseSpineProjectionInputs({ runDir, featureId: task.feature_id, task })
  if (!input) return null
  const mappingBytes = await readFile(join(runDir, 'spine_mapping.json'), 'utf8')
  const proof = await assertCurrentPlanSpineCoverage({ runDir, planPath: join(runDir, 'qa_plan_final.md'), planText })
  if (proof.spine_receipt_sha256 !== sha256(input.receiptBytes) || proof.mapping_sha256 !== sha256(mappingBytes)
    || (input.checkedProjection.mode === 'projected' && canonical(input.mapping) !== canonical(JSON.parse(mappingBytes)))) {
    throw new Error('SPINE_GENERATION_CONFLICT: Refine publication receipt or mapping changed during verification')
  }
  return input
}

function assertProjectedSections(planText, task, input) {
  if (input?.checkedProjection.mode !== 'projected') return
  const required = !task.frozen_evidence && task.generator !== 'comprehensive'
  const cif = required || parseFindings(planText).present
  const automation = required || parseAutomationSuggestions(planText).present
  if (!cif && !automation) return
  const sourceContext = buildProjectedChangeSourceContext({ verifiedInputs: input })
  const changeCoverage = buildProjectedChangeCoverage({ sourceContext, spineEvidence: input, planText, mapping: input.mapping })
  const options = { sourceContext, changeCoverage }
  const failures = [
    ...(cif ? liveChangeImpactGaps(planText, input.spine.platform_matrix, options) : []),
    ...(automation ? liveAutomationGaps(planText, options) : []),
  ]
  if (failures.length) throw new Error(`REFINE_DERIVED_SECTION_INVALID: ${failures.join('; ')}`)
}

async function runPreflight({ runDir, plannedCommit, task }) {
  assertScenarioActionQuality(plannedCommit)
  // #966: the shared layer-tree check (outline when the run has one, canonical layers otherwise).
  await assertReentryTree({ runDir, task, content: plannedCommit })
  const input = await checkedPublicationInputs(runDir, task, plannedCommit)
  assertProjectedSections(plannedCommit, task, input)
}

export async function assertRefinePublicationReady({ runDir, plannedCommit, task, spineTransaction }) {
  try {
    await runPreflight({ runDir, plannedCommit, task })
  } catch (error) {
    const restored = await rollbackRefineAuthorityTransaction(runDir)
    if (!restored && spineTransaction) {
      await restoreAcceptedSpineAuthority(runDir, spineTransaction.priorAuthority)
      await writeFile(join(runDir, 'context', 'spine_coverage_receipt.json'), spineTransaction.priorReceipt)
    }
    throw error
  }
}
