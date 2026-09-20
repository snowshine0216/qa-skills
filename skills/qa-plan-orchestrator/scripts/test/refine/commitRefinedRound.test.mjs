// New coverage (batch-7, step 8: commit/archive transaction) for
// lib/refine/commitRefinedRound.mjs — the commit-phase tail of runRefine,
// previously inlined with no direct unit test of its own (only end-to-end
// exercise via the subprocess suites: refine.runSmoke.test.mjs's "UX gate
// smoke (c)/(e)" arrival-clears cases, refine.spineResolve.test.mjs's
// post-refresh-manifest round-trip, refine.pendingReviewNotice.test.mjs,
// cliMatrix.refine.test.mjs's marker-order traces — ALL unchanged and
// re-verified green after this extraction).
//
// This file pins the ARCHIVE ORDERING invariant directly (call-order
// tracking via injected buildRefineEvidenceManifest/writeXmindmarkCompanion —
// legitimate because runRefine already threads these two functions in as
// plain parameters, resolved once via its own dynamic import('./runPhase.mjs');
// this is not a new injection seam, just the pre-existing composition made
// visible to a test) and the figma-pending-clear-on-arrival / never-unconditional
// contract at the commit-phase orchestration level.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { commitRefinedRound } from '../../lib/refine/commitRefinedRound.mjs'
import { applyRefine } from '../../lib/refine/applyRefine.mjs'
import {
  AUTOMATION_REQUIREMENTS_FILENAME,
  planSha256,
} from '../../lib/automationRequirements/schema.mjs'
import { validateAutomationRequirements } from '../../lib/automationRequirements/validate.mjs'
import { buildSpineCoverageReceipt } from '../../lib/spineEvidence/spineCoverageReceipt.mjs'

const FEATURE_ID = 'BCIN-COMMIT1'

function seedRunDir() {
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-commitround-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'qa_plan_final.md'), 'OLD PLAN')
  writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({ dispositions: [] }))
  return runDir
}

// Real state shape (loadState's return shape: { taskPath, runPath, task, run })
// — task.json / run.json are written by saveState, which this test lets run
// for real against the temp runDir.
function baseState(runDir, overrides = {}) {
  return {
    taskPath: join(runDir, 'task.json'),
    runPath: join(runDir, 'run.json'),
    task: { feature_id: FEATURE_ID, provisional: [] },
    run: { feature_id: FEATURE_ID },
    ...overrides,
  }
}

function fakeManifestFns(calls) {
  return {
    buildRefineEvidenceManifest: async (runDir, lifecycleHashes) => {
      calls.push(['buildRefineEvidenceManifest', runDir, lifecycleHashes])
      return { hashes: { ...(lifecycleHashes || {}) } }
    },
    writeXmindmarkCompanion: async (xmindmarkPath, finalPathArg, finalizationRecordPath, ts, runDir) => {
      calls.push(['writeXmindmarkCompanion', xmindmarkPath])
      writeFileSync(xmindmarkPath, 'xmindmark stub')
    },
  }
}

function seedAcceptedEmptySpineEvidence(runDir, mapping) {
  const json = (value) => `${JSON.stringify(value, null, 2)}\n`
  const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
  const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: FEATURE_ID, sources: [] }
  const values = {
    source_manifest: json(manifest),
    obligations: json({ schema: 'qpo-spine-source-obligations/v1', feature_id: FEATURE_ID, source_manifest_sha256: digest(json(manifest)), sources: [], obligations: [] }),
    bindings: json({ bindings: [] }),
    spine: json({ feature_key: FEATURE_ID, dimensions: [], interactions: [], platform_matrix: [] }),
    decision_snapshot: json({ presence: 'absent', decisions: {} }),
  }
  values.source_review = json({
    feature_id: FEATURE_ID, status: 'accepted', source_manifest_sha256: digest(values.source_manifest),
    obligations_sha256: digest(values.obligations), source_dispositions: [], missing_families: [], findings: [],
  })
  const spineReview = { feature_id: FEATURE_ID, status: 'accepted' }
  for (const [role, bytes] of Object.entries(values)) {
    spineReview[`${role === 'decision_snapshot' ? 'decisions' : role}_sha256`] = digest(bytes)
  }
  values.spine_review = json(spineReview)
  const paths = {
    source_manifest: 'context/spine_source_manifest.json', obligations: 'context/spine_source_obligations.json',
    bindings: 'context/spine_obligation_bindings.json', spine: 'coverage_spine.json',
    decision_snapshot: 'context/spine_decision_snapshot.json', source_review: 'context/spine_source_review.json',
    spine_review: 'context/spine_obligation_review.json',
  }
  const artifacts = Object.fromEntries(Object.entries(paths).map(([role, path]) => [role, { path, bytes: values[role] }]))
  for (const row of Object.values(artifacts)) writeFileSync(join(runDir, row.path), row.bytes)
  writeFileSync(join(runDir, 'context', 'spine_coverage_receipt.json'), json(buildSpineCoverageReceipt({ featureId: FEATURE_ID, artifacts })))
  writeFileSync(join(runDir, 'spine_mapping.json'), json(mapping))
}

function priorSpineTransaction() {
  const json = (value) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
  return {
    priorAuthority: {
      spineBytes: json({ feature_key: FEATURE_ID, marker: 'prior-accepted-spine' }),
      bindingsBytes: json({ bindings: [], marker: 'prior-accepted-bindings' }),
    },
    priorReceipt: json({ status: 'accepted', marker: 'prior-accepted-receipt' }),
  }
}

function expectPriorAuthorityRestored(runDir, transaction) {
  expect(readFileSync(join(runDir, 'coverage_spine.json'))).toEqual(transaction.priorAuthority.spineBytes)
  expect(readFileSync(join(runDir, 'context', 'spine_obligation_bindings.json'))).toEqual(transaction.priorAuthority.bindingsBytes)
  expect(readFileSync(join(runDir, 'context', 'spine_coverage_receipt.json'))).toEqual(transaction.priorReceipt)
}

function seedPersistedAuthorityTransaction(runDir, transaction) {
  const transactionDir = join(runDir, '.staging', 'refine-authority-transaction')
  mkdirSync(transactionDir, { recursive: true })
  writeFileSync(join(transactionDir, 'prior_coverage_spine.json'), transaction.priorAuthority.spineBytes)
  writeFileSync(join(transactionDir, 'prior_spine_obligation_bindings.json'), transaction.priorAuthority.bindingsBytes)
  writeFileSync(join(transactionDir, 'prior_spine_coverage_receipt.json'), transaction.priorReceipt)
  writeFileSync(join(transactionDir, 'active.json'), '{}\n')
}

describe('commitRefinedRound — archive ordering (plan -> dispositions -> spine-resolution -> state -> xmindmark -> manifest)', () => {
  let runDir
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('commits the plan, archives dispositions AND spine-resolution (when present), saves state, writes xmindmark, then rewrites the manifest — in that order', async () => {
    runDir = seedRunDir()
    writeFileSync(join(runDir, 'coverage_spine.json'), '{}')
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), '{}')
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')

    const calls = []
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns(calls)

    const relocations = []
    const sidecars = []
    await commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath,
      plan: 'NEW PLAN', auditSidecar: { removed: [] },
      state: baseState(runDir), captureArrived: false, pendingReview: null,
      lifecycleHashes: { 'capability:lifecycle': 'h' }, manifestPath,
      buildRefineEvidenceManifest, writeXmindmarkCompanion,
      recordRelocationFn: async (...args) => relocations.push(args),
      prepareExecutionContractFn: async ({ planText, sourcePath }) => {
        expect(readFileSync(sourcePath, 'utf8')).toBe(planText)
        return { plan_sha256: 'refined-plan-digest' }
      },
      writeExecutionContractSidecarFn: async (...args) => sidecars.push(args),
    })

    // Plan committed.
    expect(readFileSync(finalPath, 'utf8')).toBe('NEW PLAN')
    // Dispositions archived (renamed away, never left at the live path).
    expect(existsSync(dispositionsPath)).toBe(false)
    // Spine resolution archived too (it was present).
    expect(existsSync(join(runDir, 'refine_spine_resolution.json'))).toBe(false)
    // State saved (task.json exists — saveState's real write).
    expect(existsSync(join(runDir, 'task.json'))).toBe(true)
    // Xmindmark written (via the injected fn, called after state save).
    expect(existsSync(join(runDir, 'qa_plan_final.xmindmark'))).toBe(true)
    // Manifest rewritten, fresh (not the pre-computed prevManifest — carries the
    // lifecycle hash this round stamped).
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.hashes['capability:lifecycle']).toBe('h')

    // ORDER: writeXmindmarkCompanion (called after state save) precedes the final
    // buildRefineEvidenceManifest call (the manifest rewrite, last step of the round).
    expect(calls.map((c) => c[0])).toEqual(['writeXmindmarkCompanion', 'buildRefineEvidenceManifest'])
    expect(relocations).toEqual([
      [runDir, 'refine', dispositionsPath, expect.stringMatching(/refine_dispositions_pre-refine_.+\.json$/)],
      [runDir, 'refine', join(runDir, 'refine_spine_resolution.json'), expect.stringMatching(/refine_spine_resolution_pre-refine_.+\.json$/)],
    ])
    expect(sidecars).toEqual([[runDir, { plan_sha256: 'refined-plan-digest' }]])
  })

  it('classifies and hashes exact commit-bound bytes after an add and pending-review transform', async () => {
    runDir = seedRunDir()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])
    const baseline = [
      'Plan',
      '- Cat',
      '    - Sub',
      '        * <P1> Existing',
      '            - Applies to: Library-Report/authoring',
      '                - Run existing flow',
      '                    - Existing flow succeeds',
    ].join('\n')
    const { plan } = applyRefine({ baseline, dispositions: { dispositions: [{
      scenario_title: '<P2> Added by refine', disposition: 'add', reason: 'new evidence',
      category: 'Cat', subcategory: 'Sub', new_matrix: ['Library-Report/authoring'],
      steps: [{ action: 'Run added flow', expected: 'Added flow succeeds' }],
    }] } })
    const sidecars = []

    await commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath, plan,
      auditSidecar: { removed: [] }, captureArrived: true,
      pendingReview: { slug: 'draft-capability', path: '/knowledge/draft-capability.md' },
      state: baseState(runDir, { task: { feature_id: FEATURE_ID, provisional: [{ kind: 'figma-pending', created_at: 'x' }] } }),
      lifecycleHashes: {}, manifestPath, buildRefineEvidenceManifest, writeXmindmarkCompanion,
      prepareExecutionContractFn: async ({ planText, sourcePath }) => {
        const source = readFileSync(sourcePath, 'utf8')
        expect(source).toBe(planText)
        expect(source).toContain('<P2> Added by refine')
        expect(source).toContain('Capability article draft-capability is an UNREVIEWED draft')
        return { plan_sha256: createHash('sha256').update(source).digest('hex') }
      },
      writeExecutionContractSidecarFn: async (...args) => sidecars.push(args),
    })

    const committed = readFileSync(finalPath, 'utf8')
    expect(sidecars[0][1].plan_sha256).toBe(createHash('sha256').update(committed).digest('hex'))
    const automation = JSON.parse(readFileSync(join(runDir, AUTOMATION_REQUIREMENTS_FILENAME), 'utf8'))
    expect(automation.plan_sha256).toBe(planSha256(committed))
    expect(validateAutomationRequirements(automation, { planText: committed, featureId: FEATURE_ID }))
      .toEqual({ ok: true, failures: [] })
  })

  it('skips the spine-resolution archive when no refine_spine_resolution.json exists this round (degraded-spine round)', async () => {
    runDir = seedRunDir()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])

    await commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath,
      plan: 'NEW PLAN', auditSidecar: { removed: [] },
      state: baseState(runDir), captureArrived: false, pendingReview: null,
      lifecycleHashes: {}, manifestPath, buildRefineEvidenceManifest, writeXmindmarkCompanion,
    })

    expect(existsSync(dispositionsPath)).toBe(false) // still archived unconditionally
    // No spine-resolution archive file to find (it never existed) — no crash, no-op.
  })
})

describe('commitRefinedRound — figma-pending clears ONLY on captureArrived (ADR-0016/G4)', () => {
  let runDir
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('captureArrived=false: the figma-pending marker is retained in the saved task.json, even with a marker present', async () => {
    runDir = seedRunDir()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])

    await commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath,
      plan: 'NEW PLAN', auditSidecar: { removed: [] },
      state: baseState(runDir, { task: { feature_id: FEATURE_ID, provisional: [{ kind: 'figma-pending', created_at: 'x' }] } }),
      captureArrived: false, pendingReview: null, lifecycleHashes: {}, manifestPath,
      buildRefineEvidenceManifest, writeXmindmarkCompanion,
    })

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.provisional.some((m) => m.kind === 'figma-pending')).toBe(true)
  })

  it('captureArrived=true: the figma-pending marker IS cleared in the saved task.json', async () => {
    runDir = seedRunDir()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])

    await commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath,
      plan: 'NEW PLAN', auditSidecar: { removed: [] },
      state: baseState(runDir, { task: { feature_id: FEATURE_ID, provisional: [{ kind: 'figma-pending', created_at: 'x' }] } }),
      captureArrived: true, pendingReview: null, lifecycleHashes: {}, manifestPath,
      buildRefineEvidenceManifest, writeXmindmarkCompanion,
    })

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.provisional.some((m) => m.kind === 'figma-pending')).toBe(false)
  })
})

describe('commitRefinedRound — simplified generator does not write a sidecar', () => {
  let runDir
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('passes state.task into prepareExecutionContractFn and writes no sidecar when it returns null', async () => {
    runDir = seedRunDir()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])
    const seen = []
    const sidecars = []

    await commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath,
      plan: 'NEW PLAN', auditSidecar: { removed: [] },
      state: baseState(runDir, {
        task: { feature_id: FEATURE_ID, generator: 'simplified', provisional: [] },
      }),
      captureArrived: false, pendingReview: null, lifecycleHashes: {}, manifestPath,
      buildRefineEvidenceManifest, writeXmindmarkCompanion,
      prepareExecutionContractFn: async (args) => {
        seen.push(args)
        return null
      },
      writeExecutionContractSidecarFn: async (...args) => sidecars.push(args),
    })

    expect(seen).toHaveLength(1)
    expect(seen[0].task).toEqual(expect.objectContaining({ generator: 'simplified' }))
    expect(sidecars).toEqual([])
    expect(existsSync(join(runDir, 'qa_execution_contract.json'))).toBe(false)
  })

  it('still writes qa_automation_requirements.json for a simplified generator', async () => {
    runDir = seedRunDir()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])
    const plan = [
      'Plan',
      '- Cat',
      '    - Sub',
      '        * <P1> First-open consumption shows a stamp',
      '            - Applies to: Library-Report/consumption',
      '                - Open the catalog item the first time',
      '                    - The stamp is a valid timestamp',
    ].join('\n')

    await commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath, plan,
      auditSidecar: { removed: [] },
      state: baseState(runDir, {
        task: { feature_id: FEATURE_ID, generator: 'simplified', provisional: [] },
      }),
      captureArrived: false, pendingReview: null, lifecycleHashes: {}, manifestPath,
      buildRefineEvidenceManifest, writeXmindmarkCompanion,
      prepareExecutionContractFn: async () => null,
      writeExecutionContractSidecarFn: async () => {
        throw new Error('simplified refine must not write qa_execution_contract.json')
      },
    })

    expect(existsSync(join(runDir, 'qa_execution_contract.json'))).toBe(false)
    const committed = readFileSync(finalPath, 'utf8')
    const sidecar = JSON.parse(readFileSync(join(runDir, AUTOMATION_REQUIREMENTS_FILENAME), 'utf8'))
    expect(sidecar.plan_sha256).toBe(planSha256(committed))
    expect(validateAutomationRequirements(sidecar, { planText: committed, featureId: FEATURE_ID }))
      .toEqual({ ok: true, failures: [] })
    expect(sidecar.requirements).toHaveLength(1)
  })
})

describe('commitRefinedRound — automation requirements promotion boundary', () => {
  let runDir
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('commits a Library paired plan with a sidecar digest matching the committed bytes', async () => {
    runDir = seedRunDir()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])
    const plan = [
      'Plan',
      '- Cat',
      '    - Sub',
      '        * <P1> First-open consumption shows a stamp',
      '            - Applies to: Library-Report/consumption',
      '                - Open the catalog item the first time',
      '                    - The stamp is a valid timestamp',
    ].join('\n')

    await commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath, plan,
      auditSidecar: { removed: [] },
      state: baseState(runDir), captureArrived: false, pendingReview: null,
      lifecycleHashes: {}, manifestPath, buildRefineEvidenceManifest, writeXmindmarkCompanion,
    })

    const committed = readFileSync(finalPath, 'utf8')
    expect(committed).toBe(plan)
    const sidecar = JSON.parse(readFileSync(join(runDir, AUTOMATION_REQUIREMENTS_FILENAME), 'utf8'))
    expect(sidecar.plan_sha256).toBe(planSha256(committed))
    expect(validateAutomationRequirements(sidecar, { planText: committed, featureId: FEATURE_ID }))
      .toEqual({ ok: true, failures: [] })
  })

  it('refuses a purpose-only Library plan and leaves the baseline plan untouched', async () => {
    runDir = seedRunDir()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])
    const plan = [
      'Plan',
      '- Cat',
      '    - Sub',
      '        * <P1> Purpose-looking open',
      '            - Applies to: Library-Report/authoring',
      '                - Open the item',
    ].join('\n')

    await expect(commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath, plan,
      auditSidecar: { removed: [] },
      state: baseState(runDir), captureArrived: false, pendingReview: null,
      lifecycleHashes: {}, manifestPath, buildRefineEvidenceManifest, writeXmindmarkCompanion,
    })).rejects.toThrow(/PLAN_ACTION_QUALITY/)

    expect(readFileSync(finalPath, 'utf8')).toBe('OLD PLAN')
    expect(existsSync(join(runDir, AUTOMATION_REQUIREMENTS_FILENAME))).toBe(false)
    expect(existsSync(dispositionsPath)).toBe(true)
  })

  it('refuses generic refine actions before any publication write', async () => {
    runDir = seedRunDir()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])
    const plan = [
      'Plan',
      '- Cat',
      '    - Sub',
      '        * <P1> Generic refine output',
      '            - Applies to: Library-Report/authoring',
      '                - Exercise the source-backed change on the named product surface with the applicable fixture and supported user.',
      '                    - The saved report keeps the selected metric filter and displays the expected rows.',
    ].join('\n')

    await expect(commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath, plan,
      auditSidecar: { removed: [] },
      state: baseState(runDir), captureArrived: false, pendingReview: null,
      lifecycleHashes: {}, manifestPath, buildRefineEvidenceManifest, writeXmindmarkCompanion,
    })).rejects.toThrow(/PLAN_ACTION_QUALITY/)

    expect(readFileSync(finalPath, 'utf8')).toBe('OLD PLAN')
    expect(existsSync(join(runDir, AUTOMATION_REQUIREMENTS_FILENAME))).toBe(false)
    expect(existsSync(join(runDir, 'context', 'clarification_closure.json'))).toBe(false)
    expect(existsSync(dispositionsPath)).toBe(true)
  })

  it('refuses missing strict spine mapping before publication writes', async () => {
    runDir = seedRunDir()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])
    const plan = [
      'Plan',
      '- Cat',
      '    - Sub',
      '        * <P1> Concrete refine output',
      '            - Applies to: Library-Report/authoring',
      '                - Open the report editor, add metric Revenue to the filter, and save the report.',
      '                    - The saved report retains the Revenue filter and displays the matching rows.',
    ].join('\n')

    await expect(commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath, plan,
      auditSidecar: { removed: [] },
      state: baseState(runDir, { task: { feature_id: FEATURE_ID, provisional: [], spine_coverage_contract_version: 1 } }),
      captureArrived: false, pendingReview: null, lifecycleHashes: {}, manifestPath,
      buildRefineEvidenceManifest, writeXmindmarkCompanion,
    })).rejects.toThrow(/spine_mapping\.json|ENOENT/)

    expect(readFileSync(finalPath, 'utf8')).toBe('OLD PLAN')
    expect(existsSync(join(runDir, AUTOMATION_REQUIREMENTS_FILENAME))).toBe(false)
    expect(existsSync(join(runDir, 'context', 'clarification_closure.json'))).toBe(false)
    expect(existsSync(dispositionsPath)).toBe(true)
  })

  it('refuses a stale strict spine mapping before publication writes', async () => {
    runDir = seedRunDir()
    seedAcceptedEmptySpineEvidence(runDir, { stale_row: 'Removed scenario title' })
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])
    const plan = [
      'Plan', '- Cat', '    - Sub', '        * <P1> Concrete refine output',
      '            - Applies to: Library-Report/authoring',
      '                - Open the report editor, add metric Revenue to the filter, and save the report.',
      '                    - The saved report retains the Revenue filter and displays the matching rows.',
    ].join('\n')

    await expect(commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath, plan,
      auditSidecar: { removed: [] },
      state: baseState(runDir, { task: { feature_id: FEATURE_ID, provisional: [], spine_coverage_contract_version: 1 } }),
      captureArrived: false, pendingReview: null, lifecycleHashes: {}, manifestPath,
      buildRefineEvidenceManifest, writeXmindmarkCompanion,
    })).rejects.toThrow(/PLAN_SPINE_COVERAGE_INVALID.*Removed scenario title/)

    expect(readFileSync(finalPath, 'utf8')).toBe('OLD PLAN')
    expect(existsSync(join(runDir, AUTOMATION_REQUIREMENTS_FILENAME))).toBe(false)
    expect(existsSync(join(runDir, 'context', 'clarification_closure.json'))).toBe(false)
    expect(existsSync(dispositionsPath)).toBe(true)
  })

  it('restores prior accepted authority when a generic plan fails after accepted refresh', async () => {
    runDir = seedRunDir()
    seedAcceptedEmptySpineEvidence(runDir, {})
    const spineTransaction = priorSpineTransaction()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])
    const plan = [
      'Plan', '- Cat', '    - Sub', '        * <P1> Generic refine output',
      '            - Applies to: Library-Report/authoring',
      '                - Exercise the source-backed change on the named product surface with the applicable fixture and supported user.',
      '                    - The saved report retains its filter and displays the expected rows.',
    ].join('\n')

    await expect(commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath, plan, spineTransaction,
      auditSidecar: { removed: [] },
      state: baseState(runDir, { task: { feature_id: FEATURE_ID, provisional: [], spine_coverage_contract_version: 1 } }),
      captureArrived: false, pendingReview: null, lifecycleHashes: {}, manifestPath,
      buildRefineEvidenceManifest, writeXmindmarkCompanion,
    })).rejects.toThrow(/PLAN_ACTION_QUALITY/)

    expectPriorAuthorityRestored(runDir, spineTransaction)
    expect(readFileSync(finalPath, 'utf8')).toBe('OLD PLAN')
    expect(existsSync(join(runDir, AUTOMATION_REQUIREMENTS_FILENAME))).toBe(false)
    expect(existsSync(join(runDir, 'context', 'clarification_closure.json'))).toBe(false)
    expect(existsSync(dispositionsPath)).toBe(true)
  })

  it.each([
    ['missing', null, /spine_mapping\.json|ENOENT/],
    ['stale', { stale_row: 'Removed scenario title' }, /PLAN_SPINE_COVERAGE_INVALID.*Removed scenario title/],
  ])('restores prior accepted authority when %s mapping fails after accepted refresh', async (_label, mapping, expected) => {
    runDir = seedRunDir()
    seedAcceptedEmptySpineEvidence(runDir, mapping ?? {})
    if (mapping === null) rmSync(join(runDir, 'spine_mapping.json'))
    const spineTransaction = priorSpineTransaction()
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])
    const plan = [
      'Plan', '- Cat', '    - Sub', '        * <P1> Concrete refine output',
      '            - Applies to: Library-Report/authoring',
      '                - Open the report editor, add metric Revenue to the filter, and save the report.',
      '                    - The saved report retains the Revenue filter and displays the matching rows.',
    ].join('\n')

    await expect(commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath, plan, spineTransaction,
      auditSidecar: { removed: [] },
      state: baseState(runDir, { task: { feature_id: FEATURE_ID, provisional: [], spine_coverage_contract_version: 1 } }),
      captureArrived: false, pendingReview: null, lifecycleHashes: {}, manifestPath,
      buildRefineEvidenceManifest, writeXmindmarkCompanion,
    })).rejects.toThrow(expected)

    expectPriorAuthorityRestored(runDir, spineTransaction)
    expect(readFileSync(finalPath, 'utf8')).toBe('OLD PLAN')
    expect(existsSync(join(runDir, AUTOMATION_REQUIREMENTS_FILENAME))).toBe(false)
    expect(existsSync(join(runDir, 'context', 'clarification_closure.json'))).toBe(false)
    expect(existsSync(dispositionsPath)).toBe(true)
  })

  it('restores prior accepted authority when execution preparation fails before plan commit', async () => {
    runDir = seedRunDir()
    seedAcceptedEmptySpineEvidence(runDir, {})
    const spineTransaction = priorSpineTransaction()
    seedPersistedAuthorityTransaction(runDir, spineTransaction)
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])
    const plan = [
      'Plan', '- Cat', '    - Sub', '        * <P1> Concrete refine output',
      '            - Applies to: Library-Report/authoring',
      '                - Open the report editor and save the report.',
      '                    - The saved report reopens with its configuration intact.',
    ].join('\n')

    await expect(commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath, plan, spineTransaction,
      auditSidecar: { removed: [] }, state: baseState(runDir),
      captureArrived: false, pendingReview: null, lifecycleHashes: {}, manifestPath,
      buildRefineEvidenceManifest, writeXmindmarkCompanion,
      prepareExecutionContractFn: async () => { throw new Error('injected execution preparation failure') },
    })).rejects.toThrow(/injected execution preparation failure/)

    expectPriorAuthorityRestored(runDir, spineTransaction)
    expect(readFileSync(finalPath, 'utf8')).toBe('OLD PLAN')
    expect(existsSync(join(runDir, AUTOMATION_REQUIREMENTS_FILENAME))).toBe(false)
    expect(existsSync(join(runDir, 'context', 'clarification_closure.json'))).toBe(false)
    expect(existsSync(dispositionsPath)).toBe(true)
  })

  it('retains refreshed authority and closes its transaction after successful plan commit', async () => {
    runDir = seedRunDir()
    seedAcceptedEmptySpineEvidence(runDir, {})
    const refreshedSpine = readFileSync(join(runDir, 'coverage_spine.json'))
    const spineTransaction = priorSpineTransaction()
    seedPersistedAuthorityTransaction(runDir, spineTransaction)
    const finalPath = join(runDir, 'qa_plan_final.md')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    const { buildRefineEvidenceManifest, writeXmindmarkCompanion } = fakeManifestFns([])
    const plan = [
      'Plan', '- Cat', '    - Sub', '        * <P1> Concrete refine output',
      '            - Applies to: Library-Report/authoring',
      '                - Open the report editor and save the report.',
      '                    - The saved report reopens with its configuration intact.',
    ].join('\n')

    await commitRefinedRound({
      runDir, featureId: FEATURE_ID, finalPath, dispositionsPath, plan, spineTransaction,
      auditSidecar: { removed: [] },
      state: baseState(runDir, { task: { feature_id: FEATURE_ID, provisional: [], spine_coverage_contract_version: 1 } }),
      captureArrived: false, pendingReview: null, lifecycleHashes: {}, manifestPath,
      buildRefineEvidenceManifest, writeXmindmarkCompanion,
    })

    expect(readFileSync(finalPath, 'utf8')).toBe(plan)
    expect(readFileSync(join(runDir, 'coverage_spine.json'))).toEqual(refreshedSpine)
    expect(existsSync(join(runDir, '.staging', 'refine-authority-transaction'))).toBe(false)
  })
})
