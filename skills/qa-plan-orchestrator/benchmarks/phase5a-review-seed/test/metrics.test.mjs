import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { collectPhase5aMetrics } from '../lib/metrics.mjs'

describe('collectPhase5aMetrics wall time', () => {
  it('does not double-count duration_ms when start/end already measured the attempt', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'phase5a-metrics-'))
    const lines = [
      {
        phase_id: 'phase5a',
        event: 'start',
        attempt: 1,
        ts: '2026-08-04T12:00:00.000Z',
        usage: { input: 10, output: 5 },
      },
      {
        phase_id: 'phase5a',
        event: 'end',
        attempt: 1,
        ts: '2026-08-04T12:00:10.000Z',
        duration_ms: 10000,
        usage: { input: 10, output: 5 },
      },
    ]
    await writeFile(join(runDir, 'cost_events.jsonl'), `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`)
    const metrics = await collectPhase5aMetrics(runDir)
    expect(metrics.wall_time_ms).toBe(10000)
  })

  it('uses duration_ms when start/end pair is absent', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'phase5a-metrics-dur-'))
    await writeFile(
      join(runDir, 'cost_events.jsonl'),
      `${JSON.stringify({
        phase_id: 'phase5a',
        duration_ms: 4200,
        usage: { input: 1, output: 1 },
      })}\n`,
    )
    const metrics = await collectPhase5aMetrics(runDir)
    expect(metrics.wall_time_ms).toBe(4200)
  })
})
