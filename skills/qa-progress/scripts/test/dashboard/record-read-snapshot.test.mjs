import { afterEach, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { listRetainedRecords, correctRetainedRecord, readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { withRecordReadSnapshot } from '../../lib/dashboard/record-read-snapshot.mjs'
import { createRecordFixture, launchFixture, verificationItem } from './record-repair3-fixture.mjs'

const cleanup = []
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) await dispose()
})

const isBusy = error => /busy|locked/i.test(String(error?.message))
const coherent = record => {
  const latest = record.history.at(-1)
  return !latest || (latest.revision === record.revision && latest.value === record.effectiveValue &&
    record.history.length === record.revision - 1)
}
const mismatchSummary = record => ({ revision: record.revision, effectiveValue: record.effectiveValue,
  historyLength: record.history.length, lastRevision: record.history.at(-1)?.revision,
  lastValue: record.history.at(-1)?.value })

function startWriter(dbPath, recordId) {
  const script = fileURLToPath(new URL('./fixtures/record-correction-writer.mjs', import.meta.url))
  const child = spawn(process.execPath, [script, dbPath, recordId, '40'], {
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'], timeout: NODE_TIMEOUT_MS,
  })
  return { child, exited: once(child, 'exit') }
}

async function waitForReady(child) {
  for (;;) {
    const [message] = await once(child, 'message')
    if (message?.type === 'ready') return
  }
}

async function readThrough(seam, fixture, running, recordId) {
  if (seam === 'direct') return readRetainedRecord({ dbPath: fixture.dbPath, recordId })
  const suffix = seam === 'detail' ? `/api/records/${encodeURIComponent(recordId)}` : '/api/records'
  const response = await fetch(`${running.url}${suffix}`)
  if (!response.ok) return null
  const body = await response.json()
  return seam === 'detail' ? body : body.records.find(record => record.id === recordId)
}

async function prepareRace(seam) {
  const recordId = 'rtt:snapshot-race'
  const item = { ...verificationItem(recordId, 'SNAPSHOT-RACE'), note: 'Context '.repeat(150000) }
  const fixture = await createRecordFixture([item], `record-read-snapshot-${seam}`)
  cleanup.push(fixture.dispose)
  const running = await launchFixture(fixture)
  cleanup.push(running.dispose)
  const { child, exited } = startWriter(fixture.dbPath, recordId)
  let stderr = ''
  child.stderr.on('data', chunk => { stderr += chunk })
  cleanup.push(async () => {
    if (child.exitCode == null) child.kill('SIGTERM')
    await exited
  })
  await waitForReady(child)
  return { seam, recordId, fixture, running, child, exited, stderr: () => stderr }
}

async function collectRace(context) {
  let reads = 0
  let busy = 0
  let overlap = 0
  const mismatches = []
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline && context.child.exitCode == null) {
    try {
      const record = await readThrough(context.seam, context.fixture, context.running, context.recordId)
      if (!record) busy += 1
      else {
        reads += 1
        overlap += 1
        if (!coherent(record)) mismatches.push(mismatchSummary(record))
        if (record.revision >= 41) break
      }
    } catch (error) {
      if (!isBusy(error)) throw error
      busy += 1
    }
    await new Promise(resolve => setTimeout(resolve, 0))
  }
  const [exitCode] = await context.exited
  return { reads, busy, overlap, mismatches, exitCode, stderr: context.stderr() }
}

it.each(['direct', 'detail', 'list'])(
  'keeps %s reads on one committed snapshot during external writes', async seam => {
    const context = await prepareRace(seam)
    const { reads, busy, overlap, mismatches, exitCode, stderr } = await collectRace(context)

    expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: '' })
    expect({ reads, busy, overlap }).toMatchObject({ reads: expect.any(Number), busy: expect.any(Number),
      overlap: expect.any(Number) })
    expect(Math.min(reads, overlap)).toBeGreaterThan(0)
    expect(mismatches).toEqual([])
    const reopened = readRetainedRecord({ dbPath: context.fixture.dbPath, recordId: context.recordId })
    expect(reopened.revision).toBe(41)
    expect(reopened.history).toHaveLength(40)
    expect(coherent(reopened)).toBe(true)
    console.info(JSON.stringify({ seam, reads, busy, overlap, mismatches: mismatches.length,
      writerExit: exitCode, reopenedRevision: reopened.revision, reopenedHistory: reopened.history.length }))
  })

it('rolls back and closes a failed read snapshot before the next writer and reopen', async () => {
  const recordId = 'rtt:snapshot-error'
  const fixture = await createRecordFixture([verificationItem(recordId, 'SNAPSHOT-ERROR')],
    'record-read-snapshot-error')
  cleanup.push(fixture.dispose)
  expect(() => withRecordReadSnapshot(fixture.dbPath, db => {
    db.prepare('SELECT * FROM retained_records').all()
    throw new Error('INJECTED_READ_FAILURE')
  })).toThrow('INJECTED_READ_FAILURE')

  correctRetainedRecord({ dbPath: fixture.dbPath, recordId, expectedRevision: 1,
    mutationId: 'after-read-failure', value: 'ai-verify-pass', reason: 'Connection released.' })
  expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId })).toMatchObject({
    revision: 2, effectiveValue: 'ai-verify-pass',
    history: [{ mutationId: 'after-read-failure' }],
  })
})
