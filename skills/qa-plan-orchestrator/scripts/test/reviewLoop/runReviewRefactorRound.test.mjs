import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runReviewRefactorRound } from '../../lib/reviewLoop/runReviewRefactorRound.mjs'
import {
  resolveNextReviewRound,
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
  archiveReviewRoundMaterials,
} from '../../lib/reviewLoop/archiveReviewRound.mjs'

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
    expect(reviewManifest.requests[0].openclaw.agentName).toBe('qa-reviewer')
    expect(reviewManifest.requests[0].openclaw.args.output_file).toBe(paths.reviewOutput)

    await writeFile(paths.reviewOutput, '## Review Summary\n- BF-1\n', 'utf8')
    await writeFile(paths.reviewNotes, '## Blocking Findings\n- BF-1\n', 'utf8')
    await writeFile(paths.reviewDelta, '## Final Disposition\n- return phase5a\n', 'utf8')

    const refactorSignal = await captureSignal(() => runReviewRefactorRound(args))
    const refactorManifest = JSON.parse(await readFile(refactorSignal.manifestPath, 'utf8'))
    expect(refactorManifest.requests).toHaveLength(1)
    expect(refactorManifest.requests[0].openclaw.agentName).toBe('qa-refactor')
    expect(refactorManifest.requests[0].openclaw.args.output_file).toBe(paths.refactorOutput)
    expect(refactorManifest.requests[0].openclaw.args.output_draft_path).toBe(paths.draft)
    expect(refactorManifest.requests[0].openclaw.args.task).toContain(paths.reviewNotes)
    expect(refactorManifest.requests[0].openclaw.args.task).toContain(paths.reviewDelta)
    expect(refactorManifest.requests[0].openclaw.args.task).toContain(paths.preservationAudit)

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
    expect(manifest.requests[0].openclaw.agentName).toBe('qa-refactor')
    expect(manifest.requests[0].openclaw.args.output_file).toBe(paths.refactorOutput)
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
    expect(manifest.requests[0].openclaw.agentName).toBe('qa-refactor')
    expect(manifest.requests[0].openclaw.args.output_file).toBe(paths.refactorOutput)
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
    expect(manifest.requests[0].openclaw.args.task).toContain(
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

  it('absent seed + absent review dispatches reviewer after creating a seed', async () => {
    const fixture = await seededFixture()
    const args = { phaseId: 'phase5a', featureId: FEATURE_ID, runDir, task: fixture.task }
    const signal = await captureSignal(() => runReviewRefactorRound(args))
    const manifest = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(manifest.requests[0].openclaw.agentName).toBe('qa-reviewer')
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
    expect(manifest.requests[0].openclaw.agentName).toBe('qa-reviewer')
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
})
