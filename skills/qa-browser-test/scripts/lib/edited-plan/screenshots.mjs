import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, readFile, readdir } from 'node:fs/promises'
import { relative } from 'node:path'
import { confinedPath } from '../execution-findings/validation.mjs'
import { isScreenshotName, screenshotName, screenshotPrefix } from './screenshotReferences.mjs'

const invalidScreenshot = () => new Error('EDITED_PLAN_SCREENSHOT_INVALID: unsafe screenshot storage')
function screenshotPath(root, ref) {
  try { return confinedPath(root, ref) }
  catch { throw invalidScreenshot() }
}
async function screenshotFile(root, ref) {
  const path = screenshotPath(root, ref)
  if (!(await lstat(path)).isFile()) throw invalidScreenshot()
  return path
}
async function copyScreenshot(source, runDir, ref) {
  const destination = screenshotPath(runDir, ref)
  try { await copyFile(source, destination, constants.COPYFILE_EXCL) }
  catch (error) {
    if (error.code !== 'EEXIST') throw error
    await screenshotFile(runDir, ref)
    const [existing, staged] = await Promise.all([readFile(destination), readFile(source)])
    if (!existing.equals(staged)) throw invalidScreenshot()
  }
}
async function stagedScreenshotNames(stagingDir) {
  try {
    const entries = await readdir(stagingDir, { withFileTypes: true })
    return entries.filter((entry) => isScreenshotName(entry.name)).map((entry) => entry.name).sort()
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

export async function copyEditedPlanScreenshots({ stagingDir, stagingRoot, runDir, scenarioId, shard, attempt, redactName = (name) => name }) {
  const prefix = screenshotPrefix(scenarioId, shard, attempt)
  const destination = screenshotPath(runDir, prefix.slice(0, -1))
  const stagingRef = relative(stagingRoot, stagingDir)
  const sourceDir = screenshotPath(stagingRoot, stagingRef)
  const names = await stagedScreenshotNames(sourceDir)
  if (names.some((name) => redactName(name) !== name)) throw new Error('EDITED_PLAN_SCREENSHOT_INVALID: credential-bearing filename')
  const sources = await Promise.all(names.map((name) => screenshotFile(stagingRoot, `${stagingRef}/${name}`)))
  // These checks reject existing static links; they do not provide descriptor-relative race confinement.
  for (const name of names) screenshotPath(runDir, `${prefix}${name}`)
  await mkdir(destination, { recursive: true })
  for (const [index, name] of names.entries()) await copyScreenshot(sources[index], runDir, `${prefix}${name}`)
  return names
}

export async function assertCitedScreenshots({ result, runDir, scenarioId, shard, attempt }) {
  const prefix = screenshotPrefix(scenarioId, shard, attempt)
  const refs = result.verification.flatMap((row) => row.screenshots ?? [])
  for (const ref of refs) {
    screenshotName(ref, prefix)
    try { await screenshotFile(runDir, ref) }
    catch (error) {
      if (error.code !== 'ENOENT') throw error
      throw new Error(`EDITED_PLAN_SCREENSHOT_MISSING: ${ref}`)
    }
  }
}
