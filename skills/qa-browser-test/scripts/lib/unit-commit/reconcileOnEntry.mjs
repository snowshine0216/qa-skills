import { admitCurrentGenerationOutputs } from '../dispatch-control/resumeOutputAdmission.mjs'
import { reconcileFromDisk } from './reconciler.mjs'

export async function reconcileFromDiskWithAdmission(runDir) {
  await admitCurrentGenerationOutputs(runDir)
  return reconcileFromDisk(runDir)
}
