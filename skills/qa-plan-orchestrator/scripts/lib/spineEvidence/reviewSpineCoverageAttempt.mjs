import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { prepareSpineCoverageReceipt } from './prepareSpineCoverageReceipt.mjs'
import {
  promoteSpineCoverageAttempt,
  redispatchSpineCoverageAttempt,
  restoreAcceptedSpineAuthority,
  spineCoverageBindingsAttemptPath,
  stageSpineCoverageAttempt,
  stageSpineCoverageBindingsAttempt,
} from './spineCoverageAttempt.mjs'

export async function reviewSpineCoverageAttempt({
  featureId, runDir, spine, bindings, acceptedAuthority, strict, beforeReview,
}) {
  let attemptPath
  try {
    attemptPath = await stageSpineCoverageAttempt(runDir, spine)
    if (strict) await stageSpineCoverageBindingsAttempt(runDir, bindings)
  } finally {
    await restoreAcceptedSpineAuthority(runDir, acceptedAuthority)
  }
  const receipt = strict ? await prepareSpineCoverageReceipt({
    featureId, runDir, spinePath: attemptPath, receiptSpinePath: join(runDir, 'coverage_spine.json'),
    bindingsPath: spineCoverageBindingsAttemptPath(runDir),
    receiptBindingsPath: join(runDir, 'context', 'spine_obligation_bindings.json'),
    beforeReview,
    redispatchResolver: ({ reviewPath }) => redispatchSpineCoverageAttempt({ featureId, runDir, reviewPath }),
  }) : null
  if (receipt?.status === 'accepted' || !strict) await promoteSpineCoverageAttempt(runDir)
  if (receipt) await writeJsonAtomic(join(runDir, 'context', 'spine_coverage_receipt.json'), receipt)
  return receipt
}
