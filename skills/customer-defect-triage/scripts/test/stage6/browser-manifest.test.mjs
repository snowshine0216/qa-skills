import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runCli } from '../../cli.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { STAGE6_CAPTURES, STAGE6_JOURNEYS } from '../../lib/stageTrust/registry.mjs'

const commit = 'a'.repeat(40)
const tree = 'b'.repeat(40)

const report = {
  config: {
    projects: [{
      id: 'chromium',
      name: 'chromium',
      outputDir: 'output/playwright/customer-defect-triage',
      testDir: 'skills/customer-defect-triage/scripts/test/browser',
    }],
  },
  suites: [{
    title: 'browser',
    file: 'skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs',
    specs: STAGE6_JOURNEYS.map((title) => ({ title, ok: true, file: 'skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs' })),
  }],
  errors: [],
  stats: { expected: 11, unexpected: 0, flaky: 0 },
}

describe('write-stage-6-browser-manifest', () => {
  it('hashes the report, accessibility scans, and eleven captures', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cdt-manifest-'))
    const reportPath = join(dir, 'results.json')
    const accessPath = join(dir, 'accessibility.json')
    const output = join(dir, 'capture-accessibility-manifest.json')
    const scans = STAGE6_JOURNEYS.map((journey) => ({ journey, scanId: `${journey}-axe`, violations: [] }))
    await writeFile(reportPath, `${JSON.stringify(report)}\n`)
    await writeFile(accessPath, `${JSON.stringify({ schemaVersion: 'customer-defect-triage/playwright-axe-scans/v1', scans })}\n`)
    await Promise.all(STAGE6_CAPTURES.map((name) => writeFile(join(dir, name), name)))
    const result = await runCli([
      'write-stage-6-browser-manifest',
      '--exact-commit', commit,
      '--exact-tree', tree,
      '--playwright-report', reportPath,
      '--accessibility-report', accessPath,
      '--capture-dir', dir,
      '--output', output,
    ], { currentCommit: () => commit, currentTree: () => tree })
    const manifest = JSON.parse(await readFile(output, 'utf8'))
    expect(result.exitCode).toBe(0)
    expect(manifest.candidateCommit).toBe(commit)
    expect(manifest.candidateTree).toBe(tree)
    expect(Object.keys(manifest.captures)).toEqual([...STAGE6_CAPTURES])
    expect(manifest.captures['triage-desktop.png']).toBe(sha256('triage-desktop.png'))
    expect(manifest.accessibility.scanCount).toBe(11)
    expect(manifest.accessibility.seriousFindingCount).toBe(0)
  })
})
