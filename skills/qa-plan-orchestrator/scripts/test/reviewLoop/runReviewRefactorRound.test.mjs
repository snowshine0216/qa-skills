import { afterEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runReviewRefactorRound } from '../../lib/reviewLoop/runReviewRefactorRound.mjs'
import {
  resolveNextReviewRound,
  resolvePhase5aSeedPaths,
  resolveReadableReviewRoundPaths,
  reviewRoundPaths,
} from '../../lib/reviewLoop/reviewRoundPaths.mjs'
import { runSpawnPhase } from '../../lib/spawn/runSpawnPhase.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import {
  decidePhaseLifecycleFromRunDir,
  resolveLifecycleAttempt,
} from '../../lib/workflowState/phaseLifecycle.mjs'
import { isCachedOutputResume } from '../../lib/spawn/maxAttemptsGuardrail.mjs'
import {
  archiveCachedAgentOutput,
  archivePhase5aSeedMaterials,
  archiveReviewRoundMaterials,
} from '../../lib/reviewLoop/archiveReviewRound.mjs'
import { gatherPhase5aSeedBundle } from '../../lib/reviewLoop/phase5aReviewSeedInputs.mjs'
import { ensurePhase5aSeed } from '../../lib/reviewLoop/phase5aReviewSeedStore.mjs'
import {
  PHASE5A_SEED_DIGEST_PREFIX,
  renderPhase5aSeed,
} from '../../lib/reviewLoop/phase5aReviewSeed.mjs'
import { resolvePhase5aRoundStatePath } from '../../lib/reviewLoop/phase5aRoundState.mjs'
import { validatePhase5aHydration } from '../../lib/reviewLoop/phase5aHydrationValidator.mjs'
import { prepareRefactorOnlyRepair } from '../../lib/reviewLoop/refactorRepairPaths.mjs'

const FEATURE_ID = 'BCIN-ROUND-TEST'

async function buildFixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'review-refactor-round-'))
  await mkdir(join(runDir, 'context'), { recursive: true })
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFile(join(runDir, 'context', `artifact_lookup_${FEATURE_ID}.md`), '# Lookup\n', 'utf8')
  await writeFile(
    join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'),
    '- Core\n    - Flow\n        - <P1> original\n            - verify original\n',
    'utf8'
  )
  const task = {
    feature_id: FEATURE_ID,
    phase5a_round: 0,
    phase5a_disk_round: 0,
    latest_draft_path: join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'),
  }
  await writeFile(join(runDir, 'task.json'), `${JSON.stringify(task, null, 2)}\n`, 'utf8')
  return { runDir, task }
}

async function captureSignal(run) {
  try {
    await run()
  } catch (error) {
    if (error instanceof OrchestratorSpawnSignal) return error
    throw error
  }
  throw new Error('Expected OrchestratorSpawnSignal to be thrown')
}

describe('runReviewRefactorRound', () => {
  let runDir

  afterEach(async () => {
    if (runDir) await rm(runDir, { recursive: true, force: true })
    runDir = undefined
  })

  it('dispatches traced reviewer and refactor legs, then completes on the third resume', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const args = {
      phaseId: 'phase5a',
      featureId: FEATURE_ID,
      runDir,
      task: fixture.task,
    }
    const paths = reviewRoundPaths({ ...args, round: 1 })

    const reviewSignal = await captureSignal(() => runReviewRefactorRound(args))
    const reviewManifest = JSON.parse(await readFile(reviewSignal.manifestPath, 'utf8'))
    expect(reviewManifest.requests).toHaveLength(1)
    expect(reviewManifest.requests[0].dispatch.agentName).toBe('qa-reviewer')
    expect(reviewManifest.requests[0].dispatch.args.output_file).toBe(paths.reviewOutput)

    await writeFile(paths.reviewOutput, '## Review Summary\n- BF-1\n', 'utf8')
    await writeFile(paths.reviewNotes, '## Blocking Findings\n- BF-1\n', 'utf8')
    await writeFile(paths.reviewDelta, '## Final Disposition\n- return phase5a\n', 'utf8')

    const refactorSignal = await captureSignal(() => runReviewRefactorRound(args))
    const refactorManifest = JSON.parse(await readFile(refactorSignal.manifestPath, 'utf8'))
    expect(refactorManifest.requests).toHaveLength(1)
    expect(refactorManifest.requests[0].dispatch.agentName).toBe('qa-refactor')
    expect(refactorManifest.requests[0].dispatch.args.output_file).toBe(paths.refactorOutput)
    expect(refactorManifest.requests[0].dispatch.args.output_draft_path).toBe(paths.draft)
    expect(refactorManifest.requests[0].dispatch.args.task).toContain(paths.reviewNotes)
    expect(refactorManifest.requests[0].dispatch.args.task).toContain(paths.reviewDelta)
    expect(refactorManifest.requests[0].dispatch.args.task).toContain(paths.preservationAudit)

    await writeFile(paths.refactorOutput, '## Refactor Summary\n- BF-1 resolved\n', 'utf8')
    await writeFile(
      paths.draft,
      '- Core\n    - Flow\n        - <P1> revised\n            - verify revised\n',
      'utf8'
    )

    await expect(runReviewRefactorRound(args)).resolves.toEqual(paths)

    const trace = (await readFile(join(runDir, 'trace.jsonl'), 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter((record) => record.kind === 'llm')
    expect(trace.map((record) => [record.agent_name, record.lifecycle])).toEqual([
      ['qa-reviewer', 'dispatched'],
      ['qa-reviewer', 'completed'],
      ['qa-refactor', 'dispatched'],
      ['qa-refactor', 'completed'],
    ])
    expect(new Set(trace.map((record) => record.call_id))).toHaveLength(2)
    expect(new Set(trace.map((record) => record.attempt))).toEqual(new Set([1]))
  })

  it('wires the second phase resume to qa-refactor before post-validation', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const paths = reviewRoundPaths({
      phaseId: 'phase5a',
      featureId: FEATURE_ID,
      runDir,
      round: 1,
    })

    await captureSignal(() => runSpawnPhase(FEATURE_ID, runDir, 'phase5a'))
    await writeFile(paths.reviewOutput, '## Review Summary\n- BF-1\n', 'utf8')
    await writeFile(paths.reviewNotes, '## Blocking Findings\n- BF-1\n', 'utf8')
    await writeFile(paths.reviewDelta, '## Final Disposition\n- return phase5a\n', 'utf8')

    const refactorSignal = await captureSignal(() => runSpawnPhase(FEATURE_ID, runDir, 'phase5a'))
    const manifest = JSON.parse(await readFile(refactorSignal.manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-refactor')
    expect(manifest.requests[0].dispatch.args.output_file).toBe(paths.refactorOutput)
  })

  it('reuses digest-pinned reviewer artifacts and injects exact repair feedback without reviewer redispatch', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task: fixture.task }
    const paths = reviewRoundPaths({ ...args, round: 1 })
    await writeFile(paths.reviewOutput, 'review summary\n', 'utf8')
    await writeFile(paths.reviewNotes, 'review notes\n', 'utf8')
    await writeFile(paths.reviewDelta, '## Verdict After Refactor\n- accept\n', 'utf8')
    await writeFile(paths.refactorOutput, 'bad refactor\n', 'utf8')
    await writeFile(paths.draft, 'bad draft\n', 'utf8')
    const repair = await prepareRefactorOnlyRepair({
      phaseId: 'phase5a',
      runDir,
      outputFiles: Object.values(paths),
      findings: [{
        id: 'rvw_fixed',
        owner: 'phase5a-refactor',
        label: 'phase5a executable steps',
        failure: 'missing observable oracle',
      }],
    })

    const signal = await captureSignal(() => runReviewRefactorRound(args))
    const manifest = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.requests[0].openclaw.agentName).toBe('qa-refactor')
    expect(manifest.requests[0].openclaw.args.task).toContain(repair.feedbackPath)
    expect(manifest.requests[0].openclaw.args.task).toContain('missing observable oracle')
    expect(manifest.requests[0].openclaw.args.output_file).toBe(
      repair.state.attempts[0].refactor_output_path,
    )
    expect(manifest.requests[0].openclaw.args.output_draft_path).toBe(repair.outputDraftPath)
    expect(await readFile(paths.reviewOutput, 'utf8')).toBe('review summary\n')
  })

  it('refuses to dispatch after round five exhausts both refactor-only repairs', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const task = { ...fixture.task, phase5a_round: 4, phase5a_disk_round: 4 }
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task }
    const paths = reviewRoundPaths({ ...args, round: 5 })
    await Promise.all(Object.values(paths).map((path) => writeFile(path, path)))
    const findings = [{ id: 'rvw_1', owner: 'phase5a-refactor', label: 'draft', failure: 'bad' }]
    await prepareRefactorOnlyRepair({ phaseId: 'phase5a', runDir, outputFiles: Object.values(paths), findings })
    await prepareRefactorOnlyRepair({ phaseId: 'phase5a', runDir, outputFiles: Object.values(paths), findings })
    await prepareRefactorOnlyRepair({ phaseId: 'phase5a', runDir, outputFiles: Object.values(paths), findings })

    await expect(runReviewRefactorRound(args)).rejects.toThrow(/review-round-exhausted.*round 5/s)
  })

  it('traces two repairs as distinct calls while keeping one reviewer dispatch and one reviewer round', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task: fixture.task }
    const paths = reviewRoundPaths({ ...args, round: 1 })

    await captureSignal(() => runReviewRefactorRound(args))
    await writeFile(paths.reviewOutput, 'review summary\n')
    await writeFile(paths.reviewNotes, 'review notes\n')
    await writeFile(paths.reviewDelta, '## Verdict After Refactor\n- accept\n')
    await captureSignal(() => runReviewRefactorRound(args))
    await writeFile(paths.refactorOutput, 'bad original refactor\n')
    await writeFile(paths.draft, 'bad original draft\n')
    await runReviewRefactorRound(args)

    const finding = [{ id: 'rvw_fixed', owner: 'phase5a-refactor', label: 'draft', failure: 'missing oracle' }]
    const repair1 = await prepareRefactorOnlyRepair({
      phaseId: 'phase5a', runDir, outputFiles: Object.values(paths), findings: finding,
    })
    await captureSignal(() => runReviewRefactorRound(args))
    const attempt1 = repair1.state.attempts[0]
    await writeFile(attempt1.refactor_output_path, 'repair one\n')
    await writeFile(attempt1.output_draft_path, 'repair one draft\n')
    await runReviewRefactorRound(args)

    const repair2 = await prepareRefactorOnlyRepair({
      phaseId: 'phase5a', runDir,
      outputFiles: [...Object.values(paths), attempt1.refactor_output_path, attempt1.output_draft_path],
      findings: finding,
    })
    await captureSignal(() => runReviewRefactorRound(args))
    const attempt2 = repair2.state.attempts[1]
    await writeFile(attempt2.refactor_output_path, 'repair two\n')
    await writeFile(attempt2.output_draft_path, 'repair two draft\n')
    await runReviewRefactorRound(args)

    const dispatched = (await readFile(join(runDir, 'trace.jsonl'), 'utf8')).trim().split('\n')
      .map(JSON.parse).filter((row) => row.kind === 'llm' && row.lifecycle === 'dispatched')
    expect(dispatched.filter((row) => row.agent_name === 'qa-reviewer')).toHaveLength(1)
    expect(dispatched.filter((row) => row.agent_name === 'qa-refactor')).toHaveLength(3)
    expect(new Set(dispatched.map((row) => row.call_id))).toHaveLength(4)
    expect(new Set(dispatched.map((row) => row.attempt))).toEqual(new Set([1]))
    expect(fixture.task.phase5a_round).toBe(0)
  })

  it('keeps both qa-refactor definitions compatible with accept and immutable paths', async () => {
    const definitions = await Promise.all([
      readFile(join(process.cwd(), '.claude', 'agents', 'qa-refactor.agent.md'), 'utf8'),
      readFile(join(process.cwd(), '.github', 'agents', 'qa-refactor.agent.md'), 'utf8'),
    ])

    for (const definition of definitions) {
      expect(definition).toContain('round-specific')
      expect(definition).toMatch(/accept.*byte-for-byte/is)
      expect(definition).not.toContain('verdict (must be `- return phase5a` or `- return phase5b`)')
    }
    expect(definitions[0]).toBe(definitions[1])
  })

  it('keeps cost attempts and all material paths monotonic across four rounds', () => {
    const rounds = [1, 2, 3, 4].map((round) => ({
      attempt: resolveLifecycleAttempt({
        phaseId: 'phase5a',
        task: { phase5a_round: round - 1, phase5a_disk_round: round - 1 },
      }),
      paths: reviewRoundPaths({
        phaseId: 'phase5a',
        featureId: FEATURE_ID,
        runDir: '/run',
        round,
      }),
    }))

    expect(rounds.map(({ attempt }) => attempt)).toEqual([1, 2, 3, 4])
    const materialPaths = rounds.flatMap(({ paths }) => Object.values(paths))
    expect(new Set(materialPaths).size).toBe(materialPaths.length)
    expect(materialPaths.every((path) => /_r[1-4](?:\.|_)/.test(path))).toBe(true)
  })

  it('refuses to mix one current-round artifact with one legacy artifact', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const paths = reviewRoundPaths({
      phaseId: 'phase5a',
      featureId: FEATURE_ID,
      runDir,
      round: 1,
    })
    await writeFile(paths.reviewNotes, '# current notes\n', 'utf8')
    await writeFile(join(runDir, 'context', `review_notes_${FEATURE_ID}.md`), '# legacy notes\n', 'utf8')
    await writeFile(join(runDir, 'context', `review_delta_${FEATURE_ID}.md`), '- accept\n', 'utf8')

    await expect(resolveReadableReviewRoundPaths({
      phaseId: 'phase5a',
      featureId: FEATURE_ID,
      runDir,
      round: 1,
    })).rejects.toThrow(/PARTIAL_REVIEW_ARTIFACTS/)
  })

  it('archives cached reviewer output when its material artifact pair is incomplete', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task: fixture.task }
    const paths = reviewRoundPaths({ ...args, round: 1 })
    await writeFile(paths.reviewOutput, '## Review Summary\n', 'utf8')
    await writeFile(paths.reviewNotes, '# notes without delta\n', 'utf8')

    await expect(runReviewRefactorRound(args)).rejects.toThrow(/PARTIAL_REVIEW_ARTIFACTS/)
    await expect(readFile(paths.reviewOutput, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects a legacy pair when a cached current-round reviewer summary exists', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task: fixture.task }
    const paths = reviewRoundPaths({ ...args, round: 1 })
    await writeFile(paths.reviewOutput, '## Review Summary\n', 'utf8')
    await writeFile(join(runDir, 'context', `review_notes_${FEATURE_ID}.md`), '# stale notes\n', 'utf8')
    await writeFile(join(runDir, 'context', `review_delta_${FEATURE_ID}.md`), '- accept\n', 'utf8')

    await expect(runReviewRefactorRound(args)).rejects.toThrow(/PARTIAL_REVIEW_ARTIFACTS/)
    await expect(readFile(paths.reviewOutput, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('redispatches refactor when its summary exists but its draft is missing', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task: fixture.task }
    const paths = reviewRoundPaths({ ...args, round: 1 })
    await writeFile(paths.reviewOutput, '## Review Summary\n', 'utf8')
    await writeFile(paths.reviewNotes, '# notes\n', 'utf8')
    await writeFile(paths.reviewDelta, '## Final Disposition\n- return phase5a\n', 'utf8')
    await writeFile(paths.refactorOutput, '## Refactor Summary\npartial write\n', 'utf8')

    const signal = await captureSignal(() => runReviewRefactorRound(args))
    const manifest = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-refactor')
    expect(manifest.requests[0].dispatch.args.output_file).toBe(paths.refactorOutput)
  })

  it('advances after an archived rejected review round', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    await writeFile(
      join(runDir, 'phase5a_review_output_r1.md.rejected-20260731_130000Z'),
      '# rejected\n',
      'utf8'
    )

    await expect(resolveNextReviewRound({
      phaseId: 'phase5a',
      runDir,
      task: fixture.task,
    })).resolves.toBe(2)
  })

  it('uses the recovered artifact round for lifecycle and cache accounting', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const round2 = reviewRoundPaths({
      phaseId: 'phase5a',
      featureId: FEATURE_ID,
      runDir,
      round: 2,
    })
    await writeFile(
      join(runDir, 'phase5a_review_output_r1.md.rejected-20260731_130000Z'),
      '# rejected\n',
      'utf8'
    )
    await writeFile(round2.reviewOutput, '# cached round 2 reviewer\n', 'utf8')

    await expect(decidePhaseLifecycleFromRunDir({ runDir, phaseId: 'phase5a' }))
      .resolves.toMatchObject({ attempt: 2 })
    await expect(isCachedOutputResume('phase5a', FEATURE_ID, runDir, fixture.task))
      .resolves.toBe(true)
  })

  it('uses the recovered round for reviewer sidecar paths', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const scenarios = Array.from({ length: 20 }, (_, index) =>
      `        - <P1> repeated dashboard workflow ${index + 1}\n            - verify repeated dashboard workflow`
    ).join('\n')
    await writeFile(
      fixture.task.latest_draft_path,
      `- Core\n    - Flow\n${scenarios}\n`,
      'utf8'
    )
    await writeFile(
      join(runDir, 'phase5a_review_output_r1.md.rejected-20260731_130000Z'),
      '# rejected\n',
      'utf8'
    )

    const signal = await captureSignal(() => runReviewRefactorRound({
      phaseId: 'phase5a',
      featureId: FEATURE_ID,
      runDir,
      task: fixture.task,
    }))
    const manifest = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.args.task).toContain(
      `duplicate_candidates_${FEATURE_ID}_r2.md`
    )
  })

  it('archives a complete cached refactor pair when immutable review inputs are absent', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task: fixture.task }
    const paths = reviewRoundPaths({ ...args, round: 1 })
    await writeFile(paths.reviewOutput, '# reviewer\n', 'utf8')
    await writeFile(paths.refactorOutput, '# refactor\n', 'utf8')
    await writeFile(paths.draft, '# draft\n', 'utf8')

    await expect(runReviewRefactorRound(args)).rejects.toThrow(/PARTIAL_REVIEW_ARTIFACTS/)
    await expect(readFile(paths.reviewOutput, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(paths.refactorOutput, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('blocks recovery when a cached sentinel cannot be archived', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const paths = reviewRoundPaths({
      phaseId: 'phase5a',
      featureId: FEATURE_ID,
      runDir,
      round: 1,
    })
    const timestamp = '20260731_140000Z'
    await writeFile(paths.reviewOutput, '# cached reviewer\n', 'utf8')
    await mkdir(`${paths.reviewOutput}.rejected-${timestamp}`)

    await expect(archiveReviewRoundMaterials({
      phaseId: 'phase5a',
      featureId: FEATURE_ID,
      runDir,
      round: 1,
      timestamp,
    })).rejects.toThrow(/ROUND_ARCHIVE_INCOMPLETE/)
  })

  it('blocks refactor redispatch when its cached summary cannot be archived', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const outputPath = join(runDir, 'phase5a_refactor_output_r1.md')
    const timestamp = '20260731_150000Z'
    await writeFile(outputPath, '# cached refactor\n', 'utf8')
    await mkdir(`${outputPath}.rejected-${timestamp}`)

    await expect(archiveCachedAgentOutput({
      outputPath,
      phaseId: 'phase5a',
      runDir,
      timestamp,
    })).rejects.toThrow(/ROUND_ARCHIVE_INCOMPLETE/)
  })

  it('fails closed when phase 5a seed files cannot be archived', async () => {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    const seedPaths = resolvePhase5aSeedPaths({ runDir, round: 1 })
    const timestamp = '20260731_160000Z'
    await mkdir(join(runDir, 'seeds'), { recursive: true })
    await writeFile(seedPaths.markdown, '# seed\n', 'utf8')
    await mkdir(`${seedPaths.markdown}.rejected-${timestamp}`)

    await expect(archivePhase5aSeedMaterials({
      runDir,
      round: 1,
      timestamp,
    })).rejects.toThrow(/ROUND_ARCHIVE_INCOMPLETE/)
  })
})

describe('runReviewRefactorRound — Phase 5a seeded recovery matrix', () => {
  let runDir

  afterEach(async () => {
    if (runDir) await rm(runDir, { recursive: true, force: true })
    runDir = undefined
  })

  async function seededFixture() {
    const fixture = await buildFixture()
    runDir = fixture.runDir
    fixture.task.phase5a_review_seed_enabled = true
    await writeFile(join(runDir, 'task.json'), `${JSON.stringify(fixture.task, null, 2)}\n`, 'utf8')
    await writeFile(join(runDir, 'context', `coverage_ledger_${FEATURE_ID}.md`), [
      '## Acceptance Criteria Traceability',
      '| ac_id | ac_text | source |',
      '| --- | --- | --- |',
      '| AC1 | Works | explicit |',
    ].join('\n'), 'utf8')
    await writeFile(join(runDir, 'context', `coverage_ledger_${FEATURE_ID}.json`), JSON.stringify({
      risk_vectors: [{ display_id: 'RISK-001', priority: 'P1' }],
    }), 'utf8')
    return fixture
  }

  function hydrateNotesFromModel(model, seedDigest) {
    const plan = 'EndToEnd'
    const contextRows = model.identities.artifactSections.map((row) => {
      const disposition = row.artifactSection === '(document)' ? 'excluded' : 'consumed'
      const mapped = disposition === 'excluded' ? '—' : plan
      const checkpoint = disposition === 'excluded' ? 'n/a' : 'traced'
      const notes = disposition === 'excluded'
        ? 'Explicitly excluded by design'
        : 'Concrete mapping notes'
      return `| ${row.artifactPath} | ${row.artifactSection} | ${disposition} | ${mapped} | ${checkpoint} | ${notes} |`
    })
    const preservationRows = model.identities.scenarios.map((row) => (
      `| ${row.renderedPlanPath} | present | preserved | draft comparison | pass | Scenario retained with same behavior |`
    ))
    const checklistRows = model.identities.checklistSections.map((row) => (
      `| ${row.section} | Checkpoint 1 | pass | context/coverage_ledger_${FEATURE_ID}.md | none |`
    ))
    const acRows = model.identities.acceptanceCriteria.map((row) => (
      `| ${row.acId} | ${row.acText} | mapped | ${model.identities.scenarios[0]?.renderedPlanPath || 'scenario'} |`
    ))
    const lensRows = model.identities.lenses.map((row) => (
      `| ${row.lensId} | ${row.lensName} | yes | design §3 | none | pass |`
    ))
    const riskRows = model.identities.risks.map((row) => (
      `| ${row.riskId} | ${row.priority} | original | direct | verified workstation route | pass |`
    ))
    return [
      `<!-- ${PHASE5A_SEED_DIGEST_PREFIX}:${seedDigest} -->`,
      '',
      '## Context Artifact Coverage Audit',
      '| artifact_path | artifact_section | disposition | mapped_plan_section | checkpoint | notes |',
      '| --- | --- | --- | --- | --- | --- |',
      ...contextRows,
      '',
      '## Coverage Preservation Audit',
      '| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |',
      '| --- | --- | --- | --- | --- | --- |',
      ...preservationRows,
      '',
      '## Section Review Checklist',
      '| section | checkpoint | status | evidence | required_action |',
      '| --- | --- | --- | --- | --- |',
      ...checklistRows,
      '',
      '## Acceptance Criteria Coverage Audit',
      '| ac_id | ac_text | disposition | mapped_scenario_titles |',
      '| --- | --- | --- | --- |',
      ...acRows,
      '',
      '## Coverage Completeness Lens Audit',
      '| lens_id | lens_name | applicable | evidence | gap_summary | status |',
      '| --- | --- | --- | --- | --- | --- |',
      ...lensRows,
      '',
      '## Risk Traceability Audit',
      '| risk_id | priority | scenario_titles | coverage | route | disposition |',
      '| --- | --- | --- | --- | --- | --- |',
      ...riskRows,
      '',
    ].join('\n')
  }

  async function writeValidSeedAndHydratedTriad(fixture) {
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task: fixture.task }
    const paths = reviewRoundPaths({ ...args, round: 1 })
    const seedPaths = resolvePhase5aSeedPaths({ runDir, round: 1 })
    const { model, manifest } = await gatherPhase5aSeedBundle({
      featureId: FEATURE_ID,
      runDir,
      priorDraftPath: fixture.task.latest_draft_path,
    })
    await ensurePhase5aSeed({ paths: seedPaths, model, manifest })
    const notes = hydrateNotesFromModel(model, manifest.seed_digest)
    expect(validatePhase5aHydration({ notes, manifest }).ok).toBe(true)
    await writeFile(paths.reviewOutput, '## Review Summary\n- BF-1\n', 'utf8')
    await writeFile(paths.reviewNotes, notes, 'utf8')
    await writeFile(paths.reviewDelta, '## Final Disposition\n- return phase5a\n', 'utf8')
    return { args, paths, seedPaths, model, manifest, notes }
  }

  it('absent seed + absent review dispatches reviewer after creating a seed', async () => {
    const fixture = await seededFixture()
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task: fixture.task }
    const signal = await captureSignal(() => runReviewRefactorRound(args))
    const manifest = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-reviewer')
    const seedMd = join(runDir, 'seeds', 'phase5a_review_r1.md')
    await expect(readFile(seedMd, 'utf8')).resolves.toContain('__PHASE5A_UNRESOLVED__')
  })

  it('archives occupied partial review triad before redispatch when seed is missing', async () => {
    const fixture = await seededFixture()
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task: fixture.task }
    const paths = reviewRoundPaths({ ...args, round: 1 })
    await writeFile(paths.reviewOutput, '## Review Summary\n', 'utf8')
    await writeFile(paths.reviewNotes, '# notes only\n', 'utf8')

    const signal = await captureSignal(() => runReviewRefactorRound(args))
    const manifest = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-reviewer')
    await expect(readFile(paths.reviewOutput, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(paths.reviewNotes, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('blocks refactor and archives when hydration is invalid after reviewer', async () => {
    const fixture = await seededFixture()
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task: fixture.task }
    const paths = reviewRoundPaths({ ...args, round: 1 })

    await captureSignal(() => runReviewRefactorRound(args))
    await writeFile(paths.reviewOutput, '## Review Summary\n- BF-1\n', 'utf8')
    await writeFile(paths.reviewNotes, '## Blocking Findings\n- incomplete hydration\n', 'utf8')
    await writeFile(paths.reviewDelta, '## Final Disposition\n- return phase5a\n', 'utf8')

    let caught = null
    try {
      await runReviewRefactorRound(args)
    } catch (error) {
      caught = error
    }
    expect(caught?.code || String(caught?.message)).toMatch(/PHASE5A_HYDRATION_INVALID/)
    await expect(readFile(paths.reviewNotes, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(join(runDir, 'seeds', 'phase5a_review_r1.md'), 'utf8'))
      .rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('valid seed only reuses the seed pair and dispatches reviewer', async () => {
    const fixture = await seededFixture()
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task: fixture.task }
    const seedPaths = resolvePhase5aSeedPaths({ runDir, round: 1 })
    // Prepass writes this advisory file; include it before seeding so reuse is byte-stable.
    await writeFile(
      join(runDir, 'context', 'collapse_evidence_advisories.md'),
      '# Collapse evidence topicality advisories\n\n_no off-topic collapse evidence detected_\n',
      'utf8',
    )
    const { model, manifest } = await gatherPhase5aSeedBundle({
      featureId: FEATURE_ID,
      runDir,
      priorDraftPath: fixture.task.latest_draft_path,
    })
    await ensurePhase5aSeed({ paths: seedPaths, model, manifest })
    const seedBefore = await readFile(seedPaths.markdown, 'utf8')

    const signal = await captureSignal(() => runReviewRefactorRound(args))
    const dispatch = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(dispatch.requests[0].dispatch.agentName).toBe('qa-reviewer')
    expect(await readFile(seedPaths.markdown, 'utf8')).toBe(seedBefore)
    expect(JSON.parse(await readFile(seedPaths.manifest, 'utf8')).seed_digest).toBe(manifest.seed_digest)
  })

  it('skip-reviewer continues to refactor and persists notes SHA first', async () => {
    const fixture = await seededFixture()
    const { args, paths, notes } = await writeValidSeedAndHydratedTriad(fixture)
    const expectedSha = createHash('sha256').update(notes, 'utf8').digest('hex')

    const signal = await captureSignal(() => runReviewRefactorRound(args))
    const dispatch = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(dispatch.requests[0].dispatch.agentName).toBe('qa-refactor')
    expect(dispatch.requests[0].dispatch.args.output_file).toBe(paths.refactorOutput)

    const state = JSON.parse(await readFile(resolvePhase5aRoundStatePath({ runDir, round: 1 }), 'utf8'))
    expect(state.hydrated_review_notes_sha256).toBe(expectedSha)
  })

  it('archives partial seed before reuse and redispatches reviewer', async () => {
    const fixture = await seededFixture()
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task: fixture.task }
    const paths = reviewRoundPaths({ ...args, round: 1 })
    const seedPaths = resolvePhase5aSeedPaths({ runDir, round: 1 })
    const { model } = await gatherPhase5aSeedBundle({
      featureId: FEATURE_ID,
      runDir,
      priorDraftPath: fixture.task.latest_draft_path,
    })
    await mkdir(join(runDir, 'seeds'), { recursive: true })
    await writeFile(seedPaths.markdown, renderPhase5aSeed(model), 'utf8')
    await writeFile(paths.reviewOutput, '## Review Summary\npartial\n', 'utf8')

    const signal = await captureSignal(() => runReviewRefactorRound(args))
    const dispatch = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(dispatch.requests[0].dispatch.agentName).toBe('qa-reviewer')
    await expect(readFile(paths.reviewOutput, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    const regenerated = JSON.parse(await readFile(seedPaths.manifest, 'utf8'))
    expect(regenerated.seed_digest).toMatch(/^[a-f0-9]{64}$/)
  })

  it('digest mismatch with complete hydration-valid triad archives and redispatches reviewer', async () => {
    const fixture = await seededFixture()
    const { args, paths, seedPaths, manifest } = await writeValidSeedAndHydratedTriad(fixture)
    const digestBefore = manifest.seed_digest

    await writeFile(join(runDir, 'context', `coverage_ledger_${FEATURE_ID}.md`), [
      '## Acceptance Criteria Traceability',
      '| ac_id | ac_text | action |',
      '| --- | --- | --- |',
      '| AC1 | Works | explicit |',
      '| AC2 | Extra criterion after seed | explicit |',
    ].join('\n'), 'utf8')

    const signal = await captureSignal(() => runReviewRefactorRound(args))
    const dispatch = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(dispatch.requests[0].dispatch.agentName).toBe('qa-reviewer')
    await expect(readFile(paths.reviewNotes, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(paths.reviewOutput, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    const regenerated = JSON.parse(await readFile(seedPaths.manifest, 'utf8'))
    expect(regenerated.seed_digest).not.toBe(digestBefore)
  })

  it('digest mismatch with existing refactor+draft archives and redispatches reviewer', async () => {
    const fixture = await seededFixture()
    const { args, paths, seedPaths, manifest } = await writeValidSeedAndHydratedTriad(fixture)
    const digestBefore = manifest.seed_digest
    await writeFile(paths.refactorOutput, '## Refactor Summary\n- stale resume\n', 'utf8')
    await writeFile(
      paths.draft,
      '- Core\n    - Flow\n        - <P1> revised\n            - verify revised\n',
      'utf8',
    )

    await writeFile(join(runDir, 'context', `coverage_ledger_${FEATURE_ID}.md`), [
      '## Acceptance Criteria Traceability',
      '| ac_id | ac_text | action |',
      '| --- | --- | --- |',
      '| AC1 | Works | explicit |',
      '| AC2 | Extra criterion after seed | explicit |',
    ].join('\n'), 'utf8')

    const signal = await captureSignal(() => runReviewRefactorRound(args))
    const dispatch = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(dispatch.requests[0].dispatch.agentName).toBe('qa-reviewer')
    await expect(readFile(paths.reviewNotes, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(paths.refactorOutput, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(join(runDir, 'seeds', 'phase5a_review_r1.md'), 'utf8'))
      .resolves.toContain('__PHASE5A_UNRESOLVED__')
    const regenerated = JSON.parse(await readFile(seedPaths.manifest, 'utf8'))
    expect(regenerated.seed_digest).not.toBe(digestBefore)
  })

  it('throws PHASE5A_PARTIAL_REVIEW_OUTPUT when reviewer returns an incomplete triad', async () => {
    const fixture = await seededFixture()
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task: fixture.task }
    const paths = reviewRoundPaths({ ...args, round: 1 })

    let caught = null
    try {
      await runReviewRefactorRound({
        ...args,
        runSingleAgentFn: async (_agentId, _prompt, outputFile) => {
          await writeFile(outputFile, '## Review Summary\npartial only\n', 'utf8')
          await writeFile(paths.reviewNotes, '## Blocking Findings\n- BF-1\n', 'utf8')
        },
      })
    } catch (error) {
      caught = error
    }
    expect(caught?.code || String(caught?.message)).toMatch(/PHASE5A_PARTIAL_REVIEW_OUTPUT/)
    await expect(readFile(paths.reviewOutput, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(join(runDir, 'seeds', 'phase5a_review_r1.md'), 'utf8'))
      .rejects.toMatchObject({ code: 'ENOENT' })
  })
})
