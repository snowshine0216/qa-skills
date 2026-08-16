import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { runCli } from '../../cli.mjs'
import { evaluateRetentionVerification } from '../../lib/retention/verify.mjs'

const FIXTURE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../fixtures/redaction-retention-boundaries.json',
)
const oid = 'c'.repeat(40)
const tree = 'd'.repeat(40)
const runtime = {
  currentCommit: () => oid,
  currentTree: () => tree,
}
const tempDir = (label) => mkdtemp(join(tmpdir(), `retention-${label}-`))
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))

describe('verify-retention', () => {
  it('requires --fixture and --output-dir', async () => {
    const result = await runCli(['verify-retention'], runtime)
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toMatch(/--fixture/)
    expect(result.stderr).toMatch(/--output-dir/)
  })

  it('writes a green A4 result from the boundary fixture into a temp dir', async () => {
    const outputDir = await tempDir('a4')
    const result = await runCli([
      'verify-retention', '--fixture', FIXTURE, '--output-dir', outputDir,
    ], runtime)
    const document = await readJson(join(outputDir, 'result.json'))
    const manifestText = await readFile(join(outputDir, 'deletion-manifest.jsonl'), 'utf8')

    expect(result.exitCode).toBe(0)
    expect(document).toMatchObject({
      schemaVersion: 'customer-defect-triage/retention-verification/v1',
      candidateCommit: oid,
      candidateTree: tree,
      status: 'green',
      residualFindingCount: 0,
      retentionPolicyMismatchCount: 0,
      unresolvedHoldDeletionCount: 0,
      deletedContentLeakCount: 0,
      diskPolicyShorteningCount: 0,
      retentionHorizons: '90d/400d/24m',
    })
    expect(document.metrics).toEqual(expect.any(Object))
    expect(JSON.stringify(document)).not.toContain('synthetic-token')
    expect(JSON.stringify(document)).not.toContain('INC99999')
    expect(JSON.stringify(document)).not.toContain('Acme')
    expect(manifestText).not.toContain('INC99999')
    expect(manifestText).not.toContain('synthetic-token')
    expect(outputDir).not.toMatch(/\.qa-skills/)
    expect(outputDir).not.toContain(`${resolve(FIXTURE, '../../../../../../../')}/output/`)
  })

  it('counts leaked deleted content and hold deletions', async () => {
    const dir = await tempDir('leaks')
    const fixturePath = join(dir, 'leaky-fixture.json')
    const source = await readJson(FIXTURE)
    const held = source.artifacts.find((row) => row.id === 'trace-held-investigation')
    expect(evaluateRetentionVerification(source, {
      eligible: [held],
      kept: [],
      quarantined: [],
      manifest: {
        schemaVersion: 'customer-defect-triage/deletion-manifest/v1',
        body: 'raw comment body about INC99999',
        count: 1,
        hashes: ['3'.repeat(64)],
      },
      policyShortened: false,
      retentionHorizons: '90d/400d/24m',
    })).toMatchObject({
      unresolvedHoldDeletionCount: 1,
      deletedContentLeakCount: 1,
    })
    await writeFile(fixturePath, `${JSON.stringify({
      ...source,
      deletionManifests: [
        ...source.deletionManifests,
        {
          schemaVersion: 'customer-defect-triage/deletion-manifest/v1',
          class: 'detailed-sanitized',
          body: 'raw comment body about INC99999',
          count: 1,
          hashes: ['3'.repeat(64)],
        },
      ],
    }, null, 2)}\n`)
    const outputDir = join(dir, 'out')
    const result = await runCli([
      'verify-retention', '--fixture', fixturePath, '--output-dir', outputDir,
    ], runtime)
    const document = await readJson(join(outputDir, 'result.json'))

    expect(result.exitCode).toBe(3)
    expect(document.status).toBe('red')
    expect(document.deletedContentLeakCount).toBeGreaterThan(0)
    expect(document.unresolvedHoldDeletionCount).toBe(0)
  })
})
