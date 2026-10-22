export const isScreenshotName = (name) => /^\d{3}-[a-z0-9]+(?:-[a-z0-9]+)*\.png$/.test(name)
export const screenshotPrefix = (scenarioId, shard, attempt) =>
  `scenarios/${scenarioId}/edited-plan/shards/${shard.replace(/\.md$/, '')}/attempts/${attempt}/screenshots/`

export function screenshotName(ref, prefix) {
  const name = typeof ref === 'string' && ref.startsWith(prefix) ? ref.slice(prefix.length) : ''
  if (!isScreenshotName(name)) throw new Error('EDITED_PLAN_SCREENSHOT_INVALID: expected a current-attempt screenshot name')
  return name
}
export function assertScreenshotReferences(result, prefix) {
  for (const ref of result.verification.flatMap((row) => row.screenshots ?? [])) screenshotName(ref, prefix)
}
