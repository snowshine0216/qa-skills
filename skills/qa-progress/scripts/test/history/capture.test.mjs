import { afterEach, expect, test } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
const roots = []
const space = () => { const root = realpathSync(mkdtempSync(join(tmpdir(), 'history-'))); roots.push(root); return root }
afterEach(() => roots.forEach(root => rmSync(root, { recursive: true, force: true })))
export const request = overrides => ({ captureId: 'october', from: '2026-10-19', until: '2026-10-26',
  timeZone: 'Asia/Shanghai', actor: 'fixture', principal: 'fixture-reader', sources: [{ sourceId: 'qa-plans' }], ...overrides })
const cli = (root, input) => {
  writeFileSync(join(root, 'input.json'), JSON.stringify(input))
  const result = spawnSync(process.execPath, ['skills/qa-progress/scripts/run.mjs', 'capture-history', '--input',
    join(root, 'input.json'), '--fixture-root', join(root, 'isolated')], { env: { ...process.env, QA_PLANS_ROOT: '' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  return { ...result, result: JSON.parse(result.stdout) }
}
test('real capture-history CLI writes only its isolated namespace with exact Shanghai bounds', () => {
  const root = space(), result = cli(root, request())
  expect(result.status).toBe(0)
  expect(result.result.window).toMatchObject({ start: '2026-10-18T16:00:00.000Z', end: '2026-10-25T16:00:00.000Z' })
  expect(result.result.sources[0]).toMatchObject({ read: 'unavailable', historicalCoverage: 'unavailable' })
  expect(JSON.parse(readFileSync(join(root, 'isolated/runs/october/context/request.json'))).request.captureId).toBe('october')
})

test('capture admits exact instants, retains actual observation time and replays without provider reads', async () => {
  const { captureHistory } = await import('../../lib/history/capture.mjs')
  const root = space(), input = request({ sources: [{ sourceId: 'ai-labels' }] })
  let calls = 0
  const readers = { jira: async () => { calls++; return { issues: [
    ['1', '2026-10-19T00:00:00+0800'], ['2', '2026-10-26T00:00:00+08:00'],
    ['3', '2026-10-19T01:00:00+09:00'], ['4', null],
  ].map(([id, created]) => ({ id, key: `SYN-${id}`, fields: { created, labels: ['ai-discovered'] } })) } } }
  const dependencies = { fixtureRoot: root, readers, clock: () => '2026-10-27T12:00:00Z' }
  const first = await captureHistory(input, dependencies)
  expect(first.sources[0]).toMatchObject({ read: 'complete', historicalCoverage: 'partial' })
  expect(first.sources[0].observations.map(item => item.payload.key)).toEqual(['SYN-1', 'SYN-3'])
  expect(first.sources[0].observations[0]).toMatchObject({ eventAt: '2026-10-18T16:00:00.000Z', observedAt: '2026-10-27T12:00:00.000Z' })
  expect(first.sources[0].gaps).toEqual(expect.arrayContaining([expect.objectContaining({ key: 'SYN-4', code: 'missing-event-time' })]))
  expect(await captureHistory(input, dependencies)).toEqual(first)
  expect(calls).toBe(1)
  await expect(captureHistory({ ...input, until: '2026-10-27' }, dependencies)).rejects.toThrow('SOURCE_CONFLICT')
})

test.each(['2026-02-30', '2026-13-01', '2026-00-01', 'bad', '2026-1-01'])('rejects invalid calendar date %s before reads', async from => {
  const { captureHistory } = await import('../../lib/history/capture.mjs')
  await expect(captureHistory(request({ from }), { fixtureRoot: space() })).rejects.toThrow('INVALID_REQUEST')
})
test('unsupported historical sources remain unavailable rather than complete empty', async () => {
  const { captureHistory } = await import('../../lib/history/capture.mjs')
  const result = await captureHistory(request({ sources: [{ sourceId: 'rtt-inventory' }, { sourceId: 'script-fix' }, { sourceId: 'rca' }] }),
    { fixtureRoot: space() })
  expect(result.sources.map(source => source.historicalCoverage)).toEqual(['unavailable', 'unavailable', 'unavailable'])
})

test('unsupported safe source ids produce explicit coverage gaps and source bindings allowlist parameters', async () => {
  const { captureHistory } = await import('../../lib/history/capture.mjs')
  const result = await captureHistory(request({ sources: [{ sourceId: 'future-provider', customerName: 'Unrestricted Customer' }] }),
    { fixtureRoot: space() })
  expect(result.sources[0]).toMatchObject({ read: 'unavailable', historicalCoverage: 'unavailable' })
  expect(readFileSync(join(result.capturePath, 'context/request.json'), 'utf8')).not.toContain('Unrestricted Customer')
})

test.each([
  [{ sourceId: 'ai-labels' }, { sourceId: 'ai-labels' }],
  [{ sourceId: 'feature-obligations', releases: ['26.9', '26.9'] }],
  [{ sourceId: 'feature-obligations', releases: ['26.9', '26.10'] }, { sourceId: 'feature-obligations', releases: ['26.10'] }],
])('duplicate canonical selectors reject before filesystem/provider effects: %j', async (...sources) => {
  const { captureHistory } = await import('../../lib/history/capture.mjs')
  const { existsSync } = await import('node:fs')
  const fixtureRoot = join(space(), 'must-not-exist'); let calls = 0
  await expect(captureHistory(request({ sources }), { fixtureRoot,
    readers: { jira: async () => { calls++; return { issues: [] } } } })).rejects.toThrow('INVALID_REQUEST')
  expect(calls).toBe(0)
  expect(existsSync(fixtureRoot)).toBe(false)
})
