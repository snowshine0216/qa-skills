import { afterEach, expect, test, vi } from 'vitest'
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { captureHistory } from '../../lib/history/capture.mjs'
import { historyQaPlansRead } from '../../lib/history/qa-plans.mjs'
import { writeRun } from '../../../../../lib/qa-plans/run-reader/tests/fixtures.mjs'
vi.mock('node:fs/promises', async original => {
  const actual = await original()
  return { ...actual, readFile: vi.fn(actual.readFile) }
})
const roots = []
const space = () => { const root = realpathSync(mkdtempSync(join(tmpdir(), 'history-plans-matrix-'))); roots.push(root); return root }
afterEach(() => { vi.mocked(readFile).mockClear(); roots.forEach(root => rmSync(root, { recursive: true, force: true })) })
const input = { captureId: 'plans', from: '2026-10-19', until: '2026-10-26', timeZone: 'Asia/Shanghai',
  actor: 'fixture', principal: 'fixture', sources: [{ sourceId: 'qa-plans' }] }
test.each(['root', 'run-directory', 'missing-file', 'malformed', 'exact-reread'])('qa-plans %s omission remains recoverable', async mode => {
  const plans = space(), path = writeRun(plans, { start: '2026-10-20 10:00' }), valid = readFileSync(path, 'utf8')
  const blocked = mode === 'root' ? plans : dirname(dirname(path))
  if (['root', 'run-directory'].includes(mode)) chmodSync(blocked, 0o000)
  if (mode === 'missing-file') rmSync(path)
  if (mode === 'malformed') writeFileSync(path, valid.replace('| **All** | 9 | 2 | 1 | 1 | 13 |', '| **All** | 9 | 2 | 1 | 1 | 12 |'))
  if (mode === 'exact-reread') {
    const { readFile: realReadFile } = await vi.importActual('node:fs/promises')
    vi.mocked(readFile).mockImplementationOnce(realReadFile).mockImplementationOnce(async () => {
      chmodSync(path, 0o000)
      return realReadFile(path, 'utf8')
    })
  }
  const deps = { fixtureRoot: space(), readers: { qaPlans: historyQaPlansRead(plans) } }
  try {
    const first = await captureHistory(input, deps)
    expect(first.sources[0].read).toBe(['root', 'run-directory'].includes(mode) ? 'failed' : 'partial')
    expect(first.sources[0].observations).toHaveLength(0)
    chmodSync(blocked, 0o700)
    if (mode !== 'missing-file') chmodSync(path, 0o600)
    writeFileSync(path, valid, { mode: 0o600 })
    const second = await captureHistory(input, deps)
    expect(second.sources[0]).toMatchObject({ read: 'complete', attempt: 2 })
    expect(second.sources[0].observations).toHaveLength(1)
    const forbidden = () => { throw new Error('COMPLETED_REPLAY_MUST_NOT_READ') }
    expect(await captureHistory(input, { ...deps, clock: forbidden, readers: { qaPlans: forbidden } })).toEqual(second)
  } finally { chmodSync(blocked, 0o700); if (mode === 'exact-reread') chmodSync(path, 0o600) }
})
