import { admitCurrentGenerationOutputs } from '../dispatch-control/resumeOutputAdmission.mjs'
import { reconcileFromDisk } from './reconciler.mjs'

export async function reconcileFromDiskWithAdmission(runDir, { sessionOwnerDir, dispatchAdvanceClaim } = {}) {
  await admitCurrentGenerationOutputs(runDir, { sessionOwnerDir, dispatchAdvanceClaim })
  return reconcileFromDisk(runDir)
}
