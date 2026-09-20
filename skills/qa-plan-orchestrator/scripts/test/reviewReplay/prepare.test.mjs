import { chmod, mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildSpineCoverageReceipt, canonicalJsonBytes, sha256 } from '../../lib/spineEvidence/spineCoverageReceipt.mjs'
import { coverageLenses } from '../../../benchmarks/dynamic-template-v5/lib/coverageLenses.mjs'

async function writeJson(path, value) {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`)
}

async function preparationWorkspace() {
  const root = await mkdtemp(join(tmpdir(), 'review-prepare-'))
  const run = join(root, 'run')
  const packet = join(root, 'packet')
  await mkdir(join(run, 'sources'), { recursive: true })
  const snapshot = { schema_version: '1.0.0', feature_id: 'TEST-1', source_run_id: 'run-1', families: [], files: [] }
  const values = {
    source_manifest: { schema: 'qpo-spine-source-manifest/v1', feature_id: 'TEST-1', sources: [] },
    bindings: { bindings: [] }, spine: { feature_key: 'TEST-1', dimensions: [], interactions: [] },
    decision_snapshot: { presence: 'present', decisions: {} },
  }
  const sourceBytes = canonicalJsonBytes(values.source_manifest)
  values.obligations = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'TEST-1',
    source_manifest_sha256: sha256(sourceBytes), sources: [], obligations: [] }
  values.source_review = { feature_id: 'TEST-1', status: 'accepted', source_manifest_sha256: sha256(sourceBytes),
    obligations_sha256: sha256(canonicalJsonBytes(values.obligations)), missing_families: [], findings: [], source_dispositions: [] }
  const reviewFields = { source_manifest: 'source_manifest_sha256', obligations: 'obligations_sha256', bindings: 'bindings_sha256',
    spine: 'spine_sha256', decision_snapshot: 'decisions_sha256', source_review: 'source_review_sha256' }
  values.spine_review = { feature_id: 'TEST-1', status: 'accepted', ...Object.fromEntries(Object.entries(reviewFields)
    .map(([role, field]) => [field, sha256(canonicalJsonBytes(values[role]))])) }
  const artifacts = {}
  for (const [role, value] of Object.entries(values)) {
    const path = `context/${role}.json`
    const bytes = canonicalJsonBytes(value)
    await writeJson(join(packet, path), value)
    artifacts[role] = { path, bytes }
  }
  const receipt = buildSpineCoverageReceipt({ featureId: 'TEST-1', artifacts })
  await writeJson(join(packet, 'context', 'receipt.json'), receipt)
  await writeJson(join(run, 'source_snapshot.json'), snapshot)
  await writeJson(join(run, 'coverage_spine.json'), {})
  await writeJson(join(run, 'coverage_brief.json'), {})
  await writeFile(join(run, 'qa-plan-coverage-boilerplate.md'), 'template\n')
  await writeFile(join(run, 'qa_plan_final.md'), 'ORIGINAL DEFECTIVE PLAN\n')
  await writeJson(join(run, 'run.json'), { experiment: {
    source_snapshot_sha256: sha256(canonicalJsonBytes(snapshot)), template_sha256: sha256('template\n'),
  } })
  return { root, run, packet, receiptPath: join(packet, 'context', 'receipt.json'), spinePath: join(packet, 'context', 'spine.json') }
}

describe('review replay preparation', () => {
  it('preserves non-ENOENT errors while checking optional clarification files', async () => {
    const fixture = await preparationWorkspace()
    const outputDir = join(fixture.root, 'out')
    const { prepareReviewReplay, dispatchReviewDraft } = await import('../../lib/reviewReplay/prepare.mjs')
    await prepareReviewReplay({ sourceRunDir: fixture.run, spinePacketRoot: fixture.packet,
      spineFile: fixture.spinePath, spineReceipt: fixture.receiptPath, outputDir })
    const brief = { schema_version: '1.0.0', feature_id: 'TEST-1', source_families: [], risks: [],
      lens_dispositions: coverageLenses().map(({ id }) => ({ lens_id: id, status: 'covered', reason: '', source_refs: [] })) }
    await writeJson(join(outputDir, 'coverage_brief_candidate.json'), brief)
    const clarificationDir = join(outputDir, 'authority', 'clarification')
    await mkdir(clarificationDir, { recursive: true })
    await writeJson(join(clarificationDir, 'candidate_claims.json'), [])
    await writeJson(join(clarificationDir, 'decisions.json'), {})
    await chmod(clarificationDir, 0)
    try {
      await expect(dispatchReviewDraft({ outputDir })).rejects.toThrow(/EACCES|permission denied/i)
    } finally {
      await chmod(clarificationDir, 0o700)
    }
  })

  it('does not expose or copy the original defective plan before drafting', async () => {
    const fixture = await preparationWorkspace()
    const outputDir = join(fixture.root, 'out')
    const { prepareReviewReplay, dispatchReviewDraft } = await import('../../lib/reviewReplay/prepare.mjs')
    const prepared = await prepareReviewReplay({ sourceRunDir: fixture.run, spinePacketRoot: fixture.packet,
      spineFile: fixture.spinePath, spineReceipt: fixture.receiptPath, outputDir })

    const evidence = JSON.parse(await readFile(join(outputDir, 'evidence-manifest.json'), 'utf8'))
    const analyze = JSON.parse(await readFile(prepared.manifestPath, 'utf8'))
    expect(evidence).not.toHaveProperty('original_plan')
    expect(JSON.stringify(analyze)).not.toContain('qa_plan_final.md')
    expect(JSON.stringify(analyze)).not.toContain('ORIGINAL DEFECTIVE PLAN')
    await expect(readFile(join(outputDir, 'control', 'qa_plan_final.md'))).rejects.toThrow()

    const brief = { schema_version: '1.0.0', feature_id: 'TEST-1', source_families: [], risks: [],
      lens_dispositions: coverageLenses().map(({ id }) => ({ lens_id: id, status: 'covered', reason: '', source_refs: [] })) }
    await writeJson(join(outputDir, 'coverage_brief_candidate.json'), brief)
    const drafted = await dispatchReviewDraft({ outputDir })
    const draft = JSON.parse(await readFile(drafted.manifestPath, 'utf8'))
    expect(JSON.stringify(draft)).not.toContain('qa_plan_final.md')
    expect(JSON.parse(await readFile(join(outputDir, 'evidence-manifest.json'), 'utf8'))).not.toHaveProperty('original_plan')
    await expect(readFile(join(outputDir, 'reviewer', 'original-plan.md'))).rejects.toThrow()

    await writeFile(join(outputDir, 'qa_plan_review_candidate.md'), [
      '- Core Functional Flows', '    - Save behavior', '        * <P1> Saves filter',
      '            - Open the report and choose Save Filter.',
      '                - Saved filter: appears in the destination folder.', '',
    ].join('\n'))
    await writeJson(join(outputDir, 'spine_mapping.json'), {})
    const { verifyReviewReplay } = await import('../../lib/reviewReplay/verify.mjs')
    await verifyReviewReplay({ outputDir })
    expect(await readFile(join(outputDir, 'reviewer', 'original-plan.md'), 'utf8')).toBe('ORIGINAL DEFECTIVE PLAN\n')
  })

  it('refuses frozen input drift before dispatch or verification', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-replay-'))
    const run = join(root, 'run')
    await mkdir(join(run, 'sources'), { recursive: true })
    await writeFile(join(run, 'sources', 'evidence.md'), 'captured\n')
    await writeFile(join(run, 'source_snapshot.json'), `${JSON.stringify({
      schema_version: '1.0.0', feature_id: 'TEST-1', source_run_id: 'run-1',
      families: [{ id: 'jira', files: ['evidence.md'] }],
      files: [{ path: 'evidence.md', family: 'jira', bytes: 9, sha256: sha256('captured\n') }],
    }, null, 2)}\n`)
    await writeFile(join(run, 'sources', 'evidence.md'), 'tampered\n')
    const { copyVerifiedSourceSnapshot } = await import('../../lib/reviewReplay/evidence.mjs')
    await expect(copyVerifiedSourceSnapshot({ sourceRunDir: run, outputDir: join(root, 'out') }))
      .rejects.toThrow(/SOURCE_HASH_MISMATCH/)
    expect(await readFile(join(run, 'sources', 'evidence.md'), 'utf8')).toBe('tampered\n')
  })

  it('rebuilds the brief from the repaired spine before draft dispatch', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-draft-'))
    await mkdir(join(root, 'control'), { recursive: true })
    await writeFile(join(root, 'control', 'qa-plan-coverage-boilerplate.md'), 'template\n')
    await writeJson(join(root, 'effective-source-snapshot.json'), { families: [], files: [] })
    const brief = { schema_version: '1.0.0', feature_id: 'TEST-1', source_families: [], risks: [],
      lens_dispositions: coverageLenses().map(({ id }) => ({ lens_id: id, status: 'covered', reason: '', source_refs: [] })) }
    const briefBytes = `${JSON.stringify(brief, null, 2)}\n`
    await writeFile(join(root, 'coverage_brief_candidate.json'), briefBytes)
    const values = {
      source_manifest: { schema: 'qpo-spine-source-manifest/v1', feature_id: 'TEST-1', sources: [] },
      bindings: { bindings: [] }, spine: { feature_key: 'TEST-1' }, decision_snapshot: { presence: 'present', decisions: {} },
    }
    values.obligations = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'TEST-1',
      source_manifest_sha256: sha256(canonicalJsonBytes(values.source_manifest)), sources: [], obligations: [] }
    values.source_review = { feature_id: 'TEST-1', status: 'accepted', source_manifest_sha256: values.obligations.source_manifest_sha256,
      obligations_sha256: sha256(canonicalJsonBytes(values.obligations)), source_dispositions: [], missing_families: [], findings: [] }
    const fields = { source_manifest: 'source_manifest_sha256', obligations: 'obligations_sha256', bindings: 'bindings_sha256',
      spine: 'spine_sha256', decision_snapshot: 'decisions_sha256', source_review: 'source_review_sha256' }
    values.spine_review = { feature_id: 'TEST-1', status: 'accepted', ...Object.fromEntries(Object.entries(fields)
      .map(([role, field]) => [field, sha256(canonicalJsonBytes(values[role]))])) }
    const artifacts = {}
    for (const [role, value] of Object.entries(values)) {
      const bytes = canonicalJsonBytes(value)
      const path = `context/${role}.json`
      await writeFile(join(root, 'authority', path), bytes).catch(async () => {
        await mkdir(join(root, 'authority', 'context'), { recursive: true }); await writeFile(join(root, 'authority', path), bytes)
      })
      artifacts[role] = { path, bytes }
    }
    const receipt = buildSpineCoverageReceipt({ featureId: 'TEST-1', artifacts })
    await writeJson(join(root, 'authority', 'context', 'receipt.json'), receipt)
    await writeJson(join(root, 'evidence-manifest.json'), {
      schema: 'qa-plan-review-replay-evidence/v1', feature_id: 'TEST-1',
      frozen_files: [{ role: 'control:qa-plan-coverage-boilerplate.md', path: 'control/qa-plan-coverage-boilerplate.md', sha256: sha256('template\n') }],
      effective_snapshot: { path: 'effective-source-snapshot.json', sha256: sha256(`${JSON.stringify({ families: [], files: [] }, null, 2)}\n`) },
      repaired_spine: { path: 'control/spine.json', sha256: sha256('{}') },
      spine_receipt: { path: 'authority/context/receipt.json', packet_root: 'authority' }, rebuilt_brief: null,
    })
    await writeJson(join(root, 'replay_state.json'), { schema: 'qa-plan-review-replay-state/v1', phase: 'brief-dispatch-ready', feature_id: 'TEST-1' })
    const { dispatchReviewDraft } = await import('../../lib/reviewReplay/prepare.mjs')
    const dispatched = await dispatchReviewDraft({ outputDir: root })
    const manifest = JSON.parse(await readFile(join(root, 'evidence-manifest.json'), 'utf8'))
    expect(manifest.rebuilt_brief.sha256).toBe(sha256(briefBytes))
    const spawn = JSON.parse(await readFile(dispatched.manifestPath, 'utf8'))
    expect(spawn.requests[0].dispatch.agentName).toBe('testing-plan-generator')
  })
})
