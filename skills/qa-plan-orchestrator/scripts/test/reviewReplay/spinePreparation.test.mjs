import { chmod, mkdtemp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { deterministicObligationId } from '../../lib/spineEvidence/sourceObligations.mjs'
import { canonicalJsonBytes, sha256 } from '../../lib/spineEvidence/spineCoverageReceipt.mjs'

const writeJson = async (path, value) => {
  await mkdir(dirname(path), { recursive: true })
  return writeFile(path, canonicalJsonBytes(value))
}

async function sourceRun(root) {
  const run = join(root, 'run')
  await mkdir(join(run, 'sources'), { recursive: true })
  const bytes = 'fixture alpha\n'
  await writeFile(join(run, 'sources', 'evidence.md'), bytes)
  const snapshot = {
    schema_version: '1.0.0', feature_id: 'TEST-1', source_run_id: 'run-1',
    families: [{ id: 'jira', files: ['evidence.md'] }],
    files: [{ path: 'evidence.md', family: 'jira', bytes: bytes.length, sha256: sha256(bytes) }],
  }
  await writeJson(join(run, 'source_snapshot.json'), snapshot)
  await writeJson(join(run, 'coverage_spine.json'), { dimensions: [] })
  await writeJson(join(run, 'clarification-decisions.json'), {})
  await writeJson(join(run, 'clarification', 'decisions.json'), {})
  return { run, sourceSha: sha256(bytes), snapshotSha: sha256(canonicalJsonBytes(snapshot)) }
}

describe('isolated spine packet preparation', () => {
  it('preserves non-ENOENT errors while selecting optional clarification decisions', async () => {
    const root = await mkdtemp(join(tmpdir(), 'spine-decisions-error-'))
    const { run } = await sourceRun(root)
    const clarificationDir = join(run, 'clarification')
    await chmod(clarificationDir, 0)
    const { prepareSpineReviewPacket } = await import('../../lib/reviewReplay/spinePreparation.mjs')
    try {
      await expect(prepareSpineReviewPacket({ sourceRunDir: run, outputDir: join(root, 'packet') }))
        .rejects.toThrow(/EACCES|permission denied/i)
    } finally {
      await chmod(clarificationDir, 0o700)
    }
  })

  it('creates an accepted spine packet before any plan replay preparation', async () => {
    const root = await mkdtemp(join(tmpdir(), 'spine-replay-'))
    const run = join(root, 'run')
    await mkdir(join(run, 'sources'), { recursive: true })
    await writeFile(join(run, 'source_snapshot.json'), JSON.stringify({
      schema_version: '1.0.0', feature_id: 'TEST-1', source_run_id: 'run-1', families: [], files: [],
    }))
    await writeFile(join(run, 'coverage_spine.json'), '{}')
    await writeFile(join(run, 'clarification-decisions.json'), '{}')
    const { prepareSpineReviewPacket } = await import('../../lib/reviewReplay/spinePreparation.mjs')
    const outputDir = join(root, 'packet')
    const result = await prepareSpineReviewPacket({ sourceRunDir: run, outputDir })
    expect(result.featureId).toBe('TEST-1')
    expect(await readdir(outputDir)).toContain('replay_state.json')
    expect(await readdir(outputDir)).not.toContain('task.json')
  })

  it('advances injected worker artifacts to an accepted receipt without production state', async () => {
    const root = await mkdtemp(join(tmpdir(), 'spine-sequence-'))
    const { run, sourceSha, snapshotSha } = await sourceRun(root)
    const outputDir = join(root, 'packet')
    const { prepareSpineReviewPacket, nextSpineReviewAction } = await import('../../lib/reviewReplay/spinePreparation.mjs')
    await prepareSpineReviewPacket({ sourceRunDir: run, outputDir })
    expect((await nextSpineReviewAction({ outputDir })).step).toBe('source-jira')
    const locator = 'line:1'
    const obligationId = deterministicObligationId({ source_id: 'src-1', locator, kind: 'input_variant', variant_key: 'alpha' })
    await writeJson(join(outputDir, 'context', 'spine_source_candidates_jira.json'), {
      sources: [{ source_id: 'src-1', path: 'sources/evidence.md', sha256: sourceSha, extraction_status: 'captured' }],
      obligations: [{ obligation_id: obligationId, kind: 'input_variant', variant_key: 'alpha', label: 'Alpha',
        source_refs: [{ source_id: 'src-1', sha256: sourceSha, locator, quote: 'fixture alpha' }],
        required_client_journey: { status: 'not_applicable', surfaces: [], source_refs: [] } }],
    })
    expect((await nextSpineReviewAction({ outputDir })).step).toBe('source-review')
    const manifest = JSON.parse(await readFile(join(outputDir, 'context', 'spine_source_manifest.json'), 'utf8'))
    const ledgerBytes = await readFile(join(outputDir, 'context', 'spine_source_obligations.json'), 'utf8')
    await writeJson(join(outputDir, 'context', 'spine_source_review.json'), {
      feature_id: 'TEST-1', status: 'accepted', source_manifest_sha256: sha256(canonicalJsonBytes(manifest)), obligations_sha256: sha256(ledgerBytes),
      missing_families: [], findings: [], source_dispositions: [{ source_id: 'src-1', disposition: 'accepted' }],
    })
    expect((await nextSpineReviewAction({ outputDir })).step).toBe('spine-resolver')
    await writeJson(join(outputDir, 'coverage_spine_candidate.json'), { feature_key: 'TEST-1', dimensions: [{ id: 'input', values: ['Alpha'] }], interactions: [] })
    await writeJson(join(outputDir, 'context', 'spine_obligation_bindings.json'), {
      bindings: [{ obligation_id: obligationId, disposition: 'represented', targets: [{ dimension_id: 'input', value: 'Alpha' }] }],
    })
    expect((await nextSpineReviewAction({ outputDir })).step).toBe('spine-review')
    const files = { source_manifest: 'spine_source_manifest.json', obligations: 'spine_source_obligations.json', bindings: 'spine_obligation_bindings.json',
      spine: '../coverage_spine_candidate.json', source_review: 'spine_source_review.json', decisions: 'spine_decision_snapshot.json' }
    const review = { feature_id: 'TEST-1', status: 'accepted' }
    for (const [field, rel] of Object.entries(files)) review[`${field}_sha256`] = sha256(await readFile(join(outputDir, 'context', rel), 'utf8'))
    await writeJson(join(outputDir, 'context', 'spine_obligation_review.json'), review)
    const accepted = await nextSpineReviewAction({ outputDir })
    expect(accepted.status).toBe('accepted')
    expect(await readdir(outputDir)).not.toContain('task.json')
    await writeJson(join(run, 'coverage_brief.json'), {})
    await writeFile(join(run, 'qa-plan-coverage-boilerplate.md'), 'template\n')
    await writeFile(join(run, 'qa_plan_final.md'), 'original\n')
    await writeJson(join(run, 'run.json'), { experiment: { source_snapshot_sha256: snapshotSha, template_sha256: sha256('template\n') } })
    const { prepareReviewReplay } = await import('../../lib/reviewReplay/prepare.mjs')
    const replay = join(root, 'review')
    const prepared = await prepareReviewReplay({ sourceRunDir: run, spinePacketRoot: outputDir,
      spineFile: join(outputDir, 'coverage_spine_candidate.json'), spineReceipt: accepted.receiptPath, outputDir: replay })
    expect(prepared.featureId).toBe('TEST-1')
    expect(JSON.parse(await readFile(prepared.manifestPath, 'utf8')).requests[0].dispatch.agentName).toBe('qa-coverage-mapper')
    await writeJson(join(outputDir, 'coverage_spine_candidate.json'), { feature_key: 'TEST-1', dimensions: [], interactions: [] })
    await expect(prepareReviewReplay({ sourceRunDir: run, spinePacketRoot: outputDir,
      spineFile: join(outputDir, 'coverage_spine_candidate.json'), spineReceipt: accepted.receiptPath, outputDir: join(root, 'narrow-review') }))
      .rejects.toThrow(/SPINE_RECEIPT_INVALID/)
  })

  it('reopens source and spine review when supplemental capture changes the manifest', async () => {
    const root = await mkdtemp(join(tmpdir(), 'spine-supplement-'))
    const { run } = await sourceRun(root)
    const outputDir = join(root, 'packet')
    const { prepareSpineReviewPacket, applySupplementManifest } = await import('../../lib/reviewReplay/spinePreparation.mjs')
    await prepareSpineReviewPacket({ sourceRunDir: run, outputDir })
    await mkdir(join(outputDir, 'context'), { recursive: true })
    await writeJson(join(outputDir, 'context', 'spine_source_review.json'), { status: 'accepted' })
    const supplementDir = join(root, 'supplement')
    await mkdir(supplementDir)
    await writeFile(join(supplementDir, 'page.md'), 'new design\n')
    await writeJson(join(supplementDir, 'manifest.json'), { files: [{ path: 'page.md', family: 'jira', source_id: 'page-1',
      sha256: sha256('new design\n'), capture_provenance: 'fixture' }] })
    const next = await applySupplementManifest({ outputDir, supplementManifest: join(supplementDir, 'manifest.json') })
    expect(next.step).toBe('source-jira')
    expect(await readdir(join(outputDir, 'context'))).not.toContain('spine_source_review.json')
  })
})
