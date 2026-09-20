import { createHash } from 'node:crypto'
import { chmod, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { prepareSourceObligationReview } from '../../lib/spineEvidence/prepareSourceObligationReview.mjs'
import { prepareSpineCoverageReceipt } from '../../lib/spineEvidence/prepareSpineCoverageReceipt.mjs'
import { allowedPhase1SourcePath } from '../../lib/spineEvidence/sourcePathPolicy.mjs'
import { promoteSpineCoverageAttempt, spineCoverageBindingsAttemptPath, stageSpineCoverageAttempt, stageSpineCoverageBindingsAttempt } from '../../lib/spineEvidence/spineCoverageAttempt.mjs'
import { deterministicObligationId } from '../../lib/spineEvidence/sourceObligations.mjs'
import { verifySpineCoverageReceipt } from '../../lib/spineEvidence/spineCoverageReceipt.mjs'
import { bindSpinePendingQuestions, withSpinePendingProposals } from '../../lib/clarification/spinePendingBridge.mjs'
import { buildClarificationPacket } from '../../lib/clarification/packet.mjs'
import { resealCurrentSpineCoverage } from '../../lib/spineEvidence/resealCurrentSpineCoverage.mjs'

const dirs = []
const json = (value) => `${JSON.stringify(value, null, 2)}\n`
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function tempRun() {
  const runDir = await mkdtemp(join(tmpdir(), 'qpo-review-dispatch-'))
  dirs.push(runDir)
  await mkdir(join(runDir, 'context'), { recursive: true })
  return runDir
}

async function writeJson(path, value) { await writeFile(path, json(value)) }

function acceptedSourceReview(manifest, ledger) {
  return {
    feature_id: manifest.feature_id, status: 'accepted', source_manifest_sha256: ledger.source_manifest_sha256,
    obligations_sha256: hash(json(ledger)), source_dispositions: [], missing_families: [], findings: [],
  }
}

afterEach(async () => {
  while (dirs.length) await rm(dirs.pop(), { recursive: true, force: true })
})

describe('source and spine review repair dispatch', () => {
  it('rejects a strict run when every required family candidate ledger is missing', async () => {
    const runDir = await tempRun()
    await expect(prepareSourceObligationReview({ featureId: 'X-1', runDir, requestedFamilies: ['jira'] }))
      .rejects.toThrow(/SPINE_SOURCE_CANDIDATES_MISSING.*jira/)
  })

  it('redispatches source worker after changes_required', async () => {
    const runDir = await tempRun()
    await writeJson(join(runDir, 'context', 'spine_source_candidates_jira.json'), { sources: [], obligations: [] })
    const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: 'X-2', sources: [] }
    const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'X-2', source_manifest_sha256: hash(json(manifest)), sources: [], obligations: [] }
    await writeJson(join(runDir, 'context', 'spine_source_review.json'), {
      status: 'changes_required', source_manifest_sha256: ledger.source_manifest_sha256,
      obligations_sha256: hash(json(ledger)), missing_families: [], findings: [{ code: 'repair_jira' }],
    })
    try {
      await prepareSourceObligationReview({ featureId: 'X-2', runDir, requestedFamilies: ['jira'] })
      throw new Error('expected source repair dispatch')
    } catch (error) {
      expect(error).toBeInstanceOf(OrchestratorSpawnSignal)
      const request = JSON.parse(await readFile(error.manifestPath, 'utf8')).requests[0]
      expect(request.dispatch.agentName).toBe('qa-evidence-jira')
      expect(request.dispatch.args.output_file).toContain('spine_source_candidates_jira.json')
    }
  })

  it('permits needs_clarification only for typed unresolved applicability in the source-review prompt', async () => {
    const runDir = await tempRun()
    const sourceBytes = 'client route unknown\n'
    const source = { source_id: 'jira-X-typed', path: 'context/jira_issue_X-TYPED.md', sha256: hash(sourceBytes) }
    const locator = 'line:1'
    const obligation = { obligation_id: deterministicObligationId({ source_id: source.source_id, locator, kind: 'operation', variant_key: 'route' }),
      kind: 'operation', variant_key: 'route', source_refs: [{ source_id: source.source_id, sha256: source.sha256, locator, quote: 'client route unknown' }],
      required_client_journey: { status: 'unresolved', surfaces: [], source_refs: [] } }
    await writeFile(join(runDir, source.path), sourceBytes)
    await writeJson(join(runDir, 'context', 'spine_source_candidates_jira.json'), { sources: [source], obligations: [obligation] })
    const error = await prepareSourceObligationReview({ featureId: 'X-TYPED', runDir, requestedFamilies: ['jira'] }).catch((caught) => caught)
    expect(error).toBeInstanceOf(OrchestratorSpawnSignal)
    const prompt = JSON.parse(await readFile(error.manifestPath, 'utf8')).requests[0].dispatch.args.task
    expect(prompt).toMatch(/needs_clarification.*typed unresolved applicability/i)
    expect(prompt).toMatch(/otherwise.*accepted or changes_required/i)
  })

  it('reviews the exact finalized spine bytes bound by the receipt', async () => {
    const runDir = await tempRun()
    const context = join(runDir, 'context')
    const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: 'X-3', sources: [] }
    const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'X-3', source_manifest_sha256: hash(json(manifest)), sources: [], obligations: [] }
    const bindings = { bindings: [] }
    const finalizedSpine = { feature_key: 'X-3', dimensions: [], interactions: [], marker: 'finalized-on-disk' }
    const staleArgument = { feature_key: 'X-3', dimensions: [], interactions: [], marker: 'stale-argument' }
    const sourceReview = acceptedSourceReview(manifest, ledger)
    await Promise.all([
      writeJson(join(context, 'spine_source_manifest.json'), manifest),
      writeJson(join(context, 'spine_source_obligations.json'), ledger),
      writeJson(join(context, 'spine_obligation_bindings.json'), bindings),
      writeJson(join(context, 'spine_source_review.json'), sourceReview),
      writeJson(join(runDir, 'coverage_spine.json'), finalizedSpine),
    ])
    const decision = { presence: 'absent', decisions: {} }
    await writeJson(join(context, 'spine_obligation_review.json'), {
      feature_id: 'X-3', status: 'accepted', source_manifest_sha256: hash(json(manifest)), obligations_sha256: hash(json(ledger)),
      bindings_sha256: hash(json(bindings)), spine_sha256: hash(json(finalizedSpine)),
      decisions_sha256: hash(json(decision)), source_review_sha256: hash(json(sourceReview)),
    })
    const receipt = await prepareSpineCoverageReceipt({ featureId: 'X-3', runDir, spine: staleArgument })
    expect(receipt.spine_sha256).toBe(hash(json(finalizedSpine)))
  })

  it('propagates a non-ENOENT decisions read failure instead of snapshotting absence', async () => {
    const runDir = await tempRun()
    const context = join(runDir, 'context')
    await mkdir(join(runDir, 'clarification'))
    const decisionsPath = join(runDir, 'clarification', 'decisions.json')
    await writeFile(decisionsPath, '{}\n')
    await chmod(decisionsPath, 0o000)
    const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: 'X-PERM', sources: [] }
    const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'X-PERM', source_manifest_sha256: hash(json(manifest)), sources: [], obligations: [] }
    await Promise.all([writeJson(join(context, 'spine_source_manifest.json'), manifest), writeJson(join(context, 'spine_source_obligations.json'), ledger),
      writeJson(join(context, 'spine_obligation_bindings.json'), { bindings: [] }),
      writeJson(join(context, 'spine_source_review.json'), acceptedSourceReview(manifest, ledger)),
      writeJson(join(runDir, 'coverage_spine.json'), { feature_key: 'X-PERM', dimensions: [], interactions: [] })])
    try {
      await expect(prepareSpineCoverageReceipt({ featureId: 'X-PERM', runDir })).rejects.toMatchObject({ code: 'EACCES' })
    } finally {
      await chmod(decisionsPath, 0o600)
    }
  })

  it('redispatches resolver after spine changes_required', async () => {
    const runDir = await tempRun()
    const context = join(runDir, 'context')
    const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: 'X-4', sources: [] }
    const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'X-4', source_manifest_sha256: hash(json(manifest)), sources: [], obligations: [] }
    const bindings = { bindings: [] }
    const spine = { feature_key: 'X-4', dimensions: [], interactions: [] }
    const sourceReview = acceptedSourceReview(manifest, ledger)
    await Promise.all([
      writeJson(join(context, 'spine_source_manifest.json'), manifest), writeJson(join(context, 'spine_source_obligations.json'), ledger),
      writeJson(join(context, 'spine_obligation_bindings.json'), bindings), writeJson(join(context, 'spine_source_review.json'), sourceReview),
      writeJson(join(runDir, 'coverage_spine.json'), spine),
    ])
    const decision = { presence: 'absent', decisions: {} }
    await writeJson(join(context, 'spine_obligation_review.json'), {
      feature_id: 'X-4', status: 'changes_required', source_manifest_sha256: hash(json(manifest)), obligations_sha256: hash(json(ledger)),
      bindings_sha256: hash(json(bindings)), spine_sha256: hash(json(spine)), decisions_sha256: hash(json(decision)),
      source_review_sha256: hash(json(sourceReview)), findings: [{ code: 'missing_value' }],
    })
    const redispatchResolver = vi.fn(async () => { throw new Error('resolver redispatched') })
    await expect(prepareSpineCoverageReceipt({ featureId: 'X-4', runDir, spine, redispatchResolver }))
      .rejects.toThrow('resolver redispatched')
    expect(redispatchResolver).toHaveBeenCalledOnce()
  })

  it('allows only orchestrator-selected phase-1 outputs and indexed raw diff parts', async () => {
    const runDir = await tempRun()
    const rawDir = join(runDir, 'context', 'github_raw_diff_X-5')
    await mkdir(rawDir, { recursive: true })
    await writeFile(join(rawDir, 'index.md'), '| change_id | source | file |\n| --- | --- | --- |\n| PR-1 | pull_request | PR-1.patch |\n')
    await writeFile(join(rawDir, 'PR-1.patch'), 'diff --git a/a b/a\n')
    expect(await allowedPhase1SourcePath({ runDir, featureId: 'X-5', family: 'github', sourcePath: 'context/github_raw_diff_X-5/PR-1.patch' })).toBe(true)
    expect(await allowedPhase1SourcePath({ runDir, featureId: 'X-5', family: 'github', sourcePath: 'context/github_raw_diff_X-5/unindexed.patch' })).toBe(false)
    expect(await allowedPhase1SourcePath({ runDir, featureId: 'X-5', family: 'jira', sourcePath: 'context/coverage_spine.json' })).toBe(false)
  })

  it('rejects candidate sources outside the selected phase-1 family outputs', async () => {
    const runDir = await tempRun()
    await writeJson(join(runDir, 'context', 'spine_source_candidates_jira.json'), {
      sources: [{ source_id: 'forged', path: 'coverage_spine.json', sha256: hash('{}\n') }], obligations: [],
    })
    await writeFile(join(runDir, 'coverage_spine.json'), '{}\n')
    await expect(prepareSourceObligationReview({ featureId: 'X-unsafe', runDir, requestedFamilies: ['jira'] }))
      .rejects.toThrow(/SPINE_SOURCE_PATH_NOT_SELECTED/)
  })

  it('allows a selected supporting-issue summary keyed by issue and feature', async () => {
    const runDir = await tempRun()
    const selected = join(runDir, 'context', 'supporting_issue_summary_SUP-9_X-7.md')
    await writeFile(selected, 'supporting evidence\n')
    expect(await allowedPhase1SourcePath({ runDir, featureId: 'X-7', family: 'jira', sourcePath: selected })).toBe(true)
  })

  it('never accepts while the source review still requires applicability clarification', async () => {
    const runDir = await tempRun()
    const context = join(runDir, 'context')
    const sourceBytes = 'journey unresolved\n'
    const source = { source_id: 'src-1', source_family: 'jira', path: 'context/jira_issue_X-8.md', sha256: hash(sourceBytes) }
    const locator = 'line:1'
    const obligation = { obligation_id: deterministicObligationId({ source_id: source.source_id, locator, kind: 'operation', variant_key: 'save' }),
      kind: 'operation', variant_key: 'save', source_refs: [{ source_id: source.source_id, sha256: source.sha256, locator, quote: 'journey unresolved' }],
      required_client_journey: { status: 'unresolved', surfaces: [], source_refs: [] } }
    const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: 'X-8', sources: [source] }
    const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'X-8', source_manifest_sha256: hash(json(manifest)), sources: [source], obligations: [obligation] }
    const bindings = { bindings: [{ obligation_id: obligation.obligation_id, disposition: 'represented', targets: [{ dimension_id: 'flow', value: 'save' }] }] }
    const spine = { feature_key: 'X-8', dimensions: [{ id: 'flow', values: ['save'] }], interactions: [] }
    const sourceReview = { feature_id: 'X-8', status: 'needs_clarification', source_manifest_sha256: ledger.source_manifest_sha256,
      obligations_sha256: hash(json(ledger)), source_dispositions: [{ source_id: 'src-1', disposition: 'accepted' }], missing_families: [], findings: [] }
    const decision = { presence: 'absent', decisions: {} }
    const spineReview = { feature_id: 'X-8', status: 'needs_clarification', source_manifest_sha256: hash(json(manifest)),
      obligations_sha256: hash(json(ledger)), bindings_sha256: hash(json(bindings)), spine_sha256: hash(json(spine)),
      decisions_sha256: hash(json(decision)), source_review_sha256: hash(json(sourceReview)) }
    await Promise.all([writeFile(join(runDir, source.path), sourceBytes), writeJson(join(context, 'spine_source_manifest.json'), manifest),
      writeJson(join(context, 'spine_source_obligations.json'), ledger), writeJson(join(context, 'spine_obligation_bindings.json'), bindings),
      writeJson(join(context, 'spine_source_review.json'), sourceReview), writeJson(join(context, 'spine_obligation_review.json'), spineReview),
      writeJson(join(runDir, 'coverage_spine.json'), spine)])
    expect((await prepareSpineCoverageReceipt({ featureId: 'X-8', runDir })).status).toBe('pending_clarification')
  })

  it('reviews a refresh attempt without replacing the last accepted spine', async () => {
    const runDir = await tempRun()
    const context = join(runDir, 'context')
    const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: 'X-6', sources: [] }
    const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'X-6', source_manifest_sha256: hash(json(manifest)), sources: [], obligations: [] }
    const bindings = { bindings: [] }
    const accepted = { feature_key: 'X-6', dimensions: [], marker: 'accepted' }
    const rejected = { feature_key: 'X-6', dimensions: [], marker: 'rejected' }
    const sourceReview = acceptedSourceReview(manifest, ledger)
    await Promise.all([
      writeJson(join(context, 'spine_source_manifest.json'), manifest), writeJson(join(context, 'spine_source_obligations.json'), ledger),
      writeJson(join(context, 'spine_obligation_bindings.json'), bindings), writeJson(join(context, 'spine_source_review.json'), sourceReview),
      writeJson(join(runDir, 'coverage_spine.json'), accepted), stageSpineCoverageAttempt(runDir, rejected),
    ])
    const decision = { presence: 'absent', decisions: {} }
    await writeJson(join(context, 'spine_obligation_review.json'), {
      feature_id: 'X-6', status: 'changes_required', source_manifest_sha256: hash(json(manifest)), obligations_sha256: hash(json(ledger)),
      bindings_sha256: hash(json(bindings)), spine_sha256: hash(json(rejected)), decisions_sha256: hash(json(decision)),
      source_review_sha256: hash(json(sourceReview)), findings: [{ code: 'reject_attempt' }],
    })
    const redispatchResolver = vi.fn(async () => { throw new Error('attempt redispatched') })
    await expect(prepareSpineCoverageReceipt({ featureId: 'X-6', runDir,
      spinePath: join(runDir, 'coverage_spine.review-attempt.json'), receiptSpinePath: join(runDir, 'coverage_spine.json'), redispatchResolver }))
      .rejects.toThrow('attempt redispatched')
    expect(JSON.parse(await readFile(join(runDir, 'coverage_spine.json'), 'utf8')).marker).toBe('accepted')
  })

  it('promotes attempt bindings with the accepted spine and leaves accepted bindings untouched before promotion', async () => {
    const runDir = await tempRun()
    const acceptedBindings = { bindings: [{ obligation_id: 'accepted' }] }
    const attemptBindings = { bindings: [{ obligation_id: 'attempt' }] }
    await writeJson(join(runDir, 'coverage_spine.json'), { marker: 'accepted' })
    await stageSpineCoverageAttempt(runDir, { marker: 'attempt' })
    await writeJson(join(runDir, 'context', 'spine_obligation_bindings.json'), acceptedBindings)
    await writeJson(spineCoverageBindingsAttemptPath(runDir), attemptBindings)
    expect(JSON.parse(await readFile(join(runDir, 'context', 'spine_obligation_bindings.json'), 'utf8'))).toEqual(acceptedBindings)
    await promoteSpineCoverageAttempt(runDir)
    expect(JSON.parse(await readFile(join(runDir, 'coverage_spine.json'), 'utf8')).marker).toBe('attempt')
    expect(JSON.parse(await readFile(join(runDir, 'context', 'spine_obligation_bindings.json'), 'utf8'))).toEqual(attemptBindings)
  })

  it('reseals an immutable pending source packet after an exact accepted answer and rejects stale decision scope', async () => {
    const runDir = await tempRun()
    const context = join(runDir, 'context')
    await mkdir(join(runDir, 'clarification'))
    const sourceBytes = 'client applicability unresolved\n'
    const source = { source_id: 'src-1', source_family: 'jira', path: 'context/jira_issue_X-9.md', sha256: hash(sourceBytes) }
    const locator = 'line:1'
    const sourceRef = { source_id: source.source_id, sha256: source.sha256, locator, quote: 'client applicability unresolved' }
    const obligation = { obligation_id: deterministicObligationId({ source_id: source.source_id, locator, kind: 'operation', variant_key: 'save' }),
      kind: 'operation', variant_key: 'save', source_refs: [sourceRef],
      required_client_journey: { status: 'unresolved', surfaces: [], source_refs: [sourceRef] } }
    const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: 'X-9', sources: [source] }
    const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'X-9', source_manifest_sha256: hash(json(manifest)), sources: [source], obligations: [obligation] }
    const bindings = { bindings: [{ obligation_id: obligation.obligation_id, disposition: 'represented',
      targets: [{ dimension_id: 'flow', value: 'save' }], evidence_refs: [sourceRef] }] }
    const spine = { feature_key: 'X-9', dimensions: [{ id: 'flow', values: ['save'] }], interactions: [] }
    const sourceReview = { feature_id: 'X-9', status: 'needs_clarification', source_manifest_sha256: ledger.source_manifest_sha256,
      obligations_sha256: hash(json(ledger)), source_dispositions: [{ source_id: source.source_id, disposition: 'accepted' }], missing_families: [], findings: [] }
    const proposals = withSpinePendingProposals([], [obligation])
    const { packet } = buildClarificationPacket({ featureId: 'X-9', askedAt: '2026-09-20T00:00:00Z', proposals, spine: {} })
    const item = packet.items[0]
    const coverage = bindSpinePendingQuestions(null, [obligation], packet)
    const inScopeChoice = item.choices.find((row) => row.closing_value?.decision === 'in_scope')
    const decisions = { [item.question_id]: { ...item, selected_choice_id: inScopeChoice.choice_id, status: 'accepted' } }
    await Promise.all([writeFile(join(runDir, source.path), sourceBytes), writeJson(join(context, 'spine_source_manifest.json'), manifest),
      writeJson(join(context, 'spine_source_obligations.json'), ledger), writeJson(join(context, 'spine_obligation_bindings.json'), bindings),
      writeJson(join(context, 'spine_source_review.json'), sourceReview), writeJson(join(context, 'spine_clarification_coverage.json'), coverage),
      writeJson(join(runDir, 'coverage_spine.json'), spine), writeJson(join(runDir, 'clarification', 'decisions.json'), {}),
      writeJson(join(runDir, 'task.json'), { feature_id: 'X-9', spine_coverage_contract_version: 1, requested_source_families: ['jira'] }),
      writeJson(join(runDir, 'run.json'), { run_id: 'X-9' })])
    const beforeReview = async ({ featureId, paths, digests, expectedReviewStatus }) => {
      await writeJson(paths.spine_review, { feature_id: featureId, status: expectedReviewStatus, ...digests })
    }
    const pendingReceipt = await prepareSpineCoverageReceipt({ featureId: 'X-9', runDir, beforeReview })
    expect(pendingReceipt.status).toBe('pending_clarification')
    await stageSpineCoverageAttempt(runDir, spine)
    await stageSpineCoverageBindingsAttempt(runDir, bindings)
    await writeJson(join(context, 'spine_coverage_receipt.json'), pendingReceipt)
    await Promise.all([rm(join(runDir, 'coverage_spine.json')), rm(join(context, 'spine_obligation_bindings.json'))])
    await writeJson(join(runDir, 'clarification', 'decisions.json'), { [item.question_id]: { ...item, evidence_refs: [], status: 'accepted' } })
    await expect(resealCurrentSpineCoverage({ featureId: 'X-9', runDir, beforeReview })).rejects.toThrow(/SPINE_COVERAGE_STALE/)
    expect(JSON.parse(await readFile(join(runDir, 'coverage_spine.review-attempt.json'), 'utf8'))).toEqual(spine)
    await expect(readFile(join(runDir, 'coverage_spine.json'))).rejects.toMatchObject({ code: 'ENOENT' })
    await writeJson(join(runDir, 'coverage_spine.json'), { ...spine, marker: 'prior-canonical' })
    await writeJson(join(context, 'spine_obligation_bindings.json'), { ...bindings, marker: 'prior-canonical' })
    await writeJson(join(runDir, 'clarification', 'decisions.json'), decisions)
    const receipt = await resealCurrentSpineCoverage({ featureId: 'X-9', runDir, beforeReview })
    expect(receipt.status).toBe('accepted')
    expect(JSON.parse(await readFile(join(runDir, 'coverage_spine.json'), 'utf8'))).toEqual(spine)
    expect(JSON.parse(await readFile(join(context, 'spine_obligation_bindings.json'), 'utf8'))).toEqual(bindings)
    expect(receipt.dependencies.map((row) => row.role)).toEqual(expect.arrayContaining(['raw_decisions', 'clarification_coverage']))
    expect((await verifySpineCoverageReceipt({ receipt, packetRoot: runDir, expectedFeatureId: 'X-9' })).ok).toBe(true)

    const acceptedReviewBytes = await readFile(join(context, 'spine_obligation_review.json'))
    await writeJson(join(context, 'spine_clarification_coverage.json'), { schema: 'qpo-spine-clarification-coverage/v1', mappings: [{
      obligation_id: obligation.obligation_id, disposition: 'source_resolution', source_refs: [sourceRef],
      required_client_journey: obligation.required_client_journey, spine_review_sha256: hash(acceptedReviewBytes),
    }] })
    const sourceResolved = await prepareSpineCoverageReceipt({ featureId: 'X-9', runDir, beforeReview })
    expect(sourceResolved.status).toBe('accepted')

    await writeJson(join(context, 'spine_clarification_coverage.json'), coverage)
    await writeJson(join(runDir, 'clarification', 'decisions.json'), { [item.question_id]: { ...item, evidence_refs: [], status: 'accepted' } })
    expect((await verifySpineCoverageReceipt({ receipt, packetRoot: runDir, expectedFeatureId: 'X-9' })).ok).toBe(false)
    const stale = await prepareSpineCoverageReceipt({ featureId: 'X-9', runDir, beforeReview })
    expect(stale.status).toBe('pending_clarification')
  })

  it('accepts exact evidence-only source resolution by binding the prior pending review and refreshed accepted review', async () => {
    const runDir = await tempRun()
    const context = join(runDir, 'context')
    const sourceBytes = 'source resolves client applicability\n'
    const source = { source_id: 'src-resolution', source_family: 'jira', path: 'context/jira_issue_X-10.md', sha256: hash(sourceBytes) }
    const locator = 'line:1'
    const sourceRef = { source_id: source.source_id, sha256: source.sha256, locator, quote: 'source resolves client applicability' }
    const obligation = { obligation_id: deterministicObligationId({ source_id: source.source_id, locator, kind: 'operation', variant_key: 'resolve' }),
      kind: 'operation', variant_key: 'resolve', source_refs: [sourceRef],
      required_client_journey: { status: 'unresolved', surfaces: [], source_refs: [sourceRef] } }
    const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: 'X-10', sources: [source] }
    const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'X-10', source_manifest_sha256: hash(json(manifest)), sources: [source], obligations: [obligation] }
    const bindings = { bindings: [{ obligation_id: obligation.obligation_id, disposition: 'represented', targets: [{ dimension_id: 'flow', value: 'resolve' }] }] }
    const spine = { feature_key: 'X-10', dimensions: [{ id: 'flow', values: ['resolve'] }], interactions: [] }
    const sourceReview = { feature_id: 'X-10', status: 'needs_clarification', source_manifest_sha256: ledger.source_manifest_sha256,
      obligations_sha256: hash(json(ledger)), source_dispositions: [{ source_id: source.source_id, disposition: 'accepted' }], missing_families: [], findings: [] }
    const decisionSnapshot = { presence: 'absent', decisions: {} }
    const priorReview = { feature_id: 'X-10', status: 'needs_clarification', source_manifest_sha256: hash(json(manifest)),
      obligations_sha256: hash(json(ledger)), bindings_sha256: hash(json(bindings)), spine_sha256: hash(json(spine)),
      decisions_sha256: hash(json(decisionSnapshot)), source_review_sha256: hash(json(sourceReview)) }
    const priorBytes = json(priorReview)
    const coverage = { schema: 'qpo-spine-clarification-coverage/v1', mappings: [{ obligation_id: obligation.obligation_id,
      disposition: 'source_resolution', source_refs: [sourceRef], required_client_journey: obligation.required_client_journey,
      spine_review_sha256: hash(priorBytes) }] }
    await Promise.all([writeFile(join(runDir, source.path), sourceBytes), writeJson(join(context, 'spine_source_manifest.json'), manifest),
      writeJson(join(context, 'spine_source_obligations.json'), ledger), writeJson(join(context, 'spine_obligation_bindings.json'), bindings),
      writeJson(join(context, 'spine_source_review.json'), sourceReview), writeJson(join(context, 'spine_obligation_review.json'), priorReview),
      writeJson(join(context, 'spine_clarification_coverage.json'), coverage), writeJson(join(runDir, 'coverage_spine.json'), spine)])
    const beforeReview = async ({ featureId, paths, digests, expectedReviewStatus }) => {
      await writeJson(paths.spine_review, { feature_id: featureId, status: expectedReviewStatus, ...digests })
    }
    const receipt = await prepareSpineCoverageReceipt({ featureId: 'X-10', runDir, beforeReview })
    expect(receipt.status).toBe('accepted')
    expect(receipt.dependencies.map((row) => row.role)).toContain('source_resolution_review')
    expect((await verifySpineCoverageReceipt({ receipt, packetRoot: runDir, expectedFeatureId: 'X-10' })).ok).toBe(true)

    await writeJson(join(context, 'spine_clarification_coverage.json'), { ...coverage, mappings: [{ ...coverage.mappings[0], spine_review_sha256: 'forged' }] })
    const forged = await prepareSpineCoverageReceipt({ featureId: 'X-10', runDir, beforeReview })
    expect(forged.status).toBe('pending_clarification')
  })
})
