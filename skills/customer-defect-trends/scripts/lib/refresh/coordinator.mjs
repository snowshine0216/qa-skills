import { writeTestPlanningExport } from '../export/testPlanning.mjs'
import { writeManagerProjection } from '../projection/write.mjs'
import { withRefreshLock } from './lock.mjs'
import { resumePendingRefresh } from './resume.mjs'
import { startSnapshotRefresh } from './start.mjs'

export async function runRefresh(options) {
  const resolved = {
    jiraConfig: {},
    haltForAssessment: false,
    resume: false,
    optionalSources: [],
    now: () => new Date().toISOString(),
    writeProjection: writeManagerProjection,
    writeExport: writeTestPlanningExport,
    ...options,
  }
  return withRefreshLock(resolved.outputRoot, async () => {
    if (resolved.resume) return resumePendingRefresh(resolved)
    return startSnapshotRefresh(resolved)
  })
}
