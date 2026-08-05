import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { importHistoricalEvaluations } from '../lib/evaluationImporter.mjs'
import { readEvalInventory, readEvalRun } from '../lib/evalReader.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
const makeRoot = name => { const root = mkdtempSync(join(tmpdir(), name)); roots.push(root); return root }
const result = suite => ({ schema_version: 1, suite, offline: true, passed: true, suites: [{ suite, summary: { failed: 0 }, cases: [{ case_id: `${suite}-1`, passed: true }] }], mutations: [], network_attempts: [] })
const writeRun = (root, name, suite, { corrupt = false } = {}) => {
  const directory = join(root, name)
  mkdirSync(join(directory, 'traces'), { recursive: true })
  const bytes = `${JSON.stringify(result(suite), null, 2)}\n`
  writeFileSync(join(directory, 'result.json'), bytes)
  writeFileSync(join(directory, 'result-digest.txt'), corrupt ? 'bad\n' : `${createHash('sha256').update(bytes).digest('hex')}\n`)
  writeFileSync(join(directory, 'eval-report.md'), `# ${suite}\n`)
  writeFileSync(join(directory, 'eval-report.html'), `<h1>${suite}</h1>\n`)
  writeFileSync(join(directory, 'traces', `${suite}-1.json`), '{}\n')
  return directory
}
const writeEmptyEvidence = root => {
  const path = join(root, 'empty.json')
  writeFileSync(path, `${JSON.stringify({ schema_version: 1, state: 'absent', entry_count: 0 })}\n`)
  return path
}

describe('historical evaluation importer', () => {
  it('copies every valid run without changing source bytes and labels legacy policy', async () => {
    const sourceRoot = makeRoot('eval-import-source-')
    const destinationRoot = makeRoot('eval-import-destination-')
    const evidenceRoot = makeRoot('eval-import-evidence-')
    const source = writeRun(sourceRoot, 'all-1', 'all')
    writeRun(sourceRoot, 'bad', 'phase0', { corrupt: true })
    const before = readFileSync(join(source, 'result.json'))

    const manifest = await importHistoricalEvaluations({
      sourceRoot, destinationRoot, emptyEvidencePath: writeEmptyEvidence(evidenceRoot),
      now: () => '2026-08-04T00:00:00.000Z',
    })

    expect(manifest.runs).toEqual([expect.objectContaining({ run_id: 'legacy-v1-all-1', status: 'copied', policy: 'legacy-v1/non-xmind-policy' })])
    expect(manifest.rejected).toEqual([expect.objectContaining({ source_name: 'bad', code: 'DIGEST_MISMATCH' })])
    expect(readFileSync(join(source, 'result.json'))).toEqual(before)
    const inventory = await readEvalInventory({ evaluationRoot: destinationRoot })
    expect(inventory.runs).toEqual([expect.objectContaining({
      run_id: 'legacy-v1-all-1', policy: 'legacy-v1/non-xmind-policy', imported: true, 'legacy-mixed': true,
    })])
    expect((await readEvalRun({ evaluationRoot: destinationRoot, runId: 'legacy-v1-all-1' })).result.suite).toBe('all')
  })

  it('is idempotent for identical bytes and refuses an occupied mismatched target', async () => {
    const sourceRoot = makeRoot('eval-import-source-')
    const destinationRoot = makeRoot('eval-import-destination-')
    const evidenceRoot = makeRoot('eval-import-evidence-')
    writeRun(sourceRoot, 'phase0', 'phase0')
    const args = { sourceRoot, destinationRoot, emptyEvidencePath: writeEmptyEvidence(evidenceRoot) }
    await importHistoricalEvaluations(args)
    const second = await importHistoricalEvaluations(args)
    expect(second.runs[0].status).toBe('already-present')
    expect((await readEvalInventory({ evaluationRoot: destinationRoot })).runs[0]).not.toHaveProperty('legacy-mixed')
    writeFileSync(join(destinationRoot, 'legacy-v1-phase0', 'eval-report.md'), 'changed\n')
    await expect(importHistoricalEvaluations(args)).rejects.toThrow(/occupied.*differs/i)
  })

  it('requires the recorded genuine empty precondition', async () => {
    const sourceRoot = makeRoot('eval-import-source-')
    const destinationRoot = makeRoot('eval-import-destination-')
    const evidenceRoot = makeRoot('eval-import-evidence-')
    writeRun(sourceRoot, 'all-1', 'all')
    const evidence = writeEmptyEvidence(evidenceRoot)
    writeFileSync(evidence, '{"schema_version":1,"state":"ready","entry_count":1}\n')
    await expect(importHistoricalEvaluations({ sourceRoot, destinationRoot, emptyEvidencePath: evidence })).rejects.toThrow(/empty precondition/i)
  })

  it('refuses a symlink occupying an imported run destination', async () => {
    const sourceRoot = makeRoot('eval-import-source-')
    const destinationRoot = makeRoot('eval-import-destination-')
    const evidenceRoot = makeRoot('eval-import-evidence-')
    const source = writeRun(sourceRoot, 'all-1', 'all')
    symlinkSync(source, join(destinationRoot, 'legacy-v1-all-1'))
    await expect(importHistoricalEvaluations({
      sourceRoot, destinationRoot, emptyEvidencePath: writeEmptyEvidence(evidenceRoot),
    })).rejects.toThrow(/symlink/i)
  })
})
