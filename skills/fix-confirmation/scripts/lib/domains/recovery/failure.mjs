import { recoveryFailure } from '../../../../../../lib/q4-workflow/recovery/failure.mjs'
import { validateOperation } from '../../../../../../lib/q4-workflow/recovery/contract.mjs'
import { exportSuppliedInput } from './supplied.mjs'

export async function recoverUnsavedIntake(error, input, { clock, source, storeOperation = 'read' } = {}) {
  const exported = await exportSuppliedInput(input, { clock })
  if (!exported.export) return exported
  const failure = recoveryFailure(error, { storeOperation })
  const original = exported.export.snapshot
  const sources = source ? [...original.sources, { sourceId: source.sourceId ?? 'unspecified-external-source',
    kind: 'external', status: 'not-read', presence: 'unknown', asOf: null,
    coverage: 'External source not read because intake could not be made durable',
    omissions: ['External content, version and actual principal not verified'] }] : original.sources
  const snapshot = { ...original, sources, storeReceipt: failure.storeAccess ?? {
    sourceId: 'personal-evidence-store', status: 'failed', operation: storeOperation,
    presence: 'unknown', coverage: 'Initial persistence operation only' } }
  const bundle = { ...exported.export, snapshot }
  try { validateOperation({ apiVersion: input.apiVersion, permitted: true, bundle }) }
  catch (unsafe) { return recoveryFailure(unsafe) }
  return { ...failure, ...exported, export: bundle, exitCode: 3, error: failure.error,
    workId: bundle.id, attemptId: snapshot.attemptId ?? null, revisionId: null,
    lifecycle: snapshot.lifecycle, verdict: null, review: { state: 'pending' } }
}
