import { presentSync, replaceById } from './dashboardJobState.js'
import { SOURCES } from './dashboardJobSources.js'

export const createDashboardSyncActions = ({ api, getState, effects, pollSync }) => {
  const startSyncOperation = (source, method) => effects.attempt(source, async () => {
    const sync = presentSync(await method())
    effects.succeed(source, { ...getState(), sync, syncRuns: replaceById(getState().syncRuns, sync), selectedSync: sync, message: '' })
    pollSync()
  })
  return Object.freeze({
    selectSyncRun: id => effects.attempt(SOURCES.syncRun, async () => {
      const selectedSync = await api.syncRun(id)
      effects.succeed(SOURCES.syncRun, { ...getState(), selectedSync })
    }),
    scanSync: () => effects.attempt(SOURCES.syncScan, async () => { const syncScan = await api.syncScan(); effects.succeed(SOURCES.syncScan, { ...getState(), syncScan, message: `Scanned ${syncScan.configured_count} configured sources without writing knowledge.` }) }),
    startSync: () => startSyncOperation(SOURCES.syncStart, () => api.startSync(getState().syncScope)),
    resumeSync: () => startSyncOperation(SOURCES.syncResume, () => api.resumeSync((getState().selectedSync ?? getState().sync).run_id)),
    retrySync: () => startSyncOperation(SOURCES.syncRetry, () => api.retrySync((getState().selectedSync ?? getState().sync).run_id)),
  })
}
