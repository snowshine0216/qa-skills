// Check 3.6: every `.patch` gets an io record, and `index.md` really maps the
// traceability table to files on disk.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  compareChangeSetRecall,
  orderPatchNames,
  rawDiffDirName,
  reconcileRawDiffIndex,
  recordRawDiffArtifacts,
} from '../../lib/evidence/rawDiffLedger.mjs'

const FEATURE = 'BCIN-8194'

const TRACEABILITY = `## GitHub Traceability

| change_id | source | component |
| --- | --- | --- |
| PR-23871 | pull_request | subscription editor |
| PR-16260 | pull_request | strings |
`

const INDEX = `# Raw Diff Index: ${FEATURE}

| change_id | source | file | part | parts | bytes | total_bytes | split | appliable | oversize | traceability_row |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PR-23871 | pull_request | PR-23871.part01.patch | 1 | 2 | 900 | 1800 | file_boundary | true | false | PR-23871 |
| PR-23871 | pull_request | PR-23871.part02.patch | 2 | 2 | 900 | 1800 | file_boundary | true | false | PR-23871 |
| PR-16260 | pull_request | PR-16260.patch | 1 | 1 | 120 | 120 | none | true | false | PR-16260 |
`

describe('orderPatchNames', () => {
  it('keeps only patches and puts part01 before part02', () => {
    expect(orderPatchNames(['index.md', 'PR-1.part02.patch', 'PR-1.part01.patch', 'notes.txt']))
      .toEqual(['PR-1.part01.patch', 'PR-1.part02.patch'])
  })

  it('tolerates an absent list', () => {
    expect(orderPatchNames(undefined)).toEqual([])
  })
})

describe('reconcileRawDiffIndex — the map has to actually connect', () => {
  it('passes when every change is indexed and every index row has its file', () => {
    const outcome = reconcileRawDiffIndex({
      traceabilityText: TRACEABILITY,
      indexText: INDEX,
      patchNames: ['PR-23871.part01.patch', 'PR-23871.part02.patch', 'PR-16260.patch', 'index.md'],
    })
    expect(outcome.failures).toEqual([])
    expect(outcome.changeIds).toEqual(['PR-23871', 'PR-16260'])
  })

  it('names a change that has a traceability row but no index row', () => {
    const outcome = reconcileRawDiffIndex({
      traceabilityText: TRACEABILITY,
      indexText: INDEX.replace(/^\| PR-16260 .*$/m, ''),
      patchNames: ['PR-23871.part01.patch', 'PR-23871.part02.patch'],
    })
    expect(outcome.failures.join(' ')).toMatch(/PR-16260 has a traceability row but no raw-diff index row/)
  })

  it('names an index row whose patch file is missing from disk', () => {
    const outcome = reconcileRawDiffIndex({
      traceabilityText: TRACEABILITY,
      indexText: INDEX,
      patchNames: ['PR-23871.part01.patch', 'PR-23871.part02.patch'],
    })
    expect(outcome.failures.join(' ')).toMatch(/PR-16260 is indexed but no PR-16260\.patch/)
  })

  it('names a patch on disk that no index row points to', () => {
    const outcome = reconcileRawDiffIndex({
      traceabilityText: TRACEABILITY,
      indexText: INDEX,
      patchNames: ['PR-23871.part01.patch', 'PR-23871.part02.patch', 'PR-16260.patch', 'PR-99999.patch'],
    })
    expect(outcome.failures.join(' ')).toMatch(/PR-99999\.patch is on disk but no index row names PR-99999/)
  })

  it('accepts the legitimately-empty shape with no failures', () => {
    const outcome = reconcileRawDiffIndex({
      traceabilityText: '## GitHub Traceability\n\n| change_id |\n| --- |\n\n_no matching changes found_\n',
      indexText: `# Raw Diff Index: ${FEATURE}\n\n_no raw diffs captured_\n`,
      patchNames: [],
    })
    expect(outcome.failures).toEqual([])
    expect(outcome.changeIds).toEqual([])
  })

  it('is pure and survives absent inputs', () => {
    expect(reconcileRawDiffIndex().failures).toEqual([])
    expect(reconcileRawDiffIndex({ traceabilityText: TRACEABILITY, indexText: INDEX, patchNames: ['PR-23871.part01.patch', 'PR-23871.part02.patch', 'PR-16260.patch'] }))
      .toEqual(reconcileRawDiffIndex({ traceabilityText: TRACEABILITY, indexText: INDEX, patchNames: ['PR-23871.part01.patch', 'PR-23871.part02.patch', 'PR-16260.patch'] }))
  })
})

describe('recordRawDiffArtifacts — one io record per patch', () => {
  let runDir

  const trace = () => readFileSync(join(runDir, 'trace.jsonl'), 'utf8')
    .split('\n').filter(Boolean).map((line) => JSON.parse(line))

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-rawledger-'))
    mkdirSync(join(runDir, 'context', rawDiffDirName(FEATURE)), { recursive: true })
  })

  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  const writePatch = (name, body) =>
    writeFileSync(join(runDir, 'context', rawDiffDirName(FEATURE), name), body, 'utf8')

  it('records one row per patch, in part order', async () => {
    writePatch('PR-1.part02.patch', 'second')
    writePatch('PR-1.part01.patch', 'first')
    const recorded = await recordRawDiffArtifacts({ runDir, featureId: FEATURE })
    expect(recorded.map((path) => path.split('/').pop()))
      .toEqual(['PR-1.part01.patch', 'PR-1.part02.patch'])

    const io = trace().filter((record) => record.kind === 'io')
    expect(io).toHaveLength(2)
    expect(io.every((record) => record.stage === 'phase1' && record.direction === 'out')).toBe(true)
  })

  it('records real bytes and a real sha256, not placeholders', async () => {
    const body = 'diff --git a/x b/x\n'
    writePatch('PR-1.patch', body)
    await recordRawDiffArtifacts({ runDir, featureId: FEATURE })
    const [record] = trace().filter((entry) => entry.kind === 'io')
    expect(record.bytes).toBe(Buffer.byteLength(body, 'utf8'))
    expect(record.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(record.present).toBe(true)
  })

  it('marks the parts undeclared — the part count is not knowable in advance', async () => {
    writePatch('PR-1.patch', 'x')
    await recordRawDiffArtifacts({ runDir, featureId: FEATURE })
    expect(trace().filter((entry) => entry.kind === 'io')[0].declared).toBe(false)
  })

  it('ignores index.md — it is declared statically, not here', async () => {
    writePatch('PR-1.patch', 'x')
    writeFileSync(join(runDir, 'context', rawDiffDirName(FEATURE), 'index.md'), '# index\n', 'utf8')
    const recorded = await recordRawDiffArtifacts({ runDir, featureId: FEATURE })
    expect(recorded).toHaveLength(1)
  })

  it('writes nothing and does not throw when the directory is absent', async () => {
    const bare = mkdtempSync(join(tmpdir(), 'qpo-bare-'))
    await expect(recordRawDiffArtifacts({ runDir: bare, featureId: FEATURE })).resolves.toEqual([])
    rmSync(bare, { recursive: true, force: true })
  })

  it('writes nothing when the directory exists but holds no patches', async () => {
    await expect(recordRawDiffArtifacts({ runDir, featureId: FEATURE })).resolves.toEqual([])
  })
})

describe('compareChangeSetRecall — check 3.7', () => {
  const golden = JSON.parse(readFileSync(
    join(import.meta.dirname, 'fixtures', 'github_change_set_BCIN-8194.golden.json'), 'utf8'))

  const table = (ids) => ['## GitHub Traceability', '', '| change_id | source |', '| --- | --- |',
    ...ids.map((id) => `| ${id} | pull_request |`), ''].join('\n')

  it('the golden fixture holds the pilot run\'s 21 distinct changes', () => {
    expect(golden.change_ids).toHaveLength(21)
    expect(new Set(golden.change_ids).size).toBe(21)
  })

  it('passes when a later run rediscovers every golden change', () => {
    const outcome = compareChangeSetRecall({
      goldenChangeIds: golden.change_ids, traceabilityText: table(golden.change_ids),
    })
    expect(outcome).toMatchObject({ ok: true, missing: [], goldenCount: 21 })
  })

  it('fails, naming the drop, when a later run loses a change', () => {
    const outcome = compareChangeSetRecall({
      goldenChangeIds: golden.change_ids,
      traceabilityText: table(golden.change_ids.filter((id) => id !== 'PR-23871')),
    })
    expect(outcome.ok).toBe(false)
    expect(outcome.missing).toEqual(['PR-23871'])
  })

  it('treats extras as a report, not a miss — the widened key set may find more', () => {
    const outcome = compareChangeSetRecall({
      goldenChangeIds: golden.change_ids,
      traceabilityText: table([...golden.change_ids, 'PR-99999']),
    })
    expect(outcome.ok).toBe(true)
    expect(outcome.extra).toEqual(['PR-99999'])
  })

  it('reports every golden change missing against an empty result', () => {
    const outcome = compareChangeSetRecall({ goldenChangeIds: golden.change_ids, traceabilityText: '' })
    expect(outcome.ok).toBe(false)
    expect(outcome.missing).toHaveLength(21)
  })
})
