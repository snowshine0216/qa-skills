import { afterEach, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, readdir, rename, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { prepareEditedPlan, commitEditedPlan } from '../../lib/edited-plan/runner.mjs'
import { credentialRun, readPrepared, writeResult } from './credentialFixtures.mjs'

const roots = []
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))))
async function files(root, rel = '') {
  const entries = await readdir(join(root, rel), { withFileTypes: true })
  const rows = await Promise.all(entries.map(async (entry) => {
    const path = join(rel, entry.name)
    return entry.isDirectory() ? files(root, path)
      : [{ path, sha256: createHash('sha256').update(await readFile(join(root, path))).digest('hex') }]
  }))
  return rows.flat().sort((a, b) => a.path.localeCompare(b.path))
}
async function fixture(prepare = true) {
  const { input, source } = await credentialRun('QA_LANE_1_PASS=synthetic-private-value')
  const outside = await mkdtemp(join(tmpdir(), 'qbt-control-outside-'))
  roots.push(input.runDir, outside)
  const prepared = prepare ? await prepareEditedPlan(input) : null
  return { input, outside, prepared, source }
}
async function redirect(ctx, kind) {
  const { manifest } = await readPrepared(ctx.prepared, ctx.input.runDir)
  const paths = { control: join(ctx.input.runDir, 'edited-plan'),
    ledger: join(ctx.input.runDir, 'edited-plan/ledger.json'), manifest: ctx.prepared.manifestPath,
    'snapshot-parent': dirname(manifest.source_snapshot), snapshot: manifest.source_snapshot,
    'result-parent': dirname(ctx.prepared.request.dispatch.args.output_file),
    result: ctx.prepared.request.dispatch.args.output_file }
  if (kind === 'result') await writeResult(ctx.prepared)
  const moved = join(ctx.outside, 'target')
  await rename(paths[kind], moved)
  await symlink(moved, paths[kind])
}
it('rejects an outside control directory before initial prepare creates any generated files there', async () => {
  const ctx = await fixture(false)
  await symlink(ctx.outside, join(ctx.input.runDir, 'edited-plan'))
  await expect(prepareEditedPlan(ctx.input)).rejects.toThrow()
  expect(await files(ctx.outside)).toEqual([])
  expect(await readFile(join(ctx.input.runDir, 'test_progress/shards/source.md'), 'utf8')).toBe(ctx.source)
})
it.each(['control', 'ledger', 'manifest', 'snapshot-parent', 'snapshot', 'result-parent', 'result'])
  ('rejects the current %s output link on resumed prepare and leaves outside bytes unchanged', async (kind) => {
    const ctx = await fixture()
    await redirect(ctx, kind)
    const before = await files(ctx.outside)
    await expect(prepareEditedPlan(ctx.input)).rejects.toThrow()
    expect(await files(ctx.outside)).toEqual(before)
    expect(await readFile(join(ctx.input.runDir, 'test_progress/shards/source.md'), 'utf8')).toBe(ctx.source)
  })
it.each(['control', 'ledger'])('rejects the %s link on commit before changing an outside ledger', async (kind) => {
  const ctx = await fixture()
  await writeResult(ctx.prepared)
  await redirect(ctx, kind)
  const before = await files(ctx.outside)
  await expect(commitEditedPlan(ctx.input)).rejects.toThrow()
  expect(await files(ctx.outside)).toEqual(before)
})
it('keeps external authored source and explicit credential inputs usable without modifying their bytes', async () => {
  const ctx = await fixture(false)
  const sourcePath = join(ctx.input.runDir, 'test_progress/shards/source.md')
  const outsideSource = join(ctx.outside, 'source.md')
  const outsideCredentials = join(ctx.outside, 'credentials.env')
  await rename(sourcePath, outsideSource)
  await symlink(outsideSource, sourcePath)
  await rename(ctx.input.credentialsFile, outsideCredentials)
  const input = { ...ctx.input, credentialsFile: outsideCredentials }
  const before = await files(ctx.outside)
  const prepared = await prepareEditedPlan(input)
  await writeResult(prepared)
  await expect(commitEditedPlan(input)).resolves.toMatchObject({ status: 'pass' })
  expect(await files(ctx.outside)).toEqual(before)
  expect((await readPrepared(prepared, input.runDir)).manifest.source_snapshot.startsWith(input.runDir)).toBe(true)
})
