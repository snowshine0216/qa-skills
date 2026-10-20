import { afterEach, expect, test } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace } from '../collection/fixtures/workspace.mjs'
import { fcWorkspace, participation } from './fixtures/package.mjs'

// T13-03 (amendment R10 Q4): the rtt-eligible source is gone, so AC20-AC23 (its census, FC works and label status
// through the rtt view) were removed; the labels operation stays until T13-08 deletes it.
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
  const labels = (request, writer = 'fake') => runQaProgressCli([
    'labels', '--input', write(space, request), '--fixture-root', space.store,
    '--fc-fixture-root', fcRoot, '--label-writer', writer])
  return { ...space, fcRoot, labels, fc: () => fcWorkspace(fcRoot) }
}

test('AC25 fake writer supports pending/applied/uncertain; crash reconciles; misattribution corrects; real writer disabled', async () => {
  const space = rttSpace()
  const fc = await space.fc()
  await fc.save('work-x', 'RTT-1', 'blocked')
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
