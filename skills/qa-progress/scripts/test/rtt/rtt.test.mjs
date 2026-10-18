import { afterEach, expect, test } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace, PERIOD_START } from '../collection/fixtures/workspace.mjs'
import { eligibleCensus, fcWorkspace, member, participation, rttPackage } from './fixtures/package.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))

function write(space, value) {
  const path = join(space.root, `input-${Date.now()}-${Math.random()}.json`)
  writeFileSync(path, JSON.stringify(value))
  return path
}

function rttSpace() {
  const space = workspace()
  const fcRoot = join(space.root, 'fc-store'); mkdirSync(fcRoot)
  spaces.push(space)
  const collectRtt = (pkg, now = '2026-10-15T12:00:00+08:00') => runQaProgressCli([
    'collect', '--input', write(space, { now, actor: 'rtt-collector', principal: 'fixture-rtt',
      periodStart: PERIOD_START, sources: [{ sourceId: 'rtt-eligible' }] }),
    '--fixture-root', space.store, '--source-package', write(space, pkg), '--fc-fixture-root', fcRoot])
  const statusRtt = (request = {}) => runQaProgressCli([
    'status', '--input', write(space, { asOf: '2026-10-15T12:00:00+08:00', sources: [{ sourceId: 'rtt-eligible' }],
      views: ['rtt'], ...request }),
    '--fixture-root', space.store, '--fc-fixture-root', fcRoot])
  const labels = (request, writer = 'fake') => runQaProgressCli([
    'labels', '--input', write(space, request), '--fixture-root', space.store,
    '--fc-fixture-root', fcRoot, '--label-writer', writer])
  return { ...space, fcRoot, collectRtt, statusRtt, labels, fc: () => fcWorkspace(fcRoot) }
}

const workOf = (view, id) => view.works.find(item => item.workId === id)
const labelOf = (view, key) => view.labels.find(item => item.issueKey === key)

test('AC20 skipped/cannot-check/no-artifact stay visible; selector not inferred; unqualified blocks complete denominator', async () => {
  const space = rttSpace()
  expect((await space.collectRtt(eligibleCensus)).exitCode).toBe(0)
  const view = (await space.statusRtt()).rtt
  expect(view.members.map(item => item.key)).toEqual(['RTT-1', 'RTT-2', 'RTT-3', 'RTT-4'])
  expect(view.members.map(item => item.disposition)).toEqual(['eligible', 'skipped', 'cannot-check', 'no-artifact'])
  expect(view.denominator).toEqual({ state: 'unavailable', reason: 'rtt-source-unqualified' })
  expect(view.selection.inferredFrom).toEqual([])
  expect(view.selection.basis).toBe('daily-rtt-eligible')
})

test('AC21 relevant failure outranks blocked; blocked needs known prerequisite; conflict inconclusive; interrupted separate', async () => {
  const space = rttSpace()
  const fc = await space.fc()
  await fc.save('work-fail', 'RTT-1', 'fail')
  await fc.save('work-blocked', 'RTT-2', 'blocked')
  await fc.save('work-conflict', 'RTT-3', 'pass', { materialConflicts: [{ code: 'scope-conflict' }] })
  const interrupted = await runInterrupted(fc.store)
  await space.collectRtt(rttPackage([
    member(30001, 'RTT-1', 'eligible', { workIds: ['work-fail'] }),
    member(30002, 'RTT-2', 'eligible', { workIds: ['work-blocked'] }),
    member(30003, 'RTT-3', 'eligible', { workIds: ['work-conflict'] }),
    member(30004, 'RTT-4', 'eligible', { workIds: [interrupted.workId] }),
  ], { qualified: true }))
  const view = (await space.statusRtt()).rtt
  expect(workOf(view, 'work-fail')).toMatchObject({ verdict: 'failed', lifecycle: 'completed' })
  expect(workOf(view, 'work-blocked')).toMatchObject({ verdict: 'blocked', lifecycle: 'completed' })
  expect(workOf(view, 'work-conflict')).toMatchObject({ verdict: 'inconclusive' })
  expect(workOf(view, interrupted.workId)).toMatchObject({ verdict: null })
  expect(['running', 'interrupted']).toContain(workOf(view, interrupted.workId).lifecycle)
})

test('AC22 same target/scope keeps one work across attempts; daily reread adds no attempt', async () => {
  const space = rttSpace()
  const fc = await space.fc()
  await fc.save('work-same', 'RTT-1', 'fail')
  const pkg = rttPackage([member(30001, 'RTT-1', 'eligible', { workIds: ['work-same'] })], { qualified: true })
  await space.collectRtt(pkg)
  const first = (await space.statusRtt()).rtt
  await space.collectRtt(pkg)
  const second = (await space.statusRtt()).rtt
  expect(workOf(second, 'work-same').attemptCount).toBe(workOf(first, 'work-same').attemptCount)
  expect(second.issues.find(item => item.key === 'RTT-1').works).toHaveLength(1)
})

test('AC23/AC24 substantive AI failed check emits label intent; eligibility alone does not; attestation stays historical; later failure keeps label', async () => {
  const space = rttSpace()
  const fc = await space.fc()
  await fc.save('work-ai', 'RTT-1', 'fail')
  await space.collectRtt(rttPackage([
    member(30001, 'RTT-1', 'eligible', { workIds: ['work-ai'] }),
    member(30002, 'RTT-2', 'eligible'),
  ], { qualified: true }))
  const planned = await space.labels({ now: '2026-10-15T12:30:00+08:00', actor: 'label-planner',
    activities: [participation('work-ai', 'RTT-1'),
      { workId: null, issueKey: 'RTT-2', activity: 'eligibility-fetch', contributor: 'ai', substantive: false,
        evidenceRef: 'fetch:list', provenance: 'source-backed', eventTime: '2026-10-15T12:00:00+08:00' },
      participation('work-ai', 'RTT-1', { provenance: 'attested', evidenceRef: 'attestation:user-1' })] })
  expect(planned.exitCode).toBe(0)
  expect(planned.intents).toEqual([expect.objectContaining({ label: 'ai-fix-confirmation', issueKey: 'RTT-1',
    workId: 'work-ai', state: 'intended', provenance: 'source-backed' })])
  expect(planned.queued).toEqual([expect.objectContaining({ reason: 'attested-history' })])
  expect(planned.rejected).toEqual([expect.objectContaining({ reason: 'no-substantive-activity' })])
  const applied = await space.labels({ now: '2026-10-15T12:31:00+08:00', actor: 'label-planner', apply: true,
    intentIds: planned.intents.map(item => item.intentId) })
  expect(applied.receipts.at(-1)).toMatchObject({ state: 'applied', label: 'ai-fix-confirmation' })
  expect(labelOf((await space.statusRtt()).rtt, 'RTT-1')).toMatchObject({ label: 'ai-fix-confirmation', state: 'applied' })
})

test('AC25 fake writer supports pending/applied/uncertain; crash reconciles; misattribution corrects; real writer disabled', async () => {
  const space = rttSpace()
  const fc = await space.fc()
  await fc.save('work-x', 'RTT-1', 'blocked')
  await space.collectRtt(rttPackage([member(30001, 'RTT-1', 'eligible', { workIds: ['work-x'] })], { qualified: true }))
  const planned = await space.labels({ now: '2026-10-15T13:00:00+08:00', actor: 'label-planner',
    activities: [participation('work-x', 'RTT-1')] })
  const crash = await space.labels({ now: '2026-10-15T13:01:00+08:00', actor: 'label-planner', apply: true,
    intentIds: [planned.intents[0].intentId], writerFault: 'crash-after-write' })
  expect(crash.receipts.at(-1).state).toBe('uncertain')
  const reconciled = await space.labels({ now: '2026-10-15T13:02:00+08:00', actor: 'label-planner',
    reconcile: true, intentIds: [planned.intents[0].intentId] })
  expect(reconciled.receipts.at(-1).state).toBe('applied')
  const corrected = await space.labels({ now: '2026-10-15T13:03:00+08:00', actor: 'label-planner',
    correct: [{ intentId: planned.intents[0].intentId, reason: 'proven-misattribution', evidenceRef: 'review:wrong-issue' }] })
  expect(corrected.receipts[0]).toMatchObject({ state: 'corrected', historyRetained: true })
  const real = await space.labels({ now: '2026-10-15T13:04:00+08:00', actor: 'label-planner', apply: true,
    intentIds: [planned.intents[0].intentId] }, 'real')
  expect(real).toMatchObject({ exitCode: 3, error: 'LABEL_WRITER_DISABLED' })
})

async function runInterrupted(store) {
  const { runFixConfirmation } = await import('../../../../fix-confirmation/scripts/lib/domains/confirmation/workflow.mjs')
  const target = { artifact: 'rtt-build', environment: 'library-rtt', configuration: 'cfg-1' }
  return runFixConfirmation({
    apiVersion: 'q4-workflow/v1', workId: 'work-interrupted', sourceKey: 'fixture:fc:interrupted',
    actor: 'fixture-operator', permitted: true, taskKind: 'customer-defect', jiraKey: 'RTT-4',
    symptom: 'Prompt fails', expectedBehavior: 'Prompt succeeds', scope: 'authorized fixture checks', target,
    checks: [{ id: 'repro', purpose: 'original-symptom', required: true, applicable: true, oracle: 'Prompt succeeds',
      applicabilitySource: 'fixture' }] }, {
    store, clock: () => '2026-10-15T11:00:00+08:00',
    executor: async () => { throw new Error('EXECUTION_OR_STORE_FAILURE') } })
}
