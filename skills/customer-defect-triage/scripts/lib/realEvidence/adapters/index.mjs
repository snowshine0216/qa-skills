import { createDurableRecordLoader } from './durableRecords.mjs'
import { createOuterDispatchVerifier } from './outerDispatch.mjs'

export const createProductionRealEvidenceAdapters = (options = {}) => ({
  loadDurableRecord: createDurableRecordLoader(options),
  verifyDispatchAuthority: createOuterDispatchVerifier(options),
})
