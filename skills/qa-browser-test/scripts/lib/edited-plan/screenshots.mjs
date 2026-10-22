import { access, copyFile, mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'

const SCREENSHOT = /^\d{3}-[a-z0-9]+(?:-[a-z0-9]+)*\.png$/

export async function copyEditedPlanScreenshots({ stagingDir, runDir, scenarioId, shard, attempt }) {
  let entries
  try {
    entries = await readdir(stagingDir, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const names = entries.filter((entry) => entry.isFile() && SCREENSHOT.test(entry.name))
    .map((entry) => entry.name).sort()
  const destination = join(runDir, 'scenarios', scenarioId, 'edited-plan', 'shards', shard.replace(/\.md$/, ''), 'attempts', String(attempt), 'screenshots')
  await mkdir(destination, { recursive: true })
  await Promise.all(names.map((name) => copyFile(join(stagingDir, name), join(destination, name))))
  return names
}

export async function assertCitedScreenshots({ result, runDir, scenarioId, shard, attempt }) {
  const prefix = `scenarios/${scenarioId}/edited-plan/shards/${shard.replace(/\.md$/, '')}/attempts/${attempt}/screenshots/`
  const refs = result.verification.flatMap((row) => row.screenshots ?? [])
  for (const ref of refs) {
    const name = typeof ref === 'string' && ref.startsWith(prefix) ? ref.slice(prefix.length) : ''
    if (!SCREENSHOT.test(name)) throw new Error(`EDITED_PLAN_SCREENSHOT_INVALID: ${ref}`)
    try {
      await access(join(runDir, ref))
    } catch {
      throw new Error(`EDITED_PLAN_SCREENSHOT_MISSING: ${ref}`)
    }
  }
}
