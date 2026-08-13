import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { runCli } from '../../cli.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = resolve(here, '../fixtures/multi-generation-timeline.json')
const crashMatrix = resolve(here, '../fixtures/projection-crash-matrix.json')
const oid = 'c'.repeat(40)

const runtime = {
  currentCommit: () => oid,
  currentTree: () => oid,
}

describe('stage3 runtime commands', () => {
  it('replay-lifecycle writes a green A5 result', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'stage3-a5-'))
    const result = await runCli([
      'replay-lifecycle', '--fixture', fixture, '--crash-matrix', crashMatrix, '--output-dir', outputDir,
    ], runtime)
    const document = JSON.parse(await readFile(join(outputDir, 'result.json'), 'utf8'))
    expect(result.exitCode).toBe(0)
    expect(document).toMatchObject({
      status: 'green', candidateCommit: oid, candidateTree: oid,
      residualFindingCount: 0, replayMismatchCount: 0,
      sharedWriterViolationCount: 0, staleFencePublishCount: 0,
    })
    expect(document.segmentHighWaterMarks.length).toBeGreaterThan(0)
    expect(document.projectionGeneration).toBeTruthy()
    expect(document.generationCount).toBeGreaterThan(0)
  })

  it('render-lifecycle-review writes the E1 markdown contract', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'stage3-e1-'))
    const result = await runCli([
      'render-lifecycle-review', '--fixture', fixture, '--output-dir', outputDir,
    ], runtime)
    const markdown = await readFile(join(outputDir, 'lifecycle-review.md'), 'utf8')
    expect(result.exitCode).toBe(0)
    expect(markdown).toContain('# Lifecycle Replay Review')
    expect(markdown).toContain('## Journal Traceability')
    expect(markdown).toContain('## High-water Marks')
    expect(markdown).toContain(`candidateCommit: ${oid}`)
    expect(markdown).toContain(`candidateTree: ${oid}`)
    expect(markdown).toMatch(/status:\s*green\b/)
    expect(markdown).toContain('lifecycle: 22')
  })

  it('render-lifecycle-review prints A5 lineCounts when --replay-result is given', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'stage3-e1-a5-'))
    const replayResult = join(outputDir, 'result.json')
    await writeFile(replayResult, `${JSON.stringify({
      segmentHighWaterMarks: [
        { path: join(outputDir, 'journals', 'lifecycle.jsonl'), lineCount: 21 },
        { path: join(outputDir, 'journals', 'progress.jsonl'), lineCount: 10 },
        { path: join(outputDir, 'journals', 'delivery.jsonl'), lineCount: 9 },
      ],
    }, null, 2)}\n`)
    const result = await runCli([
      'render-lifecycle-review', '--fixture', fixture, '--output-dir', outputDir,
      '--replay-result', replayResult,
    ], runtime)
    const markdown = await readFile(join(outputDir, 'lifecycle-review.md'), 'utf8')
    expect(result.exitCode).toBe(0)
    expect(markdown).toContain('lifecycle: 21')
    expect(markdown).toContain('progress: 10')
    expect(markdown).toContain('delivery: 9')
    expect(markdown).not.toContain('lifecycle: 22')
  })
})
