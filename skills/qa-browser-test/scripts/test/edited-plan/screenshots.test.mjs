import { afterEach, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { copyEditedPlanScreenshots } from '../../lib/edited-plan/screenshots.mjs'
import { prepareEditedPlan, commitEditedPlan } from '../../lib/edited-plan/runner.mjs'
import { credentialRun, readPrepared, writeResult } from './credentialFixtures.mjs'

const roots = []
const name = '001-open.png'
const bytes = 'Synthetic approved screenshot.'
const ref = `scenarios/case-safe/edited-plan/shards/source/attempts/1/screenshots/${name}`
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))))
async function screenshotRun() {
  const { input } = await credentialRun('QA_LANE_1_PASS=synthetic-private-value')
  const outside = await mkdtemp(join(tmpdir(), 'qbt-screenshot-outside-'))
  roots.push(input.runDir, outside)
  const prepared = await prepareEditedPlan(input)
  const staging = prepared.request.dispatch.env.QA_BROWSER_SCREENSHOT_DIR
  const destination = dirname(join(input.runDir, ref))
  await mkdir(staging, { recursive: true })
  await writeFile(join(staging, name), bytes)
  await writeResult(prepared, { verification: [{ step: 'Library is visible.', expected: 'Library is visible.',
    observed: 'Library is visible.', status: 'pass', evidence: [], screenshots: [ref] }] })
  return { input, prepared, outside, staging, destination }
}
async function expectHeld(ctx) {
  await expect(commitEditedPlan(ctx.input)).rejects.toThrow('EDITED_PLAN_SCREENSHOT_INVALID')
  expect((await readPrepared(ctx.prepared, ctx.input.runDir)).ledger.shards['source.md'].active_request).toBe('case-safe')
}
it('rejects a destination directory symlink before creating an outside screenshot or granting PASS', async () => {
  const ctx = await screenshotRun()
  await symlink(ctx.outside, ctx.destination)
  await expectHeld(ctx)
  expect(await readdir(ctx.outside)).toEqual([])
})
it.each(['existing', 'dangling'])('rejects a %s destination leaf symlink without writing its outside target', async (kind) => {
  const ctx = await screenshotRun()
  await mkdir(ctx.destination)
  if (kind === 'existing') await writeFile(join(ctx.outside, name), 'Original outside bytes.')
  await symlink(join(ctx.outside, name), join(ctx.destination, name))
  await expectHeld(ctx)
  if (kind === 'existing') expect(await readFile(join(ctx.outside, name), 'utf8')).toBe('Original outside bytes.')
  else expect(await readdir(ctx.outside)).toEqual([])
})
it.each(['directory', 'parent'])('rejects a staging %s symlink before importing outside bytes', async (kind) => {
  const ctx = await screenshotRun()
  const path = kind === 'directory' ? ctx.staging : dirname(ctx.staging)
  await rename(path, join(ctx.outside, 'original'))
  await symlink(join(ctx.outside, 'original'), path)
  await expectHeld(ctx)
  await expect(readFile(join(ctx.input.runDir, ref))).rejects.toMatchObject({ code: 'ENOENT' })
})
it('rejects a named source leaf symlink rather than silently admitting a preexisting destination', async () => {
  const ctx = await screenshotRun()
  await rm(join(ctx.staging, name))
  await writeFile(join(ctx.outside, name), 'Outside source.')
  await symlink(join(ctx.outside, name), join(ctx.staging, name))
  await mkdir(ctx.destination)
  await writeFile(join(ctx.destination, name), 'Preexisting bytes must not grant admission.')
  await expectHeld(ctx)
  expect(await readFile(join(ctx.destination, name), 'utf8')).toBe('Preexisting bytes must not grant admission.')
})
it('does not overwrite conflicting existing evidence for the same attempt', async () => {
  const ctx = await screenshotRun()
  await mkdir(ctx.destination)
  await writeFile(join(ctx.destination, name), 'Earlier approved evidence.')
  await expectHeld(ctx)
  expect(await readFile(join(ctx.destination, name), 'utf8')).toBe('Earlier approved evidence.')
})
it('reuses byte-identical evidence after an interrupted copy and commits the actual result', async () => {
  const ctx = await screenshotRun()
  await mkdir(ctx.destination)
  await writeFile(join(ctx.destination, name), bytes)
  await expect(commitEditedPlan(ctx.input)).resolves.toMatchObject({ status: 'pass' })
  expect(await readFile(join(ctx.input.runDir, ref), 'utf8')).toBe(bytes)
})
it('rejects a cited destination leaf symlink even when the staging directory is absent', async () => {
  const ctx = await screenshotRun()
  await rm(ctx.staging, { recursive: true })
  await mkdir(ctx.destination)
  await writeFile(join(ctx.outside, name), 'Outside bytes cannot grant evidence credit.')
  await symlink(join(ctx.outside, name), join(ctx.destination, name))
  await expectHeld(ctx)
})
it('rejects a symlink in a destination ancestor before creating intermediate directories or copying', async () => {
  const ctx = await screenshotRun()
  const directory = join(ctx.input.runDir, 'scenarios')
  await rename(directory, join(ctx.input.runDir, 'saved-scenarios'))
  await symlink(ctx.outside, directory)
  await expect(copyEditedPlanScreenshots({ stagingDir: ctx.staging, stagingRoot: ctx.input.sessionOwnerDir,
    runDir: ctx.input.runDir, scenarioId: 'case-safe', shard: 'source.md', attempt: 1 }))
    .rejects.toThrow('EDITED_PLAN_SCREENSHOT_INVALID')
  expect(await readdir(ctx.outside)).toEqual([])
})
it('does not grant evidence credit to a directory named as a screenshot', async () => {
  const ctx = await screenshotRun()
  await rm(ctx.staging, { recursive: true })
  await mkdir(join(ctx.destination, name), { recursive: true })
  await expectHeld(ctx)
})
it.each(['ancestor', 'leaf'])('rejects a result %s symlink before reading or rewriting outside result bytes', async (kind) => {
  const ctx = await screenshotRun()
  const output = ctx.prepared.request.dispatch.args.output_file
  const path = kind === 'ancestor' ? dirname(output) : output
  const moved = join(ctx.outside, kind === 'ancestor' ? 'attempt' : 'result.json')
  await rename(path, moved)
  await symlink(moved, path)
  const outsideResult = kind === 'ancestor' ? join(moved, 'result.json') : moved
  const before = await readFile(outsideResult, 'utf8')
  await expect(commitEditedPlan(ctx.input)).rejects.toThrow(/FINDING_REFERENCE|EDITED_PLAN_SCREENSHOT_INVALID/)
  expect(await readFile(outsideResult, 'utf8')).toBe(before)
  expect((await readPrepared(ctx.prepared, ctx.input.runDir)).ledger.shards['source.md'].active_request).toBe('case-safe')
  await expect(readFile(join(ctx.destination, name))).rejects.toMatchObject({ code: 'ENOENT' })
})
