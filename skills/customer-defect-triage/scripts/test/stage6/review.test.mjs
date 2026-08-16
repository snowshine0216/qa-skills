import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runCli } from '../../cli.mjs'
import { STAGE6_IMPLEMENTED_COMMANDS } from '../../lib/stage6/runtime.mjs'
import { validEvidenceProfile } from '../../lib/stageTrust/profiles.mjs'
import { STAGE6_CAPTURES } from '../../lib/stageTrust/registry.mjs'

const commit = 'a'.repeat(40)
const tree = 'b'.repeat(40)
const runtime = { currentCommit: () => commit, currentTree: () => tree }

const mutationReport = {
  schemaVersion: 'customer-defect-triage/assignment-command-replay/v1',
  candidateCommit: commit,
  candidateTree: tree,
  status: 'green',
  residualFindingCount: 0,
  metrics: { caseCount: 9 },
  duplicateLogicalMovementCount: 0,
  duplicateCommentWriteCount: 0,
  staleFenceWriteCount: 0,
  unreconciledSuccessCount: 0,
  commandJournalSha256: 'c'.repeat(64),
  reconciliationSha256: 'd'.repeat(64),
}

const deliveryReport = {
  schemaVersion: 'customer-defect-triage/notification-delivery-replay/v1',
  candidateCommit: commit,
  candidateTree: tree,
  status: 'green',
  residualFindingCount: 0,
  metrics: { deliveredCount: 4 },
  duplicateLogicalDeliveryCount: 0,
  missingWeekendSummaryCount: 0,
  crossChannelReceiptLeakCount: 0,
  deliveryOutboxSha256: 'e'.repeat(64),
  inclusionReconciliationSha256: 'f'.repeat(64),
}

const seed = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cdt-stage6-e1-'))
  const playwrightDir = join(dir, 'playwright')
  await mkdir(playwrightDir, { recursive: true })
  await Promise.all(STAGE6_CAPTURES.map((name) => writeFile(join(playwrightDir, name), name)))
  const mutationPath = join(dir, 'mutation.json')
  const deliveryPath = join(dir, 'delivery.json')
  await writeFile(mutationPath, `${JSON.stringify(mutationReport, null, 2)}\n`)
  await writeFile(deliveryPath, `${JSON.stringify(deliveryReport, null, 2)}\n`)
  return { dir, playwrightDir, mutationPath, deliveryPath, outputDir: join(dir, 'E1') }
}

describe('render-stage-6-review', () => {
  it('is a registered Stage 6 command with help', async () => {
    const help = await runCli(['help'], runtime)
    expect(STAGE6_IMPLEMENTED_COMMANDS).toContain('render-stage-6-review')
    expect(help.exitCode).toBe(0)
    expect(help.stdout).toContain('render-stage-6-review')
    expect(help.stdout).toContain('--playwright-dir')
    expect(help.stdout).toContain('--mutation-report')
    expect(help.stdout).toContain('--delivery-report')
    expect(help.stdout).toContain('--output-dir')
  })

  it('rejects missing required flags as a usage error', async () => {
    const result = await runCli(['render-stage-6-review'], runtime)
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('render-stage-6-review requires --playwright-dir')
    expect(result.stderr).toContain('--mutation-report')
    expect(result.stderr).toContain('--delivery-report')
    expect(result.stderr).toContain('--output-dir')
  })

  it('writes a green browser command delivery review from playwright and replay reports', async () => {
    const { playwrightDir, mutationPath, deliveryPath, outputDir } = await seed()
    const result = await runCli([
      'render-stage-6-review',
      '--playwright-dir', playwrightDir,
      '--mutation-report', mutationPath,
      '--delivery-report', deliveryPath,
      '--output-dir', outputDir,
    ], runtime)
    const path = join(outputDir, 'browser-command-delivery-review.md')
    const markdown = await readFile(path, 'utf8')
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain(path)
    expect(validEvidenceProfile('stage6-browser-review', markdown, commit, tree, 0)).toBe(true)
    expect(markdown).toContain('# Browser Command Delivery Review')
    expect(markdown).toContain('## Playwright')
    expect(markdown).toContain('## Assignment evidence')
    expect(markdown).toContain('## Delivery receipts')
    expect(markdown).toContain(`candidateCommit: ${commit}`)
    expect(markdown).toContain(`candidateTree: ${tree}`)
    expect(markdown).toMatch(/status:\s*green\b/)
    for (const name of STAGE6_CAPTURES) expect(markdown).toContain(name)
    expect(markdown).toContain(mutationReport.commandJournalSha256)
    expect(markdown).toContain(mutationReport.reconciliationSha256)
    expect(markdown).toContain(deliveryReport.deliveryOutboxSha256)
    expect(markdown).toContain(deliveryReport.inclusionReconciliationSha256)
    expect(markdown).toContain('duplicateLogicalMovementCount: 0')
    expect(markdown).toContain('duplicateLogicalDeliveryCount: 0')
  })
})
