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
const result = (suite, nestedSuites = [suite]) => ({
  schema_version: 1, suite, offline: true, passed: true,
  suites: nestedSuites.map(nested => ({ suite: nested, summary: { failed: 0 }, cases: [{ case_id: `${nested}-1`, passed: true }] })),
  mutations: [], network_attempts: [],
})
const writeRun = (root, name, suite, { corrupt = false, nestedSuites = [suite] } = {}) => {
  const directory = join(root, name)
  mkdirSync(join(directory, 'traces'), { recursive: true })
  const bytes = `${JSON.stringify(result(suite, nestedSuites), null, 2)}\n`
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
    const source = writeRun(sourceRoot, 'all-1', 'all', { nestedSuites: ['phase0', 'phase45', 'golden'] })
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

  it('does not label an imported all run when its nested results omit Golden', async () => {
    const sourceRoot = makeRoot('eval-import-source-')
    const destinationRoot = makeRoot('eval-import-destination-')
    const evidenceRoot = makeRoot('eval-import-evidence-')
    writeRun(sourceRoot, 'all-retrieval-only', 'all', { nestedSuites: ['phase0', 'phase45'] })

    await importHistoricalEvaluations({
      sourceRoot, destinationRoot, emptyEvidencePath: writeEmptyEvidence(evidenceRoot),
    })

    expect((await readEvalInventory({ evaluationRoot: destinationRoot })).runs[0]).not.toHaveProperty('legacy-mixed')
  })

  it('classifies all plus Golden by actual content even without import metadata', async () => {
    const evaluationRoot = makeRoot('eval-live-destination-')
    writeRun(evaluationRoot, 'all-live', 'all', { nestedSuites: ['phase0', 'phase45', 'golden'] })

    expect((await readEvalInventory({ evaluationRoot })).runs[0]).toMatchObject({
      'legacy-mixed': true,
      current_retrieval: false,
    })
  })

  it('marks only single retrieval suites and retrieval-all results as current retrieval evidence', async () => {
    const evaluationRoot = makeRoot('eval-current-destination-')
    writeRun(evaluationRoot, 'all-retrieval-only', 'all', { nestedSuites: ['phase0', 'phase45'] })
    writeRun(evaluationRoot, 'retrieval-all-current', 'retrieval-all', { nestedSuites: ['phase0', 'phase45'] })
    writeRun(evaluationRoot, 'phase0-current', 'phase0')

    const byId = Object.fromEntries((await readEvalInventory({ evaluationRoot })).runs.map(run => [run.run_id, run]))
    expect(byId['all-retrieval-only'].current_retrieval).toBe(false)
    expect(byId['retrieval-all-current'].current_retrieval).toBe(true)
    expect(byId['phase0-current'].current_retrieval).toBe(true)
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
