import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resealCurrentSpineCoverage } from '../../lib/spineEvidence/resealCurrentSpineCoverage.mjs'
import { prepareSpineCoverageReceipt } from '../../lib/spineEvidence/prepareSpineCoverageReceipt.mjs'
import {
  spineCoverageAttemptPath,
  spineCoverageBindingsAttemptPath,
  stageSpineCoverageAttempt,
  stageSpineCoverageBindingsAttempt,
} from '../../lib/spineEvidence/spineCoverageAttempt.mjs'
import { deterministicObligationId } from '../../lib/spineEvidence/sourceObligations.mjs'
import { withSpinePendingProposals, bindSpinePendingQuestions } from '../../lib/clarification/spinePendingBridge.mjs'
import { buildClarificationPacket } from '../../lib/clarification/packet.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { enforceCollapseConfirmation } from '../../lib/spine/collapseGate.mjs'
import { buildSiblingCitationFeedback } from '../../lib/spine/siblingCitationFeedback.mjs'

const dirs = []
const json = (value) => `${JSON.stringify(value, null, 2)}\n`
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function writeJson(path, value) { await writeFile(path, json(value)) }

const testFinalizeRecoveredSpine = async ({ candidateSpine }) => ({ spine: candidateSpine, failures: [] })
const resealFixture = (_fixture, args) => resealCurrentSpineCoverage({
  ...args,
  finalizeRecoveredSpineFn: testFinalizeRecoveredSpine,
})

async function seedPendingRun(featureId) {
  const runDir = await mkdtemp(join(tmpdir(), 'qpo-reseal-recovery-'))
  dirs.push(runDir)
  const context = join(runDir, 'context')
  await Promise.all([mkdir(context, { recursive: true }), mkdir(join(runDir, 'clarification'), { recursive: true })])
  const sourceBytes = 'save report requires a client applicability decision\n'
  const source = { source_id: 'src-1', source_family: 'jira', path: `context/jira_issue_${featureId}.md`, sha256: hash(sourceBytes) }
  const locator = 'line:1'
  const sourceRef = { source_id: source.source_id, sha256: source.sha256, locator, quote: sourceBytes.trim() }
  const obligationId = deterministicObligationId({ source_id: source.source_id, locator, kind: 'operation', variant_key: 'save' })
  const obligation = {
    obligation_id: obligationId, kind: 'operation', variant_key: 'save', source_refs: [sourceRef],
    required_client_journey: { status: 'unresolved', surfaces: [], source_refs: [sourceRef] },
  }
  const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: featureId, sources: [source] }
  const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: featureId,
    source_manifest_sha256: hash(json(manifest)), sources: [source], obligations: [obligation] }
  const sourceReview = { feature_id: featureId, status: 'needs_clarification', source_manifest_sha256: ledger.source_manifest_sha256,
    obligations_sha256: hash(json(ledger)), source_dispositions: [{ source_id: source.source_id, disposition: 'accepted' }],
    missing_families: [], findings: [] }
  const spine = { feature_key: featureId, dimensions: [], interactions: [] }
  const bindings = { bindings: [{ obligation_id: obligationId, disposition: 'unresolved', targets: [], evidence_refs: [sourceRef] }] }
  const proposals = withSpinePendingProposals([], [obligation])
  const { packet } = buildClarificationPacket({ featureId, askedAt: '2026-09-20T00:00:00Z', proposals, spine: {} })
  const item = packet.items[0]
  const questionId = item.question_id
  const coverage = bindSpinePendingQuestions(null, [obligation], packet)
  const choice = item.choices.find((row) => row.closing_value?.decision === 'in_scope')
  const decision = { ...item, status: 'accepted', selected_choice_id: choice.choice_id }
  await Promise.all([
    writeFile(join(runDir, source.path), sourceBytes), writeJson(join(context, 'spine_source_manifest.json'), manifest),
    writeJson(join(context, 'spine_source_obligations.json'), ledger), writeJson(join(context, 'spine_source_review.json'), sourceReview),
    writeJson(join(context, 'spine_clarification_coverage.json'), coverage), writeJson(join(runDir, 'task.json'), {
      feature_id: featureId, spine_coverage_contract_version: 1, requested_source_families: ['jira'],
    }), writeJson(join(runDir, 'run.json'), { run_id: featureId }), writeJson(join(runDir, 'clarification', 'decisions.json'), {}),
  ])
  await Promise.all([stageSpineCoverageAttempt(runDir, spine), stageSpineCoverageBindingsAttempt(runDir, bindings)])
  const beforeReview = async ({ featureId: id, paths, digests, expectedReviewStatus }) => {
    await writeJson(paths.spine_review, { feature_id: id, status: expectedReviewStatus, ...digests })
  }
  const pending = await prepareSpineCoverageReceipt({
    featureId, runDir, spinePath: spineCoverageAttemptPath(runDir),
    bindingsPath: spineCoverageBindingsAttemptPath(runDir), beforeReview,
  })
  await writeJson(join(context, 'spine_coverage_receipt.json'), pending)
  await writeJson(join(runDir, 'clarification', 'decisions.json'), { [questionId]: decision })
  return { runDir, context, obligationId, sourceRef, questionId, beforeReview, pending }
}

function recoveryResolver(fixture) {
  return vi.fn(async ({ spineOutputPath, bindingsOutputPath }) => {
    await writeJson(spineOutputPath, {
      feature_key: fixture.pending.feature_id,
      dimensions: [{ id: 'flow', values: [{ value: 'save', required_client: true }] }], interactions: [],
    })
    await writeJson(bindingsOutputPath, { bindings: [{
      obligation_id: fixture.obligationId, disposition: 'represented',
      targets: [{ dimension_id: 'flow', value: 'save' }], evidence_refs: [fixture.sourceRef],
    }] })
  })
}

afterEach(async () => {
  while (dirs.length) await rm(dirs.pop(), { recursive: true, force: true })
})

describe('resealCurrentSpineCoverage resolver recovery', () => {
  it('redispatches an accepted in-scope unresolved binding with no provisional target', async () => {
    const fixture = await seedPendingRun('X-RECOVER-1')
    const recoverResolver = recoveryResolver(fixture)
    const receipt = await resealFixture(fixture, {
      featureId: 'X-RECOVER-1', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })
    expect(recoverResolver).toHaveBeenCalledOnce()
    expect(recoverResolver.mock.calls[0][0].context.accepted_in_scope_gaps[0]).toMatchObject({
      obligation_id: fixture.obligationId,
      decision: { status: 'accepted', implicated_property: 'applicability' },
      obligation: { obligation_id: fixture.obligationId },
    })
    expect(receipt).toMatchObject({ status: 'accepted', unresolved_obligation_ids: [] })
    expect(JSON.parse(await readFile(join(fixture.runDir, 'coverage_spine.json'), 'utf8')).dimensions[0].id).toBe('flow')
    expect(JSON.parse(await readFile(join(fixture.context, 'spine_obligation_bindings.json'), 'utf8')).bindings[0].disposition).toBe('represented')
  })

  it.each(['spine', 'bindings'])('recovers a first-run pending %s-only half-attempt without canonical authority', async (kept) => {
    const fixture = await seedPendingRun(`X-HALF-${kept}`)
    const removed = kept === 'spine' ? spineCoverageBindingsAttemptPath(fixture.runDir) : spineCoverageAttemptPath(fixture.runDir)
    await rm(removed)
    await Promise.all([
      rm(join(fixture.runDir, 'coverage_spine.json'), { force: true }),
      rm(join(fixture.context, 'spine_obligation_bindings.json'), { force: true }),
    ])
    const recoverResolver = recoveryResolver(fixture)
    const receipt = await resealFixture(fixture, {
      featureId: fixture.pending.feature_id, runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })
    expect(recoverResolver).toHaveBeenCalledOnce()
    expect(receipt.status).toBe('accepted')
    expect(JSON.parse(await readFile(join(fixture.runDir, 'coverage_spine.json'), 'utf8')).dimensions[0].id).toBe('flow')
    expect(JSON.parse(await readFile(join(fixture.context, 'spine_obligation_bindings.json'), 'utf8')).bindings[0].disposition).toBe('represented')
  })

  it('keeps the retained half-attempt pending when recovery output is incomplete', async () => {
    const fixture = await seedPendingRun('X-HALF-INCOMPLETE')
    const retainedSpine = await readFile(spineCoverageAttemptPath(fixture.runDir))
    await rm(spineCoverageBindingsAttemptPath(fixture.runDir))
    const recoverResolver = vi.fn(async ({ spineOutputPath }) => {
      await writeJson(spineOutputPath, { feature_key: 'X-HALF-INCOMPLETE', dimensions: [], interactions: [] })
    })
    await expect(resealFixture(fixture, {
      featureId: 'X-HALF-INCOMPLETE', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })).rejects.toThrow(/SPINE_RECOVERY_OUTPUT_INVALID.*qa-spine-resolver writes both outputs/)
    expect(await readFile(spineCoverageAttemptPath(fixture.runDir))).toEqual(retainedSpine)
    await expect(readFile(join(fixture.runDir, 'coverage_spine.json'))).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(join(fixture.context, 'spine_obligation_bindings.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('emits an actionable qa-spine-resolver manifest when recovery output is absent', async () => {
    const fixture = await seedPendingRun('X-RECOVER-MANIFEST')
    let signal
    try {
      await resealFixture(fixture, {
        featureId: 'X-RECOVER-MANIFEST', runDir: fixture.runDir, beforeReview: fixture.beforeReview,
      })
    } catch (error) {
      signal = error
    }
    expect(signal).toBeInstanceOf(OrchestratorSpawnSignal)
    const manifest = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    const request = manifest.requests[0]
    expect(request.dispatch.agentName).toBe('qa-spine-resolver')
    expect(request.dispatch.args.task).toContain(join(fixture.runDir, 'clarification', 'decisions.json'))
    expect(request.dispatch.args.task).toContain(join(fixture.context, 'spine_source_obligations.json'))
    expect(request.dispatch.args.task).toContain('spine_obligation_bindings.recovery-attempt-')
  })

  it('recovers a not-applicable reversal whose saved base binding restores unresolved', async () => {
    const fixture = await seedPendingRun('X-RECOVER-REVERSAL')
    const base = { obligation_id: fixture.obligationId, disposition: 'unresolved', targets: [], evidence_refs: [fixture.sourceRef] }
    await writeJson(spineCoverageBindingsAttemptPath(fixture.runDir), {
      bindings: [{ obligation_id: fixture.obligationId, disposition: 'excluded', targets: [],
        decision_authority: fixture.questionId, reason: 'prior accepted not_applicable', evidence_refs: [fixture.sourceRef] }],
      applicability_base_bindings: { [fixture.obligationId]: base },
    })
    const recoverResolver = recoveryResolver(fixture)
    const receipt = await resealFixture(fixture, {
      featureId: 'X-RECOVER-REVERSAL', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })
    expect(recoverResolver).toHaveBeenCalledOnce()
    expect(receipt.status).toBe('accepted')
  })

  it('recovers an unresolved binding whose nonempty target is dangling', async () => {
    const fixture = await seedPendingRun('X-RECOVER-DANGLING')
    await writeJson(spineCoverageAttemptPath(fixture.runDir), {
      feature_key: 'X-RECOVER-DANGLING', dimensions: [{ id: 'flow', values: ['other'] }], interactions: [],
    })
    await writeJson(spineCoverageBindingsAttemptPath(fixture.runDir), { bindings: [{
      obligation_id: fixture.obligationId, disposition: 'unresolved',
      targets: [{ dimension_id: 'flow', value: 'missing' }], evidence_refs: [fixture.sourceRef],
    }] })
    const recoverResolver = recoveryResolver(fixture)
    const receipt = await resealFixture(fixture, {
      featureId: 'X-RECOVER-DANGLING', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })
    expect(recoverResolver).toHaveBeenCalledOnce()
    expect(receipt.status).toBe('accepted')
  })

  it('recovers an unresolved exact target that lacks evidence refs', async () => {
    const fixture = await seedPendingRun('X-RECOVER-EVIDENCE')
    await writeJson(spineCoverageAttemptPath(fixture.runDir), {
      feature_key: 'X-RECOVER-EVIDENCE', dimensions: [{ id: 'flow', values: ['save'] }], interactions: [],
    })
    await writeJson(spineCoverageBindingsAttemptPath(fixture.runDir), { bindings: [{
      obligation_id: fixture.obligationId, disposition: 'unresolved',
      targets: [{ dimension_id: 'flow', value: 'save' }], evidence_refs: [],
    }] })
    const recoverResolver = recoveryResolver(fixture)
    const receipt = await resealFixture(fixture, {
      featureId: 'X-RECOVER-EVIDENCE', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })
    expect(recoverResolver).toHaveBeenCalledOnce()
    expect(receipt.status).toBe('accepted')
  })

  it('reuses decision-keyed recovery outputs after an interrupted independent review', async () => {
    const fixture = await seedPendingRun('X-RECOVER-RETRY')
    const recoverResolver = recoveryResolver(fixture)
    await expect(resealFixture(fixture, {
      featureId: 'X-RECOVER-RETRY', runDir: fixture.runDir,
      beforeReview: async () => { throw new Error('injected review interruption') }, recoverResolver,
    })).rejects.toThrow(/injected review interruption/)
    expect(recoverResolver).toHaveBeenCalledOnce()
    const receipt = await resealFixture(fixture, {
      featureId: 'X-RECOVER-RETRY', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })
    expect(receipt.status).toBe('accepted')
    expect(recoverResolver).toHaveBeenCalledOnce()
  })

  it('recovers an accepted in-scope obligation omitted from a present bindings file', async () => {
    const fixture = await seedPendingRun('X-RECOVER-MISSING-ROW')
    await writeJson(spineCoverageBindingsAttemptPath(fixture.runDir), { bindings: [] })
    const recoverResolver = recoveryResolver(fixture)
    const receipt = await resealFixture(fixture, {
      featureId: 'X-RECOVER-MISSING-ROW', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })
    expect(recoverResolver).toHaveBeenCalledOnce()
    expect(receipt.status).toBe('accepted')
    expect(JSON.parse(await readFile(join(fixture.context, 'spine_obligation_bindings.json'), 'utf8')).bindings)
      .toEqual([expect.objectContaining({ obligation_id: fixture.obligationId, disposition: 'represented' })])
  })

  it('recovers an accepted in-scope legacy exclusion without a reversible base binding', async () => {
    const fixture = await seedPendingRun('X-RECOVER-LEGACY-EXCLUDED')
    await writeJson(spineCoverageBindingsAttemptPath(fixture.runDir), { bindings: [{
      obligation_id: fixture.obligationId, disposition: 'excluded', targets: [],
      decision_authority: 'legacy-decision', reason: 'legacy exclusion without saved base', evidence_refs: [fixture.sourceRef],
    }] })
    const recoverResolver = recoveryResolver(fixture)
    const receipt = await resealFixture(fixture, {
      featureId: 'X-RECOVER-LEGACY-EXCLUDED', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })
    expect(recoverResolver).toHaveBeenCalledOnce()
    expect(receipt.status).toBe('accepted')
  })

  it('does not redispatch a valid represented binding after accepted in-scope effects', async () => {
    const fixture = await seedPendingRun('X-RECOVER-VALID')
    await writeJson(spineCoverageAttemptPath(fixture.runDir), {
      feature_key: 'X-RECOVER-VALID', dimensions: [{ id: 'flow', values: [{ value: 'save', required_client: true }] }], interactions: [],
    })
    await writeJson(spineCoverageBindingsAttemptPath(fixture.runDir), { bindings: [{
      obligation_id: fixture.obligationId, disposition: 'represented',
      targets: [{ dimension_id: 'flow', value: 'save' }], evidence_refs: [fixture.sourceRef],
    }] })
    const recoverResolver = recoveryResolver(fixture)
    const receipt = await resealFixture(fixture, {
      featureId: 'X-RECOVER-VALID', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })
    expect(recoverResolver).not.toHaveBeenCalled()
    expect(receipt.status).toBe('accepted')
  })

  it('invalidates interrupted recovery output when unrelated retained spine bytes change', async () => {
    const fixture = await seedPendingRun('X-RECOVER-IDENTITY')
    const outputPaths = []
    const recoverResolver = vi.fn(async ({ spineOutputPath, bindingsOutputPath }) => {
      outputPaths.push(spineOutputPath)
      const retained = JSON.parse(await readFile(spineCoverageAttemptPath(fixture.runDir), 'utf8'))
      const unrelated = (retained.dimensions ?? []).filter((row) => row.id !== 'flow')
      await writeJson(spineOutputPath, {
        ...retained,
        dimensions: [{ id: 'flow', values: [{ value: 'save', required_client: true }] }, ...unrelated],
      })
      await writeJson(bindingsOutputPath, { bindings: [{
        obligation_id: fixture.obligationId, disposition: 'represented',
        targets: [{ dimension_id: 'flow', value: 'save' }], evidence_refs: [fixture.sourceRef],
      }] })
    })
    await expect(resealFixture(fixture, {
      featureId: 'X-RECOVER-IDENTITY', runDir: fixture.runDir,
      beforeReview: async () => { throw new Error('injected review interruption') }, recoverResolver,
    })).rejects.toThrow(/injected review interruption/)
    const recovered = JSON.parse(await readFile(spineCoverageAttemptPath(fixture.runDir), 'utf8'))
    await writeJson(spineCoverageAttemptPath(fixture.runDir), {
      ...recovered, dimensions: [...recovered.dimensions, { id: 'unrelated-new-row', values: ['retained'] }],
    })

    const receipt = await resealFixture(fixture, {
      featureId: 'X-RECOVER-IDENTITY', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })
    expect(receipt.status).toBe('accepted')
    expect(recoverResolver).toHaveBeenCalledTimes(2)
    expect(new Set(outputPaths).size).toBe(2)
    expect(JSON.parse(await readFile(join(fixture.runDir, 'coverage_spine.json'), 'utf8')).dimensions)
      .toContainEqual({ id: 'unrelated-new-row', values: ['retained'] })
  })

  it('rejects a complete invalid recovery pair, preserves attempts, and uses a distinct retry key', async () => {
    const fixture = await seedPendingRun('X-RECOVER-SEMANTIC')
    const retainedSpine = await readFile(spineCoverageAttemptPath(fixture.runDir))
    const retainedBindings = await readFile(spineCoverageBindingsAttemptPath(fixture.runDir))
    const outputPaths = []
    const recoverResolver = vi.fn(async ({ spineOutputPath, bindingsOutputPath }) => {
      outputPaths.push(spineOutputPath)
      await writeJson(spineOutputPath, {
        feature_key: 'X-RECOVER-SEMANTIC',
        dimensions: [{ id: 'flow', values: [{ value: 'save', required_client: true }] }], interactions: [],
      })
      await writeJson(bindingsOutputPath, recoverResolver.mock.calls.length === 1
        ? { bindings: [] }
        : { bindings: [{ obligation_id: fixture.obligationId, disposition: 'represented',
          targets: [{ dimension_id: 'flow', value: 'save' }], evidence_refs: [fixture.sourceRef] }] })
    })

    await expect(resealFixture(fixture, {
      featureId: 'X-RECOVER-SEMANTIC', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })).rejects.toThrow(/SPINE_RECOVERY_OUTPUT_REJECTED.*missing|invalid/i)
    expect(await readFile(spineCoverageAttemptPath(fixture.runDir))).toEqual(retainedSpine)
    expect(await readFile(spineCoverageBindingsAttemptPath(fixture.runDir))).toEqual(retainedBindings)

    const receipt = await resealFixture(fixture, {
      featureId: 'X-RECOVER-SEMANTIC', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })
    expect(receipt.status).toBe('accepted')
    expect(recoverResolver).toHaveBeenCalledTimes(2)
    expect(new Set(outputPaths).size).toBe(2)
  })

  it.each([
    ['unknown', (valid, fixture) => [...valid, { obligation_id: 'unknown-obligation', disposition: 'represented',
      targets: [{ dimension_id: 'flow', value: 'save' }], evidence_refs: [fixture.sourceRef] }], /unknown obligation binding/],
    ['duplicate', (valid) => [...valid, { ...valid[0] }], /duplicate obligation binding id/],
  ])('rejects a repaired pair containing an additional %s binding row before staging', async (_kind, firstRows, failure) => {
    const fixture = await seedPendingRun(`X-RECOVER-FULL-${_kind}`)
    const retainedSpine = await readFile(spineCoverageAttemptPath(fixture.runDir))
    const retainedBindings = await readFile(spineCoverageBindingsAttemptPath(fixture.runDir))
    const outputPaths = []
    const recoverResolver = vi.fn(async ({ spineOutputPath, bindingsOutputPath }) => {
      outputPaths.push(spineOutputPath)
      const valid = [{ obligation_id: fixture.obligationId, disposition: 'represented',
        targets: [{ dimension_id: 'flow', value: 'save' }], evidence_refs: [fixture.sourceRef] }]
      await writeJson(spineOutputPath, { feature_key: fixture.pending.feature_id,
        dimensions: [{ id: 'flow', values: [{ value: 'save', required_client: true }] }], interactions: [] })
      await writeJson(bindingsOutputPath, { bindings: recoverResolver.mock.calls.length === 1
        ? firstRows(valid, fixture) : valid })
    })

    await expect(resealFixture(fixture, {
      featureId: fixture.pending.feature_id, runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })).rejects.toThrow(failure)
    expect(await readFile(spineCoverageAttemptPath(fixture.runDir))).toEqual(retainedSpine)
    expect(await readFile(spineCoverageBindingsAttemptPath(fixture.runDir))).toEqual(retainedBindings)

    const receipt = await resealFixture(fixture, {
      featureId: fixture.pending.feature_id, runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })
    expect(receipt.status).toBe('accepted')
    expect(recoverResolver).toHaveBeenCalledTimes(2)
    expect(new Set(outputPaths).size).toBe(2)
  })

  it.each([
    ['dimension priority', (spine) => ({ ...spine, dimensions: [{ ...spine.dimensions[0], priority: 'P9' }] }), /invalid priority/],
    ['semicolon value', (spine) => ({ ...spine, dimensions: [{ id: 'flow', values: [{ value: 'save;drop', required_client: true }] }] }), /contains ";"/],
    ['disposition reason', (spine) => ({ ...spine, 'out-of-scope': [{ id: 'unrelated-row' }] }), /missing a justification reason/],
    ['v2 accounting', (spine) => ({ ...spine, spine_contract_version: 2,
      source_accounting: [{ source: 'capability_matrix', outcome: 'bogus', evidence: '' }] }), /source_accounting/],
  ])('rejects a correct repaired binding paired with invalid recovered %s', async (_kind, mutateSpine, failure) => {
    const fixture = await seedPendingRun(`X-RECOVER-SPINE-${_kind.replaceAll(' ', '-')}`)
    const retainedSpine = await readFile(spineCoverageAttemptPath(fixture.runDir))
    const outputPaths = []
    const recoverResolver = vi.fn(async ({ spineOutputPath, bindingsOutputPath }) => {
      outputPaths.push(spineOutputPath)
      const base = { feature_key: fixture.pending.feature_id,
        dimensions: [{ id: 'flow', values: [{ value: 'save', required_client: true }] }], interactions: [] }
      const first = recoverResolver.mock.calls.length === 1
      const candidate = first ? mutateSpine(base) : base
      const targetValue = first && _kind === 'semicolon value' ? 'save;drop' : 'save'
      await writeJson(spineOutputPath, candidate)
      await writeJson(bindingsOutputPath, { bindings: [{
        obligation_id: fixture.obligationId, disposition: 'represented',
        targets: [{ dimension_id: 'flow', value: targetValue }], evidence_refs: [fixture.sourceRef],
      }] })
    })

    await expect(resealFixture(fixture, {
      featureId: fixture.pending.feature_id, runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })).rejects.toThrow(failure)
    expect(await readFile(spineCoverageAttemptPath(fixture.runDir))).toEqual(retainedSpine)

    const receipt = await resealFixture(fixture, {
      featureId: fixture.pending.feature_id, runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
    })
    expect(receipt.status).toBe('accepted')
    expect(recoverResolver).toHaveBeenCalledTimes(2)
    expect(new Set(outputPaths).size).toBe(2)
  })

  it('rejects an unconfirmed recovered collapse until an explicit accepted decision', async () => {
    const fixture = await seedPendingRun('X-RECOVER-COLLAPSE')
    const retained = await readFile(spineCoverageAttemptPath(fixture.runDir))
    const outputPaths = []
    const recoverResolver = vi.fn(async ({ spineOutputPath, bindingsOutputPath }) => {
      outputPaths.push(spineOutputPath)
      await writeJson(spineOutputPath, { feature_key: 'X-RECOVER-COLLAPSE', interactions: [], dimensions: [
        { id: 'flow', values: [{ value: 'save', required_client: true }] },
        { id: 'delivery', values: [
          { value: 'FTP', role: 'representative', class_id: 'cls', authorable: true, observability: { status: 'verified' } },
          { value: 'File', role: 'collapsed', collapsed_into: 'FTP', covered_by_class: 'cls', evidence_ids: ['src-1'],
            equivalence_status: 'verified', collapse_supports: 'shared-path', reason: 'shared delivery path',
            collapse_mechanism: { kind: 'shared-path', evidence_id: 'src-1', locator: 'line:1', quote: 'shared delivery path' } },
        ] },
      ] })
      await writeJson(bindingsOutputPath, { bindings: [{ obligation_id: fixture.obligationId, disposition: 'represented',
        targets: [{ dimension_id: 'flow', value: 'save' }], evidence_refs: [fixture.sourceRef] }] })
    })
    const collapseDir = join(fixture.runDir, 'collapse-map')
    const finalizeRecoveredSpineFn = async ({ candidateSpine, featureId, runDir, env }) => {
      await enforceCollapseConfirmation({ spine: candidateSpine, featureId, runDir, env })
      return { spine: candidateSpine, failures: [] }
    }
    const baseEnv = { ...process.env, FQPO_COLLAPSE_MAP_DIR: collapseDir,
      KNOWLEDGE_DIR: join(fixture.runDir, 'knowledge') }

    let collapseHalt
    try {
      await resealCurrentSpineCoverage({
        featureId: 'X-RECOVER-COLLAPSE', runDir: fixture.runDir, env: baseEnv,
        beforeReview: fixture.beforeReview, recoverResolver, finalizeRecoveredSpineFn,
      })
    } catch (error) {
      collapseHalt = error
    }
    expect(collapseHalt).toMatchObject({ name: 'CollapseUnconfirmedError', code: 8 })
    expect(collapseHalt.message).toMatch(/HALT_COLLAPSE_UNCONFIRMED/)
    expect(await readFile(spineCoverageAttemptPath(fixture.runDir))).toEqual(retained)

    const receipt = await resealCurrentSpineCoverage({
      featureId: 'X-RECOVER-COLLAPSE', runDir: fixture.runDir,
      env: { ...baseEnv, FQPO_CONFIRM_COLLAPSE: 'delivery:cls=accept', FQPO_COLLAPSE_DECIDED_BY: 'recovery-test' },
      beforeReview: fixture.beforeReview, recoverResolver, finalizeRecoveredSpineFn,
    })
    expect(receipt.status).toBe('accepted')
    expect(recoverResolver).toHaveBeenCalledOnce()
    expect(new Set(outputPaths).size).toBe(1)
  })

  it('rejects missing selected-sibling citation feedback and accepts a distinct cited retry', async () => {
    const fixture = await seedPendingRun('X-RECOVER-SIBLING')
    const retained = await readFile(spineCoverageAttemptPath(fixture.runDir))
    const token = 'sibling:123#page'
    const manifest = { selected: [{ page_id: '123', artifact_ids: ['123#page'] }],
      artifacts: [{ artifact_id: '123#page', status: 'usable', source_token: token }] }
    const feedback = buildSiblingCitationFeedback(manifest)
    const outputPaths = []
    const recoverResolver = vi.fn(async ({ spineOutputPath, bindingsOutputPath }) => {
      outputPaths.push(spineOutputPath)
      const cited = recoverResolver.mock.calls.length > 1
      await writeJson(spineOutputPath, { feature_key: 'X-RECOVER-SIBLING', interactions: [],
        dimensions: [{ id: 'flow', values: [{ value: 'save', required_client: true }], ...(cited ? { source: token } : {}) }] })
      await writeJson(bindingsOutputPath, { bindings: [{ obligation_id: fixture.obligationId, disposition: 'represented',
        targets: [{ dimension_id: 'flow', value: 'save' }], evidence_refs: [fixture.sourceRef] }] })
    })
    const finalizeRecoveredSpineFn = async ({ candidateSpine }) => candidateSpine.dimensions.some((row) => row.source?.includes(token))
      ? { spine: candidateSpine, failures: [] }
      : { spine: { ...candidateSpine, source_accounting: [{ source: 'sibling_plans', outcome: 'empty', evidence: 'manifest', reason: 'uncited' }] },
        failures: [], siblingConsumption: { code: 'SIBLING_EVIDENCE_NOT_CITED', message: 'selected sibling evidence was not cited' },
        siblingFeedback: feedback }

    await expect(resealCurrentSpineCoverage({
      featureId: 'X-RECOVER-SIBLING', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver, finalizeRecoveredSpineFn,
    })).rejects.toThrow(/SIBLING_EVIDENCE_NOT_CITED.*sibling:123#page/s)
    expect(await readFile(spineCoverageAttemptPath(fixture.runDir))).toEqual(retained)

    const receipt = await resealCurrentSpineCoverage({
      featureId: 'X-RECOVER-SIBLING', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver, finalizeRecoveredSpineFn,
    })
    expect(receipt.status).toBe('accepted')
    expect(recoverResolver).toHaveBeenCalledTimes(2)
    expect(new Set(outputPaths).size).toBe(2)
  })

  it('proceeds with a warning after exactly one still-uncited sibling feedback retry', async () => {
    const fixture = await seedPendingRun('X-RECOVER-SIBLING-ADVISORY')
    const token = 'sibling:123#page'
    const manifest = { selected: [{ page_id: '123', artifact_ids: ['123#page'] }],
      artifacts: [{ artifact_id: '123#page', status: 'usable', source_token: token }] }
    const feedback = buildSiblingCitationFeedback(manifest)
    const recoverResolver = vi.fn(async ({ spineOutputPath, bindingsOutputPath }) => {
      await writeJson(spineOutputPath, { feature_key: 'X-RECOVER-SIBLING-ADVISORY', interactions: [],
        dimensions: [{ id: 'flow', values: [{ value: 'save', required_client: true }] }] })
      await writeJson(bindingsOutputPath, { bindings: [{ obligation_id: fixture.obligationId, disposition: 'represented',
        targets: [{ dimension_id: 'flow', value: 'save' }], evidence_refs: [fixture.sourceRef] }] })
    })
    const finalizeRecoveredSpineFn = async ({ candidateSpine }) => ({
      spine: { ...candidateSpine, source_accounting: [{ source: 'sibling_plans', outcome: 'empty', evidence: 'manifest', reason: 'uncited' }] },
      failures: [], siblingConsumption: { code: 'SIBLING_EVIDENCE_NOT_CITED', message: 'selected sibling evidence was not cited' },
      siblingFeedback: feedback,
    })

    await expect(resealCurrentSpineCoverage({
      featureId: 'X-RECOVER-SIBLING-ADVISORY', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver, finalizeRecoveredSpineFn,
    })).rejects.toThrow(/SIBLING_EVIDENCE_NOT_CITED.*sibling:123#page/s)
    const receipt = await resealCurrentSpineCoverage({
      featureId: 'X-RECOVER-SIBLING-ADVISORY', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver, finalizeRecoveredSpineFn,
    })
    expect(receipt).toMatchObject({ status: 'accepted', recovery_advisories: [expect.stringMatching(/SIBLING_EVIDENCE_NOT_CITED/)] })
    expect(recoverResolver).toHaveBeenCalledTimes(2)
    const promoted = JSON.parse(await readFile(join(fixture.runDir, 'coverage_spine.json'), 'utf8'))
    expect(promoted.source_accounting[0].reason).toMatch(/did not cite after 1 feedback round/)
  })

  it('rethrows orchestrator control flow and reuses the persisted recovery output on resume', async () => {
    const fixture = await seedPendingRun('X-RECOVER-CONTROL')
    const recoverResolver = recoveryResolver(fixture)
    const signal = new OrchestratorSpawnSignal(join(fixture.runDir, 'control-flow-manifest.json'))
    await expect(resealCurrentSpineCoverage({
      featureId: 'X-RECOVER-CONTROL', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
      finalizeRecoveredSpineFn: async () => { throw signal },
    })).rejects.toBe(signal)
    const receipt = await resealCurrentSpineCoverage({
      featureId: 'X-RECOVER-CONTROL', runDir: fixture.runDir,
      beforeReview: fixture.beforeReview, recoverResolver,
      finalizeRecoveredSpineFn: testFinalizeRecoveredSpine,
    })
    expect(receipt.status).toBe('accepted')
    expect(recoverResolver).toHaveBeenCalledOnce()
  })
})
