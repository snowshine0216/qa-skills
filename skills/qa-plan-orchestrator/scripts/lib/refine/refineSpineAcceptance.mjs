import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJson } from '../../../../../lib/json-io.mjs'
import { loadSpineCoverageBindingsAttempt, restoreAcceptedSpineAuthority } from '../spineEvidence/spineCoverageAttempt.mjs'
import { reviewSpineCoverageAttempt } from '../spineEvidence/reviewSpineCoverageAttempt.mjs'
import { obligationError, requiredConsumptionError, staleSpineOutcome } from './refineSpineOutcomes.mjs'
import { beginRefineAuthorityTransaction } from './refineAuthorityTransaction.mjs'

export function strictStaleError(reasons) {
  return obligationError(reasons.length ? reasons : ['refreshed spine was not accepted'])
}

async function acceptSpine({ spinePath, featureId, runDir, result, strict, authority, reviewAttemptFn, trackTransaction }) {
  if (!strict) {
    await writeJson(spinePath, result.spine)
    return { refreshed: true, status: 'refreshed' }
  }
  const bindings = await loadSpineCoverageBindingsAttempt(runDir)
  if (!bindings) throw strictStaleError(['refreshed spine is missing paired obligation bindings'])
  const receiptPath = join(runDir, 'context', 'spine_coverage_receipt.json')
  const priorReceipt = await readFile(receiptPath)
  let receipt
  try {
    receipt = await reviewAttemptFn({
      featureId, runDir, spine: result.spine, bindings,
      acceptedAuthority: authority, strict: true,
    })
  } catch (error) {
    await restoreAcceptedSpineAuthority(runDir, authority)
    await writeFile(receiptPath, priorReceipt)
    throw error
  }
  if (receipt?.status !== 'accepted') throw strictStaleError(['refreshed spine receipt is not accepted'])
  const spineTransaction = { priorAuthority: authority, priorReceipt }
  if (trackTransaction) {
    try {
      await beginRefineAuthorityTransaction(runDir, spineTransaction)
    } catch (error) {
      await restoreAcceptedSpineAuthority(runDir, authority)
      await writeFile(receiptPath, priorReceipt)
      throw error
    }
  }
  return {
    refreshed: true,
    status: 'refreshed',
    receipt,
    spineTransaction,
  }
}

export async function applyRefineSpineResult({
  spinePath, featureId, runDir, result, strict, authority,
  reviewAttemptFn = reviewSpineCoverageAttempt, trackTransaction = false,
}) {
  if (result.diagnostics.capabilityErrors.length > 0) {
    for (const error of result.diagnostics.capabilityErrors) {
      console.warn(`[refine] spine re-resolution rejected: dimension "${error.dimensionId}" cites ${error.token} but ${error.reason}`)
    }
    if (strict) throw strictStaleError(result.diagnostics.capabilityErrors.map((error) => error.reason))
    return staleSpineOutcome()
  }
  if (result.diagnostics.requiredConsumption) {
    throw requiredConsumptionError(featureId, result.diagnostics.requiredConsumption)
  }
  if ((result.diagnostics.obligationErrors ?? []).length > 0) {
    throw obligationError(result.diagnostics.obligationErrors)
  }
  for (const warning of result.diagnostics.warnings) console.warn(`[refine] ${warning}`)
  if (!result.ok) {
    for (const error of result.diagnostics.errors) console.warn(`[refine] spine re-resolution rejected: ${error}`)
    if (strict) throw strictStaleError(result.diagnostics.errors)
    return staleSpineOutcome()
  }
  return acceptSpine({ spinePath, featureId, runDir, result, strict, authority, reviewAttemptFn, trackTransaction })
}
