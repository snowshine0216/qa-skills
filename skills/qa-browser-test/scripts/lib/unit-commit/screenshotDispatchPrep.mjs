import { mkdir } from 'node:fs/promises'
import { clearStagedScreenshots, screenshotHopPaths } from './screenshotHop.mjs'

export async function ensureScreenshotStages({ sessionOwnerDir, runDir, kind, unitIds }) {
  const routes = unitIds.map((unitId) => screenshotHopPaths({
    sessionOwnerDir, runDir, kind, unitId,
  }))
  await Promise.all(routes.map(({ writeDir }) => mkdir(writeDir, { recursive: true })))
  return Object.freeze(routes)
}

export async function prepareScreenshotStages({
  sessionOwnerDir, runDir, kind, unitIds, clearScreenshots = clearStagedScreenshots,
}) {
  const routes = await ensureScreenshotStages({ sessionOwnerDir, runDir, kind, unitIds })
  for (const { writeDir } of routes) await clearScreenshots({ writeDir })
  return routes
}
