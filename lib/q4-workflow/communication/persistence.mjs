import { exportEvidence } from '../recovery/export.mjs'
import { recoveryFailure } from '../recovery/failure.mjs'
import { digestValue } from '../evidence/codec.mjs'

export function pendingAppend(append, failure) {
  const pending = exportEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, append })
  return pending.exitCode ? failure : { ...failure, export: pending.export, save: pending.save, capture: pending.capture }
}
export async function persistCommunication(append, { store } = {}) {
  try {
    if (!store?.append || !store?.read) throw new Error('MISSING_DEPENDENCY')
    const saved = await store.append(append)
    const readback = await store.read(append.id, { revision: saved.revisionId })
    if (!saved.receipt?.verified || !readback?.receipt?.verified || saved.id !== append.id ||
      readback.revisionId !== saved.revisionId || readback.digest !== digestValue(append.payload)) throw new Error('READBACK_FAILURE')
    return { exitCode: 0, save: saved.receipt }
  } catch (error) {
    const failure = recoveryFailure(error, { storeOperation: 'append' })
    return failure.exitCode === 1 ? failure : pendingAppend(append, failure)
  }
}
