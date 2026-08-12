import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { refreshTrialRunReport } from '../../lib/campaign/productionQpoRuntime.mjs'

const roots = []
const json = value => `${JSON.stringify(value, null, 2)}\n`

afterEach(() => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('plan-quality trial run report publication', () => {
  it('refreshes only run_report.json and leaves QPO lifecycle evidence byte-identical', async () => {
    const root = await mkdtemp(join(tmpdir(), 'trial-run-report-'))
    roots.push(root)
    const qpoRunDir = join(root, 'qpo')
    await mkdir(qpoRunDir)
    const files = {
      'run.json': json({ run_key: 'trial-1', started_at: '2026-08-12T00:00:00.000Z', finalized_at: null, version_at_start: '0.15.90.0' }),
      'task.json': json({ run_key: 'trial-1', feature_id: 'BCVE-6124', current_phase: 'phase_5a_review_refactor' }),
      'trace.jsonl': `${JSON.stringify({ kind: 'stage', stage: 'phase5a', attempt: 1, lifecycle: 'open', ts: '2026-08-12T00:00:00.000Z' })}\n`,
      'cost_events.jsonl': `${JSON.stringify({ kind: 'start', stage: 'phase5a', attempt: 1, lifecycle: 'open', timestamp: '2026-08-12T00:00:00.000Z' })}\n`,
    }
    await Promise.all(Object.entries(files).map(([name, bytes]) => writeFile(join(qpoRunDir, name), bytes)))

    const result = refreshTrialRunReport({ qpoRunDir, generatedAt: '2026-08-12T01:00:00.000Z' })

    expect(result.reportPath).toBe(join(qpoRunDir, 'run_report.json'))
    expect(result.durablePath).toBeNull()
    expect(JSON.parse(await readFile(result.reportPath, 'utf8'))).toMatchObject({
      generated_at: '2026-08-12T01:00:00.000Z',
      run: { run_key: 'trial-1' },
      stages: expect.arrayContaining([expect.objectContaining({ stage: 'phase5a', outcome: 'paused' })]),
    })
    await Promise.all(Object.entries(files).map(async ([name, bytes]) => {
      expect(await readFile(join(qpoRunDir, name), 'utf8')).toBe(bytes)
    }))
  })
})
