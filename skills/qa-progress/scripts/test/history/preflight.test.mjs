import { afterEach, expect, test } from 'vitest'
import { mkdtempSync, realpathSync, readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { captureHistory } from '../../lib/history/index.mjs'
const roots = []
const root = () => { const path = realpathSync(mkdtempSync(join(tmpdir(), 'history-preflight-'))); roots.push(path); return path }
afterEach(() => roots.forEach(path => rmSync(path, { recursive: true, force: true })))
const request = { captureId: 'before-manifest', from: '2026-10-19', until: '2026-10-26', timeZone: 'Asia/Shanghai',
  actor: 'fixture', principal: 'fixture', sources: [{ sourceId: 'ai-labels' }, { sourceId: 'qa-plans' }] }
async function interruptedCapture() {
  const fixtureRoot = root(); let jira = 0, qaPlans = 0
  const deps = { fixtureRoot, readers: {
    jira: async () => { jira++; if (jira % 2 === 0) throw new Error('later page unavailable')
      return { issues: [], nextPageToken: 'opaque' } },
    qaPlans: async () => { qaPlans++; return { status: 'complete', runs: [], skipped: [] } },
  } }
  await expect(captureHistory(request, { ...deps, fault: point => {
    if (point === 'before-capture-manifest') throw new Error('crashed before first manifest')
  } })).rejects.toThrow('crashed before first manifest')
  const directory = join(fixtureRoot, 'runs', request.captureId)
  const ledgers = readdirSync(join(directory, 'ledger')).map(name => join(directory, 'ledger', name))
  const qaLedger = ledgers.find(path => JSON.parse(readFileSync(join(directory, JSON.parse(readFileSync(path)).attempts[0].path))).sourceId === 'qa-plans')
  return { deps, directory, qaLedger, counts: () => [jira, qaPlans] }
}
test.each(['missing', 'empty'])('premanifest %s later-source ledger aborts before earlier partial source reread', async mode => {
  const fixture = await interruptedCapture()
  if (mode === 'missing') rmSync(fixture.qaLedger)
  else writeFileSync(fixture.qaLedger, JSON.stringify({ attempts: [] }))
  await expect(captureHistory(request, fixture.deps)).rejects.toThrow('INTEGRITY_FAILURE')
  expect(fixture.counts()).toEqual([2, 1])
})
test('first published receipt requires its ledger even when source-completed crashed before any manifest', async () => {
  const fixtureRoot = root(), input = { ...request, sources: [{ sourceId: 'qa-plans' }] }
  let calls = 0
  const deps = { fixtureRoot, readers: { qaPlans: async () => { calls++; return { status: 'complete', runs: [], skipped: [] } } } }
  await expect(captureHistory(input, { ...deps, fault: point => {
    if (point === 'source-completed') throw new Error('crash after receipt publication')
  } })).rejects.toThrow('crash after receipt publication')
  const directory = join(fixtureRoot, 'runs', input.captureId, 'ledger')
  rmSync(join(directory, readdirSync(directory)[0]))
  await expect(captureHistory(input, deps)).rejects.toThrow('INTEGRITY_FAILURE')
  expect(calls).toBe(1)
})
