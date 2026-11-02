import { afterEach, expect, test } from 'vitest'
import { dirname, join } from 'node:path'
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectFeatureRange } from '../../../lib/dashboard/feature-execution/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { nativeFixture, writeRun, request, settle } from './fixtures/native.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
const runExecutor = fixture => {
  const executor = createSyncExecutor({ ...fixture, sync: { rtt: null, github: null, rca: null, feature: fixture.feature } })
  cleanup.push(executor.close); return executor
}
test.each(['report', 'context', 'audit-listing', 'optional-absence', 'finding'])('concurrent %s mutation rejects the whole source before retaining any parsed neighbor', async kind => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  const report = writeRun(f.plansRoot, { start: '2026-10-27 12:00' }), dir = dirname(report)
  mkdirSync(join(dir, 'audit'))
  writeFileSync(join(dir, 'audit/I-01.md'), 'ordinary excluded evidence')
  writeFileSync(join(dir, 'run-context.json'), '{}')
  const finding = join(dir, 'findings/issues/I-01.md'); mkdirSync(dirname(finding), { recursive: true }); writeFileSync(finding, '# A finding\nRecorded: 2026-10-27\n')
  writeFileSync(report, readFileSync(report, 'utf8').replace('Finding 1', '[Finding 1](findings/issues/I-01.md)'))
  f.feature.afterCapture = () => {
    const target = { report, context: join(dir, 'run-context.json'), 'audit-listing': join(dir, 'audit/I-02.md'),
      'optional-absence': join(dir, 'RECLASSIFICATION.md'), finding }[kind]
    writeFileSync(target, kind === 'context' ? '{"selectedCases":["TC-01"]}' : 'changed while capturing')
  }
  const executor = runExecutor(f); executor.start(request())
  const attempt = await settle(executor)
  expect(attempt.state).toBe('failed')
  expect(attempt.sources[0].receipt.reason).toBe('FEATURE_SOURCE_CHANGED')
  expect(readCalendarEvidence({ dbPath: f.appDbPath }).records).toEqual([])
})
test.each(['symlink', 'escape', 'secret'])('unsafe %s cannot be salvaged into a successful partial population', async kind => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  const report = writeRun(f.plansRoot, { start: '2026-10-27 12:00' }), dir = dirname(report)
  if (kind === 'symlink') symlinkSync(report, join(dir, 'run-context.json'))
  if (kind === 'escape') {
    const finding = join(dir, 'findings/issues/I-01.md'); mkdirSync(dirname(finding), { recursive: true })
    writeFileSync(finding, '# Finding\n[escape](../../../../../../outside.md)')
    writeFileSync(report, readFileSync(report, 'utf8').replace('Finding 1', '[Finding 1](findings/issues/I-01.md)'))
  }
  if (kind === 'secret') writeFileSync(join(dir, 'run-context.json'), JSON.stringify({ token: 'ghp_' + 'A'.repeat(36) }))
  const executor = runExecutor(f); executor.start(request())
  expect((await settle(executor)).state).toBe('failed')
  expect(readCalendarEvidence({ dbPath: f.appDbPath }).sources).toEqual([])
})
test('Shanghai exact bounds and historical offsetless headers agree, while missing start stays excluded with a retained hash', async () => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  writeRun(f.plansRoot, { name: 'at-start', start: '2026-10-26T16:00:00Z' })
  writeRun(f.plansRoot, { name: 'offsetless', start: '2026-10-27 00:00' })
  writeRun(f.plansRoot, { name: 'at-end', start: '2026-10-28T00:00:00+08:00' })
  const missing = writeRun(f.plansRoot, { name: 'missing' })
  writeFileSync(missing, readFileSync(missing, 'utf8').replace(/^Run:.*$/m, 'Run: unknown'))
  const executor = runExecutor(f); executor.start(request()); expect((await settle(executor)).state).toBe('partial')
  const evidence = readCalendarEvidence({ dbPath: f.appDbPath })
  const view = projectFeatureRange({ ...evidence, range: calendarRange('2026-10-27', '2026-10-27') })
  expect(view.span.runs.eligible).toBe(2)
  expect(view.span.recorded.handled).toBe(24)
  expect(view.span.completeTotal).toBeNull()
  expect(evidence.sources[0].envelope.inputs.filter(input => input.path.endsWith('test-results.md'))).toHaveLength(4)
})
