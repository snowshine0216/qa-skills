import { afterEach, expect, it } from 'vitest'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { prepareEditedPlan, commitEditedPlan } from '../../lib/edited-plan/runner.mjs'
import { credentialRun, readPrepared, writeResult } from './credentialFixtures.mjs'

const roots = []
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))))
async function screenshotRun(secret = 'i') {
  const { input } = await credentialRun(`QA_LANE_1_PASS=${secret}`, { checks: ['Open the ledger.'] })
  roots.push(input.runDir)
  const prepared = await prepareEditedPlan(input)
  const { snapshot } = await readPrepared(prepared, input.runDir)
  const step = snapshot.match(/- \[ \] (.+)/)[1]
  const staging = prepared.request.dispatch.env.QA_BROWSER_SCREENSHOT_DIR
  await mkdir(staging, { recursive: true })
  const prefix = 'scenarios/case-safe/edited-plan/shards/source/attempts/1/screenshots/'
  return { input, prepared, step, staging, prefix }
}
async function screenshotResult(ctx, ref, name = '001-open.png') {
  await writeFile(join(ctx.staging, name), 'synthetic PNG boundary fixture')
  await writeResult(ctx.prepared, { verification: [{ step: ctx.step, expected: 'Open the ledger.',
    observed: 'Opened the ledger.', status: 'pass', evidence: [], screenshots: [ref] }] })
}
it('preserves the admitted current screenshot prefix despite a short-secret collision in canonical path words', async () => {
  const ctx = await screenshotRun()
  const ref = `${ctx.prefix}001-open.png`
  await screenshotResult(ctx, ref)
  await expect(commitEditedPlan(ctx.input)).resolves.toMatchObject({ status: 'pass' })
  const stored = JSON.parse(await readFile(ctx.prepared.request.dispatch.args.output_file, 'utf8'))
  expect(stored.verification[0].screenshots).toEqual([ref])
  expect(await readFile(join(ctx.input.runDir, ref), 'utf8')).toContain('synthetic PNG')
})
it.each([
  'scenarios/another-case/edited-plan/shards/source/attempts/1/screenshots/001-open.png',
  'scenarios/case-safe/edited-plan/shards/source/attempts/2/screenshots/001-open.png',
  'scenarios/case-safe/edited-plan/shards/other/attempts/1/screenshots/001-open.png',
  'scenarios/case-safe/edited-plan/shards/source/attempts/1/screenshots/../001-open.png',
])('rejects a screenshot outside the current scenario, shard, attempt or basename: %s', async (ref) => {
  const ctx = await screenshotRun()
  await mkdir(dirname(join(ctx.input.runDir, ref)), { recursive: true })
  await writeFile(join(ctx.input.runDir, ref), 'Foreign file must not grant admission.')
  await screenshotResult(ctx, ref)
  await expect(commitEditedPlan(ctx.input)).rejects.toThrow('EDITED_PLAN_SCREENSHOT_INVALID')
  expect((await readPrepared(ctx.prepared, ctx.input.runDir)).ledger.shards['source.md'].active_request).toBe('case-safe')
})
it('fails closed before copying a credential-bearing screenshot basename into the run', async () => {
  const ctx = await screenshotRun('private-value')
  await screenshotResult(ctx, `${ctx.prefix}001-private-value.png`, '001-private-value.png')
  await expect(commitEditedPlan(ctx.input)).rejects.toThrow('EDITED_PLAN_SCREENSHOT_INVALID')
  await expect(readFile(join(ctx.input.runDir, ctx.prefix, '001-private-value.png'))).rejects.toMatchObject({ code: 'ENOENT' })
  expect(await readFile(ctx.prepared.request.dispatch.args.output_file, 'utf8')).not.toContain('private-value')
})
it('refuses an uncited staged credential filename before copying any screenshots', async () => {
  const ctx = await screenshotRun('private-value')
  await screenshotResult(ctx, `${ctx.prefix}001-open.png`)
  await writeFile(join(ctx.staging, '002-private-value.png'), 'Uncited private filename.')
  await expect(commitEditedPlan(ctx.input)).rejects.toThrow('EDITED_PLAN_SCREENSHOT_INVALID')
  await expect(readFile(join(ctx.input.runDir, ctx.prefix, '002-private-value.png'))).rejects.toMatchObject({ code: 'ENOENT' })
})
