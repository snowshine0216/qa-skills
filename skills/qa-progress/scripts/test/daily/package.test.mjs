import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { request, space } from './fixtures/space.mjs'

test('public daily fixes one 24-hour window and saves an honestly partial offline package', async () => {
  const s = space()
  try {
    const result = await s.cli(request())
    expect(result).toMatchObject({ operation: 'daily', exitCode: 0, status: 'partial', window: {
      start: '2026-10-24T09:56:20.000Z', end: '2026-10-25T09:56:20.000Z', bounds: '[start,end)', timeZone: 'Asia/Shanghai' } })
    const report = JSON.parse(readFileSync(result.paths.reportPath, 'utf8'))
    expect(report.schema).toBe('qa-progress-daily/v1')
    expect(report.streams.find(stream => stream.id === 'script-fix')).toMatchObject({ state: 'unavailable', handled: null, succeeded: null })
    expect(report.rca).toEqual({ added: null, funnel: null, state: 'unavailable' })
    expect(readFileSync(result.paths.htmlPath, 'utf8')).toContain('daily-fixture')
    const saved = readFileSync(result.paths.reportPath, 'utf8')
    const retry = await s.cli(request(), { invalid: 'collection must not run' })
    expect(retry).toMatchObject({ replay: true, paths: result.paths })
    expect(readFileSync(result.paths.reportPath, 'utf8')).toBe(saved)
    expect(await s.cli(request({ now: '2026-10-26T17:56:20+08:00' }))).toMatchObject({ exitCode: 1, error: 'DAILY_RUN_CONFLICT' })
    const latest = JSON.parse(readFileSync(join(result.paths.runDir, '../../latest.json'), 'utf8'))
    expect(latest.runId).toBe('daily-fixture')
  } finally { s.cleanup() }
})

test('request collisions preserve completed package metadata and older replay cannot replace latest', async () => {
  const s = space()
  try {
    const first = await s.cli(request())
    const statusPath = join(first.paths.runDir, 'ledger/status.json')
    const saved = readFileSync(statusPath, 'utf8')
    expect((await s.cli(request({ actor: 'different' }))).error).toBe('DAILY_RUN_CONFLICT')
    expect(readFileSync(statusPath, 'utf8')).toBe(saved)
    const newer = await s.cli(request({ runId: 'newer', now: '2026-10-26T17:56:20+08:00' }))
    await s.cli(request())
    expect(JSON.parse(readFileSync(join(newer.paths.runDir, '../../latest.json'))).runId).toBe('newer')
  } finally { s.cleanup() }
})
test.each(['2026-02-30T12:00:00Z', '2026-10-25T24:00:00Z'])('daily refuses rolled calendar instant %s', async now => {
  const s = space()
  try { expect(await s.cli(request({ now }))).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' }) }
  finally { s.cleanup() }
})

test('explicit primary-root run saves outside the owned checkout and records code provenance', async () => {
  const s = space()
  try {
    const { runQaProgressCli } = await import('../../lib/core/cli.mjs')
    const { render } = await import('./fixtures/space.mjs')
    const result = await runQaProgressCli(['daily', '--input', s.file(request()), '--main-root', s.root,
      '--source-package', s.file({ schema: 'qa-progress-source-package/v1' })], { env: {}, dailyRenderer: render })
    expect(result.exitCode).toBe(0)
    expect(result.paths.runDir).toBe(join(s.root, 'output/qa-progress/daily/runs/daily-fixture'))
    const context = JSON.parse(readFileSync(join(result.paths.runDir, 'context/request.json')))
    expect(context.codeRevision).toMatch(/^[a-f0-9]{40}$/)
    expect(context.window).toEqual(result.window)
    const manifest = JSON.parse(readFileSync(result.paths.manifestPath))
    expect(manifest.files.map(file => file.path)).toContain('context/request.json')
  } finally { s.cleanup() }
})
