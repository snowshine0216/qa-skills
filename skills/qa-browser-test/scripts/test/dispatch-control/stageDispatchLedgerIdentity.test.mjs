import { mkdtemp, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { stampDispatchAttempt, dispatchLedgerEvidence } from '../../lib/dispatch-control/dispatchRequestIdentity.mjs'
import { readStageDispatches, recordStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'

async function fixture() {
  return mkdtemp(join(await realpath(tmpdir()), 'qbt-stage-ledger-'))
}

function record(runDir, kind, task) {
  const protocolKind = kind === 'standalone' ? 'standalone_file' : 'object'
  const request = stampDispatchAttempt({ dispatch: { agentName: 'worker', args: { task } }, generation: 1 }, {
    kind: protocolKind, unitId: 'same-name', generation: 1, runDir,
  })
  return {
    stage: 'object_creation', unit_kind: kind, unit_id: 'same-name', generation: 1,
    ...dispatchLedgerEvidence(runDir, request),
  }
}

describe('stage dispatch ledger protocol identity', () => {
  it('keeps same-named standalone-file and strategy-object attempts separately', async () => {
    const runDir = await fixture()
    await recordStageDispatches(runDir, [record(runDir, 'standalone', 'file')])
    await recordStageDispatches(runDir, [record(runDir, 'object', 'object')])
    expect(await readStageDispatches(runDir, 'object_creation')).toHaveLength(2)
  })

  it('accepts exact identity replay but fails closed on conflicting evidence bytes', async () => {
    const runDir = await fixture()
    const first = record(runDir, 'object', 'first')
    await recordStageDispatches(runDir, [first])
    await expect(recordStageDispatches(runDir, [{ ...first }])).resolves.toHaveLength(1)
    await expect(recordStageDispatches(runDir, [record(runDir, 'object', 'mutated')]))
      .rejects.toMatchObject({ code: 'STAGE_DISPATCH_CONFLICT' })
  })

  it('serializes concurrent same-key writers so conflict cannot last-write-win', async () => {
    const runDir = await fixture()
    const outcomes = await Promise.allSettled([
      recordStageDispatches(runDir, [record(runDir, 'object', 'writer-a')]),
      recordStageDispatches(runDir, [record(runDir, 'object', 'writer-b')]),
    ])
    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(outcomes.find((outcome) => outcome.status === 'rejected').reason)
      .toMatchObject({ code: 'STAGE_DISPATCH_CONFLICT' })
    expect(await readStageDispatches(runDir, 'object_creation')).toHaveLength(1)
  })

  it('preserves exact idempotence when identical replays arrive concurrently', async () => {
    const runDir = await fixture()
    const exact = record(runDir, 'object', 'same')
    const outcomes = await Promise.allSettled([
      recordStageDispatches(runDir, [exact]),
      recordStageDispatches(runDir, [{ ...exact }]),
    ])
    expect(outcomes.every((outcome) => outcome.status === 'fulfilled')).toBe(true)
    expect(await readStageDispatches(runDir, 'object_creation')).toEqual([exact])
  })
})
