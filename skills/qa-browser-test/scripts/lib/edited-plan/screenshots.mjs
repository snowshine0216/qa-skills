import { access, copyFile, mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'

import { isScreenshotName, screenshotName, screenshotPrefix } from './screenshotReferences.mjs'

export async function copyEditedPlanScreenshots({ stagingDir, runDir, scenarioId, shard, attempt, redactName = (name) => name }) {
  let entries
  try {
    entries = await readdir(stagingDir, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const names = entries.filter((entry) => entry.isFile() && isScreenshotName(entry.name))
    .map((entry) => entry.name).sort()
  if (names.some((name) => redactName(name) !== name)) throw new Error('EDITED_PLAN_SCREENSHOT_INVALID: credential-bearing filename')
  const destination = join(runDir, 'scenarios', scenarioId, 'edited-plan', 'shards', shard.replace(/\.md$/, ''), 'attempts', String(attempt), 'screenshots')
  await mkdir(destination, { recursive: true })
  await Promise.all(names.map((name) => copyFile(join(stagingDir, name), join(destination, name))))
  return names
}

export async function assertCitedScreenshots({ result, runDir, scenarioId, shard, attempt }) {
  const prefix = screenshotPrefix(scenarioId, shard, attempt)
  const refs = result.verification.flatMap((row) => row.screenshots ?? [])
  for (const ref of refs) {
    screenshotName(ref, prefix)
    try {
      await access(join(runDir, ref))
    } catch {
      throw new Error(`EDITED_PLAN_SCREENSHOT_MISSING: ${ref}`)
    }
  }
}
