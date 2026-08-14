import { stage7OperationsHandlers } from './operationsHandlers.mjs'
import { stage7RetentionHandlers } from './retentionHandlers.mjs'
import { stage7RolloutHandlers } from './rolloutHandlers.mjs'

export const stage7DomainHandlers = (runtime) => ({
  ...stage7OperationsHandlers(runtime),
  ...stage7RetentionHandlers(runtime),
  ...stage7RolloutHandlers(runtime),
})
