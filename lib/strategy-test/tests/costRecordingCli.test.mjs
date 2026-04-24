import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeTextAtomic, runStrategyTestCostCli } from '../costRecordingCli.mjs'

describe('costRecordingCli atomic writers', () => {
  it('preserves the previous file contents when rename fails', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'strategy-test-atomic-'))
    const reportPath = join(runDir, 'cost_report.md')

    try {
      await writeFile(reportPath, 'old report\n', 'utf8')

      await expect(writeTextAtomic(reportPath, 'new report\n', {
        move: async () => {
          throw new Error('rename failed')
        },
      })).rejects.toThrow('rename failed')

      await expect(readFile(reportPath, 'utf8')).resolves.toBe('old report\n')
      await expect(readFile(`${reportPath}.tmp`, 'utf8')).resolves.toBe('new report\n')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('preserves the previous file contents when the temp write fails', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'strategy-test-atomic-'))
    const reportPath = join(runDir, 'cost_report.md')

    try {
      await writeFile(reportPath, 'old report\n', 'utf8')

      await expect(writeTextAtomic(reportPath, 'new report\n', {
        write: async () => {
          throw new Error('write failed')
        },
      })).rejects.toThrow('write failed')

      await expect(readFile(reportPath, 'utf8')).resolves.toBe('old report\n')
      await expect(readFile(`${reportPath}.tmp`, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})

describe('idempotent start / end', () => {
  let runDir
  const stdout = { write() {} }
  const stderr = { chunks: [], write(x) { this.chunks.push(x) } }

  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-idem-'))
    stderr.chunks.length = 0
    await runStrategyTestCostCli(['init', runDir], { stdout, stderr })
  })
  afterEach(async () => { await rm(runDir, { recursive: true, force: true }) })

  const readEventLines = async () => {
    const raw = await readFile(join(runDir, 'cost_events.jsonl'), 'utf8')
    return raw.split('\n').filter(Boolean).map((l) => JSON.parse(l))
  }

  it('second start for an already-open stage is a no-op', async () => {
    await runStrategyTestCostCli(['start', runDir, 'consolidate findings'], { stdout, stderr, now: () => 't1' })
    const exit = await runStrategyTestCostCli(['start', runDir, 'consolidate findings'], { stdout, stderr, now: () => 't2' })
    expect(exit).toBe(0)
    const events = await readEventLines()
    const starts = events.filter((e) => e.kind === 'start' && e.stage === 'consolidate findings')
    expect(starts).toHaveLength(1)
  })

  it('end after end is a no-op for the same stage', async () => {
    await runStrategyTestCostCli(['start', runDir, 's'], { stdout, stderr, now: () => 't1' })
    await runStrategyTestCostCli(['end', runDir, 's'], { stdout, stderr, now: () => 't2' })
    const exit = await runStrategyTestCostCli(['end', runDir, 's'], { stdout, stderr, now: () => 't3' })
    expect(exit).toBe(0)
    const events = await readEventLines()
    const ends = events.filter((e) => e.kind === 'end' && e.stage === 's')
    expect(ends).toHaveLength(1)
  })

  it('start of a new stage after closing the previous stage still appends', async () => {
    await runStrategyTestCostCli(['start', runDir, 'a'], { stdout, stderr, now: () => 't1' })
    await runStrategyTestCostCli(['end', runDir, 'a'], { stdout, stderr, now: () => 't2' })
    await runStrategyTestCostCli(['start', runDir, 'b'], { stdout, stderr, now: () => 't3' })
    const events = await readEventLines()
    const starts = events.filter((e) => e.kind === 'start')
    expect(starts.map((e) => e.stage)).toEqual(['a', 'b'])
  })
})
