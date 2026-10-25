import { afterEach, expect, test } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { captureHistory } from '../../lib/history/capture.mjs'
const roots = []
const space = () => { const path = realpathSync(mkdtempSync(join(tmpdir(), 'history-recovery-'))); roots.push(path); return path }
afterEach(() => roots.forEach(path => rmSync(path, { recursive: true, force: true })))
const input = overrides => ({ captureId: 'capture', from: '2026-10-19', until: '2026-10-26', timeZone: 'Asia/Shanghai',
  actor: 'fixture', principal: 'fixture', sources: [{ sourceId: 'ai-labels' }, { sourceId: 'qa-plans' }], ...overrides })
const issue = { id: '1', key: 'SYN-1', fields: { created: '2026-10-20T00:00:00Z', labels: ['ai-discovered'] } }
test('completed source survives interruption, pending source resumes and receipt tampering fails closed', async () => {
  const root = space(); let jira = 0, plans = 0
  const deps = { fixtureRoot: root, readers: { jira: async () => { jira++; return { issues: [issue] } },
    qaPlans: async () => { plans++; return { status: 'complete', runs: [], skipped: [] } } } }
  await expect(captureHistory(input(), { ...deps, fault: point => { if (point === 'source-completed') throw new Error('interruption') } })).rejects.toThrow('interruption')
  const result = await captureHistory(input(), deps)
  expect([jira, plans]).toEqual([1, 1])
  const path = join(result.capturePath, result.receipts[0].path)
  writeFileSync(path, readFileSync(path, 'utf8').replace('SYN-1', 'SYN-2'))
  await expect(captureHistory(input(), deps)).rejects.toThrow('INTEGRITY_FAILURE')
  expect([jira, plans]).toEqual([1, 1])
})
test('concurrent capture cannot replace accepted bytes and changed offline package is refused', async () => {
  const root = space(); let release
  const wait = new Promise(resolve => { release = resolve })
  const deps = { fixtureRoot: root, readers: { jira: async () => { await wait; return { issues: [issue] } } },
    sourcePackageDigest: 'first' }
  const pending = captureHistory(input({ sources: [{ sourceId: 'ai-labels' }] }), deps)
  await expect(captureHistory(input(), deps)).rejects.toThrow('STORE_BUSY')
  release(); await pending
  await expect(captureHistory(input({ sources: [{ sourceId: 'ai-labels' }] }), { ...deps, sourcePackageDigest: 'changed' }))
    .rejects.toThrow('SOURCE_CONFLICT')
})

test('changed capture report is detected and immutable provider revisions conflict across captures', async () => {
  const root = space(), source = { sourceId: 'automation-prs' }
  const reader = id => Object.assign(async () => ({ items: [{ id, number: 1 }], total_count: 1 }),
    { pullDetail: async () => ({ merged_at: '2026-10-20T00:00:00Z' }) })
  const first = await captureHistory(input({ sources: [source] }), { fixtureRoot: root, readers: { github: reader(10) } })
  const conflict = await captureHistory(input({ captureId: 'another', sources: [source] }),
    { fixtureRoot: root, readers: { github: reader(11) } })
  expect(conflict).toMatchObject({ exitCode: 3, error: 'SOURCE_CONFLICT' })
  expect(conflict.sources[0].observations).toEqual([])
  const report = join(first.capturePath, JSON.parse(readFileSync(join(first.capturePath, 'ledger/capture.json'))).reportPath)
  writeFileSync(report, readFileSync(report, 'utf8').replace('2026-10-20', '2026-10-21'))
  await expect(captureHistory(input({ sources: [source] }), { fixtureRoot: root })).rejects.toThrow('INTEGRITY_FAILURE')
})

test('partial source retries as a retained attempt without replacing its original evidence', async () => {
  const root = space(); let calls = 0
  const jira = async () => {
    calls++
    if (calls === 2) throw new Error('offline')
    return { issues: [issue], ...(calls === 1 ? { nextPageToken: 'private-cursor' } : {}) }
  }
  const deps = { fixtureRoot: root, readers: { jira } }
  const request = input({ sources: [{ sourceId: 'ai-labels' }] })
  const first = await captureHistory(request, deps)
  const accepted = readFileSync(join(first.capturePath, first.receipts[0].path), 'utf8')
  const second = await captureHistory(request, deps)
  expect(second.sources[0].read).toBe('complete')
  expect(second.receipts).toHaveLength(2)
  expect(readFileSync(join(first.capturePath, first.receipts[0].path), 'utf8')).toBe(accepted)
  expect(calls).toBe(3)
})

test('interrupted traversal retains sanitized page evidence and starts a fresh attempt on resume', async () => {
  const root = space(), deps = { fixtureRoot: root, readers: { jira: async () => ({ issues: [issue] }) } }
  const request = input({ sources: [{ sourceId: 'ai-labels' }] })
  await expect(captureHistory(request, { ...deps, fault: point => {
    if (point === 'source-acquired') throw new Error('killed-before-receipt')
  } })).rejects.toThrow('killed-before-receipt')
  const { readdirSync } = await import('node:fs')
  const source = join(root, 'runs/capture/source', readdirSync(join(root, 'runs/capture/source'))[0])
  const page = join(source, 'attempt-1/page-1.json'), bytes = readFileSync(page, 'utf8')
  expect(bytes).toContain('SYN-1')
  const result = await captureHistory(request, deps)
  expect(result.sources[0].attempt).toBe(2)
  expect(readFileSync(page, 'utf8')).toBe(bytes)
  expect(result.sources[0].evidence).toHaveLength(1)
})

test('crash before manifest publication resumes verified completed sources without reacquisition', async () => {
  const root = space(); let calls = 0
  const request = input({ sources: [{ sourceId: 'ai-labels' }] })
  const deps = { fixtureRoot: root, readers: { jira: async () => { calls++; return { issues: [issue] } } } }
  await expect(captureHistory(request, { ...deps, fault: point => {
    if (point === 'before-capture-manifest') throw new Error('interrupted-publication')
  } })).rejects.toThrow('interrupted-publication')
  const result = await captureHistory(request, deps)
  expect(result.sources[0].observations).toHaveLength(1)
  expect(calls).toBe(1)
})

test('missing accepted request context is an integrity failure and is never silently recreated', async () => {
  const root = space(), request = input({ sources: [{ sourceId: 'ai-labels' }] })
  const result = await captureHistory(request, { fixtureRoot: root, readers: { jira: async () => ({ issues: [issue] }) } })
  const path = join(result.capturePath, 'context/request.json')
  rmSync(path)
  await expect(captureHistory(request, { fixtureRoot: root })).rejects.toThrow('INTEGRITY_FAILURE')
  const { existsSync } = await import('node:fs')
  expect(existsSync(path)).toBe(false)
})

test.each(['missing', 'empty', 'drop', 'reorder'])('manifest-bound %s ledger fails closed before rereading mixed complete/partial sources', async mode => {
  const root = space(); let jiraCalls = 0, planCalls = 0
  const request = input()
  const deps = { fixtureRoot: root, readers: {
    jira: async () => { jiraCalls++; if (jiraCalls % 2 === 0) throw new Error('later page unavailable')
      return { issues: [issue], nextPageToken: 'opaque' } },
    qaPlans: async () => { planCalls++; return { status: 'complete', runs: [], skipped: [] } },
  } }
  await captureHistory(request, deps)
  const retained = await captureHistory(request, deps)
  expect([jiraCalls, planCalls]).toEqual([4, 1])
  const original = retained.receipts.map(ref => readFileSync(join(retained.capturePath, ref.path), 'utf8'))
  const key = retained.receipts[0].path.split('/')[1], path = join(retained.capturePath, 'ledger', `${key}.json`)
  const ledger = JSON.parse(readFileSync(path))
  if (mode === 'missing') rmSync(path)
  else writeFileSync(path, JSON.stringify({ attempts: mode === 'empty' ? [] : mode === 'drop' ? ledger.attempts.slice(1) : [...ledger.attempts].reverse() }))
  await expect(captureHistory(request, deps)).rejects.toThrow('INTEGRITY_FAILURE')
  expect([jiraCalls, planCalls]).toEqual([4, 1])
  expect(retained.receipts.map(ref => readFileSync(join(retained.capturePath, ref.path), 'utf8'))).toEqual(original)
})
