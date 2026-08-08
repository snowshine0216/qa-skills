import { createDashboardJobActions } from './dashboardJobActions.js'
export { selectCurrentRetrievalRun } from './dashboardJobState.js'

export const createDashboardJobsController = dependencies => createDashboardJobActions(dependencies)
