import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { request, space, render } from './fixtures/space.mjs'
const pathsOf = s => join(s.root, 'store/daily-output/output/qa-progress/daily')
test.each(['before-reports', 'before-latest'])('failed package publication at %s retries cached inputs without advancing latest early', async stage => {
  const s = space()
  try {
    const failed = await s.cli(request(), undefined, { dailyFault: value => { if (value === stage) throw new Error('INJECTED_WRITE_FAILURE') } })
    expect(failed.exitCode).toBe(3)
    expect(existsSync(join(pathsOf(s), 'latest.json'))).toBe(false)
    const state = JSON.parse(readFileSync(join(pathsOf(s), 'runs/daily-fixture/ledger/status.json')))
    expect(state).toMatchObject({ status: 'failed', complete: false })
    const recovered = await s.cli(request(), { schema: 'invalid-no-recollection' })
    expect(recovered.exitCode).toBe(0)
    expect(JSON.parse(readFileSync(join(pathsOf(s), 'latest.json'))).runId).toBe('daily-fixture')
    const manifest = JSON.parse(readFileSync(recovered.paths.manifestPath))
    expect(manifest.files.some(file => file.path === 'reports.zip')).toBe(true)
    expect(manifest.files.some(file => file.path === 'reports/assets/style.css')).toBe(true)
  } finally { s.cleanup() }
})
test('completed package is immutable and refuses corrupted report bytes without recollection', async () => {
  const s = space()
  try {
    const result = await s.cli(request())
    writeFileSync(result.paths.reportPath, '{}')
    expect(await s.cli(request(), { schema: 'must-not-collect' })).toMatchObject({ exitCode: 3, error: 'INTEGRITY_FAILURE' })
    expect(readFileSync(result.paths.reportPath, 'utf8')).toBe('{}')
  } finally { s.cleanup() }
})
test('renderer failure keeps the last published run and caches collection for recovery', async () => {
  const s = space()
  try {
    const prior = await s.cli(request({ runId: 'prior' }))
    await s.cli(request(), undefined, { dailyRenderer: async () => { throw new Error('RENDER_FAILED') } })
    expect(JSON.parse(readFileSync(join(pathsOf(s), 'latest.json'))).runId).toBe('prior')
    const recovered = await s.cli(request(), { schema: 'invalid' }, { dailyRenderer: render })
    expect(recovered.exitCode).toBe(0)
    expect(existsSync(prior.paths.htmlPath)).toBe(true)
  } finally { s.cleanup() }
})
test('renderer cannot publish asset paths or symlinks outside its staging package', async () => {
  const s = space()
  try {
    const outside = s.file({ fixture: 'outside' })
    const result = await s.cli(request(), undefined, { dailyRenderer: async args => ({ ...await render(args), assetPaths: [outside] }) })
    expect(result.exitCode).toBe(3)
    expect(existsSync(join(pathsOf(s), 'latest.json'))).toBe(false)
  } finally { s.cleanup() }
})
