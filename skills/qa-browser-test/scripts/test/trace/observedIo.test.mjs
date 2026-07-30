// Files the run ACTUALLY wrote, recorded as observations rather than as promises.
//
// On BCIN-8194 the trace declared 5 distinct paths across 107 io records, so 440 of
// 458 files in the run directory rendered `undeclared` — the completeness gate
// could promise nothing about almost everything the run produced.
//
// The fix is NOT to declare them. `stageDeclaredIo.mjs`'s own header states the
// rule: a guessed path is strictly worse than no declaration, because
// declared-and-absent is a violation, and a permanent false violation teaches a
// reader to ignore the check. Most of what a run writes has no knowable path up
// front — shard ids, unit ids, content-addressed names.
//
// So these rows carry `declared: false`. `traceEvidence` promotes only
// `declared === true` to a gate promise (`completenessChecks.mjs`), so an observed
// row raises ledger coverage and can never manufacture a violation. It says "the
// run wrote this, here is its size and hash", which is a fact, rather than "a stage
// promised this", which would be an invention.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordObservedOutputs } from '../../lib/trace/observedIo.mjs'
import { buildArtifactLedger } from '../../../../../lib/run-trace/artifactLedger.mjs'
import { traceEvidence } from '../../../../../lib/run-trace/completenessChecks.mjs'

let runDir

const ioRows = () => {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((record) => record.kind === 'io')
}

const write = (name, body) => {
  const path = join(runDir, name)
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, body, 'utf8')
  return path
}

beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-observed-io-')) })
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

describe('recordObservedOutputs', () => {
  it('records one row per path, with its size and hash', async () => {
    const path = write('cost_report.json', '{"total":1}')
    await recordObservedOutputs(runDir, { stage: 'final_report', attempt: 1, paths: [path] })

    const [row] = ioRows()
    expect(row).toMatchObject({
      kind: 'io', stage: 'final_report', attempt: 1, direction: 'out', declared: false, present: true,
    })
    expect(row.bytes).toBe(11)
    expect(row.sha256).toBe(createHash('sha256').update('{"total":1}').digest('hex'))
  })

  // The whole point: coverage without promises.
  it('never becomes a gate promise, so it cannot manufacture a violation', async () => {
    await recordObservedOutputs(runDir, { stage: 'final_report', attempt: 1, paths: [write('a.json', '{}')] })
    rmSync(join(runDir, 'a.json'))

    // Even with the file now gone, an observed row is not a declared output.
    expect(traceEvidence(ioRows()).declaredOut).toEqual([])
  })

  it('lands the path in the artifact ledger as undeclared-but-known', async () => {
    const path = write('run_usage.json', '{"input":10}')
    await recordObservedOutputs(runDir, { stage: 'final_report', attempt: 1, paths: [path] })

    const [entry] = buildArtifactLedger({ traceRecords: ioRows() })
    expect(entry.path).toBe(path)
    expect(entry.declared).toBe(false)
    expect(entry.present).toBe(true)
    expect(entry.bytes).toBe(12)
  })

  it('records several paths in one call', async () => {
    const paths = [write('a.json', 'a'), write('b/c.json', 'bc'), write('d.md', 'ddd')]
    await recordObservedOutputs(runDir, { stage: 'execution', attempt: 2, paths })
    expect(ioRows().map((row) => row.path)).toEqual(paths)
  })

  // A path the caller expected and that is not there is worth a row: `present:
  // false` with a null size is "we looked and it was not there", which is a fact
  // about the run. `bytes: 0` would claim a real empty file — a different and much
  // quieter failure.
  it('records an absent path as present:false with no measurements', async () => {
    await recordObservedOutputs(runDir, { stage: 'execution', attempt: 1, paths: [join(runDir, 'never.json')] })

    const [row] = ioRows()
    expect(row.present).toBe(false)
    expect(row.bytes).toBeNull()
    expect(row.sha256).toBeNull()
  })

  it('records a genuinely empty file as zero bytes, not as absent', async () => {
    await recordObservedOutputs(runDir, { stage: 'execution', attempt: 1, paths: [write('empty.json', '')] })

    const [row] = ioRows()
    expect(row.present).toBe(true)
    expect(row.bytes).toBe(0)
  })
})

// Same negative contract as the rest of the channel: an instrumentation call that
// throws would convert a bookkeeping problem into a dead stage.
describe('recordObservedOutputs — never throws', () => {
  it.each([
    ['no paths', { paths: [] }],
    ['a null paths list', { paths: null }],
    ['a list holding null and empty strings', { paths: [null, '', undefined] }],
    ['a path that is a directory', { paths: [tmpdir()] }],
  ])('%s', async (_label, over) => {
    await expect(recordObservedOutputs(runDir, { stage: 'execution', attempt: 1, ...over }))
      .resolves.toBeUndefined()
  })

  it('writes no row for a null or empty path rather than one for ""', async () => {
    await recordObservedOutputs(runDir, { stage: 'execution', attempt: 1, paths: [null, ''] })
    expect(ioRows()).toHaveLength(0)
  })

  it('never throws when the run directory does not exist', async () => {
    await expect(recordObservedOutputs(join('/nonexistent', 'run'), { stage: 'x', attempt: 1, paths: ['/tmp/a'] }))
      .resolves.toBeUndefined()
  })
})
