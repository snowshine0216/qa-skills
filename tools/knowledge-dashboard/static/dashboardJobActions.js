import { createDashboardEvaluationActions } from './dashboardJobEvaluationActions.js'
import { createDashboardLoadController } from './dashboardJobLoadController.js'
import { createDashboardPolling } from './dashboardJobPolling.js'
import { createDashboardSyncActions } from './dashboardJobSyncActions.js'
import { createJobEffects } from './dashboardJobState.js'

export const createDashboardJobActions = dependencies => {
  const effects = createJobEffects(dependencies)
  const polling = createDashboardPolling({ ...dependencies, effects })
  const loading = createDashboardLoadController({ ...dependencies, effects, ...polling })
  const sync = createDashboardSyncActions({ ...dependencies, effects, ...polling })
  const evaluation = createDashboardEvaluationActions({ ...dependencies, effects, ...polling })
  return Object.freeze({ ...loading, ...sync, ...evaluation })
}
