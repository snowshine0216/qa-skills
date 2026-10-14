import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveFrozenProviderInventory } from '../../lib/frozenEvidence/phaseAdapters.mjs'
import { readFrozenRuntime } from '../../lib/frozenEvidence/runtime.mjs'
import { runPhaseCli } from '../../lib/runPhase.mjs'
import { FIXTURE_PHASE_IDS, runFrozenFixtureAcceptance } from './fixtureAcceptance.mjs'
import {
  ARCHIVE_ROOT, archivedFixture, cleanupFixtureDirs, digest, fixture, githubCapture, trackFixtureDir,
  withFixtureEnv,
} from './frozenFixtureBuilders.mjs'
const PHASES = [...FIXTURE_PHASE_IDS]
const SOURCE_OBLIGATION_IDS = [
  'obl-7d4cb9059b98cf5a21130ddc',
  'obl-bf6b097f91ddfcd56efcc0be',
  'obl-c1c9a97daad2258a8ca013a6',
]
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')

function json(value) { return `${JSON.stringify(value, null, 2)}\n` }

function strictFinalSpine(input) {
  const candidate = JSON.parse(readFileSync(join(input.cacheRoot, 'phase2_5', 'coverage_spine.json'), 'utf8'))
  const siblingPath = join(input.runDir, 'context', `sibling_plans_${input.featureId}`, '_fetch.json')
  return {
    ...candidate, feature_key: input.featureId,
    feature_type: 'net-new', legacy_reference: null, capability_applicability: 'not-applicable',
    operator_overrides: { added: [], excluded: [] }, spine_contract_version: 2,
    source_accounting: [
      { source: 'capability_matrix', outcome: 'not-applicable', evidence: `skills/qa-plan-orchestrator/references/parity-map/${input.featureId}.json`, reason: 'capability_applicability "not-applicable" (feature_type net-new) — capability lane not required' },
      { source: 'sibling_plans', evidence: relative(REPO_ROOT, siblingPath).split(sep).join('/'), outcome: 'not-applicable', reason: 'phase-1 produced no sibling manifest (grandfathered/pre-lane run)' },
      { source: 'taxonomy_backstop', outcome: 'used', evidence: 'skills/qa-plan-orchestrator/references/interrogation-taxonomy.md' },
    ],
  }
}

function seedStrictSpineReview(input) {
  const context = join(input.cacheRoot, 'phase2_5', 'context')
  mkdirSync(context, { recursive: true })
  const sourceReview = readFileSync(join(context, 'spine_source_review.json'), 'utf8')
  const bindings = readFileSync(join(context, 'spine_obligation_bindings.json'), 'utf8')
  const candidates = ['jira', 'confluence', 'github'].map((family) => ({
    ...JSON.parse(readFileSync(join(input.cacheRoot, 'phase1', 'context', `spine_source_candidates_${family}.json`), 'utf8')),
    source_family: family,
  }))
  const sources = candidates.flatMap((row) => row.sources.map((source) => ({ ...source, source_family: row.source_family })))
  const obligationRows = candidates.flatMap((row) => row.obligations)
  const sourceManifest = json({ schema: 'qpo-spine-source-manifest/v1', feature_id: input.featureId, sources })
  const obligations = json({
    schema: 'qpo-spine-source-obligations/v1', feature_id: input.featureId,
    source_manifest_sha256: digest(sourceManifest), sources, obligations: obligationRows,
  })
  writeFileSync(join(context, 'spine_obligation_review.json'), json({
    feature_id: input.featureId, status: 'accepted',
    source_manifest_sha256: digest(sourceManifest), obligations_sha256: digest(obligations),
    bindings_sha256: digest(bindings), spine_sha256: digest(json(strictFinalSpine(input))),
    decisions_sha256: digest(json({ presence: 'absent', decisions: {} })), source_review_sha256: digest(sourceReview),
  }))
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  delete process.env.EVAL_FIXTURES_DIR
  cleanupFixtureDirs()
})

describe('frozen fixture acceptance', () => {
  it('runs the ordinary no-frozen entrypoint without adding frozen runtime state', async () => {
    const root = trackFixtureDir(mkdtempSync(join(tmpdir(), 'qpo-normal-no-frozen-')))
    const runDir = join(root, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'jira_issue_NORMAL-NO-FROZEN.md'), '# controlled normal fixture\n')

    await runPhaseCli(['phase2', 'NORMAL-NO-FROZEN', runDir])

    expect(await readFrozenRuntime({ runDir })).toBeNull()
    expect(resolveFrozenProviderInventory({ runDir, runtime: null, family: 'jira' })).toBeNull()
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).current_phase).toBe('phase_2_artifact_index')
  })

  it('runs the literal fourteen-phase production entrypoints from cached outputs without live retrieval or dispatch', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-08-08T12:00:00.000Z'))
    const input = archivedFixture()
    seedStrictSpineReview(input)
    const liveNetwork = vi.fn(() => { throw new Error('LIVE_NETWORK_TOUCHED') })
    vi.stubGlobal('fetch', liveNetwork)
    const stdout = vi.spyOn(process.stdout, 'write')
    const log = vi.spyOn(console, 'log')
    const exit = vi.spyOn(process, 'exit').mockImplementation((code) => { throw new Error(`UNEXPECTED_PROCESS_EXIT:${code}`) })
    process.env.EVAL_FIXTURES_DIR = '/ambient-eval-fixtures'

    const result = await withFixtureEnv(input, () => runFrozenFixtureAcceptance({
      ...input,
      asOf: input.manifest.as_of,
      jiraInventory: { rows: [
        { key: 'FEAT-1', type: 'Feature', excluded: false },
        { key: 'STORY-2', type: 'Story', excluded: false },
        { key: 'DEF-3', type: 'Defect', excluded: false },
      ] },
    }))

    expect(result.evalFixturesDir).toBeNull()
    expect(process.env.EVAL_FIXTURES_DIR).toBe('/ambient-eval-fixtures')
    expect(result.phaseRows.map((row) => row.stage)).toEqual(PHASES)
    expect(result.binding.materialized).toHaveLength(12)
    expect(result.binding.materialized.map((row) => relative(input.runDir, row.targetPath).split(sep).join('/'))
      .filter((path) => String(path).includes('spine_'))).toEqual([])
    expect(result.siblingPlans).toEqual({ enabled: false, outcome: 'disabled' })
    expect(result.githubCatalog.map((entry) => entry.id)).toEqual(['PR-10'])
    expect(result.githubExcludedLedger.map((entry) => entry.id)).toEqual(['PR-11', 'PR-12'])
    expect(result.sideEffects.wikiCompileStamp)
      .toBe(join(input.knowledgeDir, 'raw', 'qa-plan-orchestrator', 'BCVE-6124', '.compiled_from.json'))
    expect(existsSync(result.sideEffects.wikiCompileStamp)).toBe(true)
    expect(JSON.parse(readFileSync(join(input.runDir, 'context', 'spine_coverage_receipt.json'), 'utf8')))
      .toMatchObject({ status: 'accepted', unresolved_obligation_ids: [] })
    const obligations = JSON.parse(readFileSync(join(input.runDir, 'context', 'spine_source_obligations.json'), 'utf8'))
    expect(obligations.obligations.map((row) => row.obligation_id).sort()).toEqual(SOURCE_OBLIGATION_IDS)
    const bindings = JSON.parse(readFileSync(join(input.runDir, 'context', 'spine_obligation_bindings.json'), 'utf8'))
    expect(bindings.bindings.map((row) => row.obligation_id).sort()).toEqual(SOURCE_OBLIGATION_IDS)
    expect(existsSync(join(
      input.runDir, '.staging', 'wiki', 'qa-plan-orchestrator', 'BCVE-6124', '.compiled_from.json',
    ))).toBe(false)
    expect(liveNetwork).not.toHaveBeenCalled()
    expect(exit).not.toHaveBeenCalled()
    const stdoutText = stdout.mock.calls.flat().join('')
    expect(stdoutText).not.toContain('SPAWN_MANIFEST')
    expect(log.mock.calls.flat().join('')).toContain('[wiki][compile] Compile skipped: article_already_current')
    expect(JSON.parse(readFileSync(join(input.runDir, 'task.json'), 'utf8')).current_phase).toBe('phase_7_finalization')
    const run = JSON.parse(readFileSync(join(input.runDir, 'run.json'), 'utf8'))
    expect(run.validation_history.reduce((count, row) => count + row.validators.length, 0)).toBe(72) // +1: phase6 plan tree check (ADR 0037)
    expect(run.unsatisfied_request_requirements).toEqual([])
    const traceRows = readFileSync(join(input.runDir, 'trace.jsonl'), 'utf8').trim().split('\n')
      .map((line) => JSON.parse(line))
    const closedStages = traceRows.filter((row) => row.kind === 'stage' && row.lifecycle === 'close')
      .map((row) => row.stage)
    expect(closedStages).toEqual(PHASES)
    const wikiStepIndex = traceRows.findIndex((row) => row.kind === 'step' && row.name === 'wiki_knowledge_injection')
    const phase7CloseIndex = traceRows.findIndex((row) => row.kind === 'stage' && row.stage === 'phase7' && row.lifecycle === 'close')
    expect(wikiStepIndex).toBeGreaterThan(-1)
    expect(wikiStepIndex).toBeLessThan(phase7CloseIndex)
    const rawDiffStep = traceRows.find((row) => row.kind === 'step' && row.name === 'github_raw_diff_capture')
    expect(rawDiffStep).toMatchObject({ status: 'ok' })
    expect(rawDiffStep.reason).toContain('1 patch file(s) recorded')
    expect(Object.values(result.sideEffects).every(existsSync)).toBe(true)
    const rawPatch = readFileSync(result.sideEffects.rawDiffPatch, 'utf8')
    expect(rawPatch).toBe(result.githubCatalog[0].diff.content)
    expect(digest(rawPatch)).toBe(result.githubCatalog[0].diff.sha256)
    expect(readFileSync(result.sideEffects.rawDiffIndex, 'utf8')).toContain('| PR-10 | pull_request | PR-10.patch |')
    expect(readdirSync(join(input.runDir, 'context', 'github_raw_diff_BCVE-6124')))
      .toEqual(['PR-10.patch', 'index.md'])
    const phase0KnowledgeDiff = JSON.parse(readFileSync(result.sideEffects.phase0KnowledgeDiff, 'utf8'))
    const phase7KnowledgeDiff = JSON.parse(readFileSync(result.sideEffects.phase7KnowledgeDiff, 'utf8'))
    expect(phase0KnowledgeDiff).toMatchObject({ phase: 'phase0', scope: 'trial_local' })
    expect(phase7KnowledgeDiff).toMatchObject({ phase: 'phase7', scope: 'trial_local' })
    expect(phase0KnowledgeDiff.change_count).toBeGreaterThan(0)
    expect(phase7KnowledgeDiff).toMatchObject({
      added: [],
      changed: [], removed: [], change_count: 0,
    })
    const spawned = readdirSync(input.runDir, { recursive: true })
      .filter((path) => String(path).includes('SPAWN_MANIFEST') || String(path).includes('.orch-'))
    expect(spawned).toEqual([])

    const archivedManifestText = readFileSync(join(ARCHIVE_ROOT, 'frozen-evidence-manifest.json'), 'utf8')
    const archivedTask = JSON.parse(readFileSync(join(ARCHIVE_ROOT, 'task.json'), 'utf8'))
    const archivedRun = JSON.parse(readFileSync(join(ARCHIVE_ROOT, 'run.json'), 'utf8'))
    const archivedTrace = readFileSync(join(ARCHIVE_ROOT, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(archivedTask.frozen_evidence.manifest_digest).toBe(digest(archivedManifestText))
    expect(archivedRun.frozen_evidence).toEqual(archivedTask.frozen_evidence)
    expect(archivedTrace.filter((row) => row.kind === 'stage' && row.lifecycle === 'close').map((row) => row.stage)).toEqual(PHASES)
    expect(archivedRun.validation_history.reduce((count, row) => count + row.validators.length, 0)).toBe(59)
    expect(archivedTrace.find((row) => row.kind === 'step' && row.name === 'github_raw_diff_capture'))
      .toMatchObject({ status: 'ok' })
    const archivedWikiIndex = archivedTrace.findIndex((row) => row.kind === 'step' && row.name === 'wiki_knowledge_injection')
    const archivedPhase7Close = archivedTrace.findIndex((row) => row.kind === 'stage' && row.stage === 'phase7' && row.lifecycle === 'close')
    expect(archivedWikiIndex).toBeLessThan(archivedPhase7Close)
  })

  it.each([
    ['search ledger', (capture) => ({ ...capture, searchLedger: capture.searchLedger.slice(1) })],
    ['catalog', (capture) => ({ ...capture, catalog: [] })],
    ['excluded ledger', (capture) => ({ ...capture, excludedLedger: [] })],
  ])('rejects a malformed materialized GitHub %s before binding can accept its manifest', async (_label, malformed) => {
    const validCapture = githubCapture()
    const input = fixture({ materializedCapture: malformed(validCapture) })

    await expect(runFrozenFixtureAcceptance({
      featureId: input.featureId, runDir: input.runDir, manifestPath: input.manifestPath,
      asOf: input.manifest.as_of,
      jiraInventory: { rows: [
        { key: 'FEAT-1', type: 'Feature', excluded: false },
        { key: 'STORY-2', type: 'Story', excluded: false },
        { key: 'DEF-3', type: 'Defect', excluded: false },
      ] },
    })).rejects.toThrow('FROZEN_GITHUB_CAPTURE_INVALID')
  })
})
