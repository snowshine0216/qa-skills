// Recovery can invoke runPhase.mjs directly, bypassing run.sh's cost close.
// These tests pin that a successful runPhaseCli still writes a cost end for an
// open phase attempt, while a spawn pause does not.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildCloseEvent, buildOpenEvent } from '../../../../lib/cost-tracker/lifecycle.mjs'
import { readEvents } from '../lib/cost/costTrackerHookRunDir.mjs'
import { OrchestratorSpawnSignal } from '../lib/spawnAgents.mjs'

vi.mock('../lib/cli/phaseDispatch.mjs', () => ({
  dispatchPhase: vi.fn(),
}))

const { dispatchPhase } = await import('../lib/cli/phaseDispatch.mjs')
const { runPhaseCli } = await import('./runPhase.mjs')

const OPEN_AT = '2026-08-19T00:00:00.000Z'
const CLOSE_AT = '2026-08-19T00:01:00.000Z'

function seedPhase7Cost(runDir, { closed = false } = {}) {
  const events = [
    buildOpenEvent({ stage: 'phase7', attempt: 1, timestamp: OPEN_AT }),
  ]
  if (closed) {
    events.push(buildCloseEvent({ stage: 'phase7', attempt: 1, timestamp: CLOSE_AT }))
  }
  writeFileSync(
    join(runDir, 'cost_events.jsonl'),
    events.map((event) => JSON.stringify(event)).join('\n') + '\n',
  )
}

function phase7Ends(events) {
  return events.filter((event) => event.stage === 'phase7' && event.kind === 'end')
}

describe('runPhaseCli — cost recovery close', () => {
  let exitSpy
  let stdoutSpy

  beforeEach(() => {
    dispatchPhase.mockReset()
    dispatchPhase.mockResolvedValue(undefined)
    exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called')
    })
    stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('appends a cost end/close for an open phase7 attempt after successful dispatch', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runphase-cost-recovery-'))
    seedPhase7Cost(runDir)
    try {
      await runPhaseCli(['phase7', 'BCIN-9122', runDir])
      const ends = phase7Ends(await readEvents(runDir))
      expect(ends).toHaveLength(1)
      expect(ends[0]).toMatchObject({ kind: 'end', stage: 'phase7', attempt: 1, lifecycle: 'close' })
      expect(exitSpy).not.toHaveBeenCalled()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does not append a cost end when dispatch throws OrchestratorSpawnSignal', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runphase-cost-spawn-'))
    seedPhase7Cost(runDir)
    const manifestPath = '/tmp/bcin-9122-spawn-manifest.json'
    dispatchPhase.mockRejectedValue(new OrchestratorSpawnSignal(manifestPath))
    try {
      await expect(runPhaseCli(['phase7', 'BCIN-9122', runDir])).rejects.toThrow('process.exit called')
      expect(phase7Ends(await readEvents(runDir))).toEqual([])
      const writeCalls = stdoutSpy.mock.calls.map((call) => call[0])
      expect(writeCalls.some((line) => line === `SPAWN_MANIFEST: ${manifestPath}\n`)).toBe(true)
      expect(exitSpy).toHaveBeenCalledWith(0)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does not append a duplicate end when the phase7 cost attempt is already closed', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runphase-cost-closed-'))
    seedPhase7Cost(runDir, { closed: true })
    try {
      await runPhaseCli(['phase7', 'BCIN-9122', runDir])
      const ends = phase7Ends(await readEvents(runDir))
      expect(ends).toHaveLength(1)
      expect(ends[0]).toMatchObject({
        kind: 'end',
        stage: 'phase7',
        attempt: 1,
        lifecycle: 'close',
        timestamp: CLOSE_AT,
      })
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
