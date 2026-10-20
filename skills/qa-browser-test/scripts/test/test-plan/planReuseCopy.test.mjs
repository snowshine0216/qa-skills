import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { hashPlanBytes } from '../../lib/test-plan/planReuseFingerprint.mjs'
import { applyPlanReuseCopy, runPlanReuseAttempt } from '../../lib/test-plan/planReuseCopy.mjs'

const PLAN = `Metric Data Type QA Plan
- Formatting
    - Metric formatting
        - <P1> Metric data type renders correctly
            - Applies to: Library-Report/authoring
            - Iterates: metric-data-type = Date
                - Given a report
                    - Then it renders
`
const ENV = { project: 'ORD', envs: {} }
const SEED = { strategy_objects: [{ name: 'QA-MetricType-Report' }] }
const SCOPE = { selected_ids: ['scenario-01--Library-Report--authoring'] }
const MANIFEST = {
  coverage_contract_version: 2,
  manifest_schema_version: 2,
  plan_sha256: null,
  env_build_identity: ENV,
  content_hash: 'frozen-hash-aaa',
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

function recordS4Refusal(part, body) {
  const dest = process.env.QBT_S4_EVIDENCE_DIR
  if (!dest) return
  mkdirSync(dest, { recursive: true })
  const text = String(body).endsWith('\n') ? String(body) : `${body}\n`
  writeFileSync(join(dest, `refusals-${part}.txt`), text)
  const chunks = ['runstage', 'check', 'continue', 'plan-reuse'].map((name) => {
    const path = join(dest, `refusals-${name}.txt`)
    return existsSync(path) ? readFileSync(path, 'utf8') : null
  })
  if (chunks.every(Boolean)) writeFileSync(join(dest, 'refusals.txt'), chunks.join(''))
}

function seedRun(dir, { plan = PLAN, invalidated = false, marker = false, destEvents = null } = {}) {
  mkdirSync(join(dir, 'context'), { recursive: true })
  writeFileSync(join(dir, 'context', 'qa_plan_input.md'), plan)
  writeJson(join(dir, 'context', 'environment.json'), ENV)
  writeJson(join(dir, 'objects_to_create.seed.json'), SEED)
  writeJson(join(dir, 'execution_scope.json'), SCOPE)
  writeJson(join(dir, 'run.json'), invalidated
    ? { invalidated: true, invalidated_reason: 'invalid / no value' }
    : { invalidated: false })
  writeJson(join(dir, 'task.json'), invalidated
    ? { invalidated: true, status_note: 'invalid / no value', flags: {} }
    : { flags: {} })
  if (marker) writeFileSync(join(dir, 'invalidated-review-20260910T004319Z-395414fb'), '')
  if (destEvents != null) writeFileSync(join(dir, 'events.jsonl'), destEvents)
}

function seedSourceArtifacts(dir) {
  const manifest = { ...MANIFEST, plan_sha256: hashPlanBytes(PLAN) }
  writeJson(join(dir, 'coverage_execution_manifest.json'), manifest)
  mkdirSync(join(dir, 'test_progress', 'shards'), { recursive: true })
  writeFileSync(join(dir, 'test_progress', 'header.md'), '# Header\n')
  writeFileSync(join(dir, 'test_progress', 'shards', 'library-01.md'), '<!-- unit: scenario-01 -->\n')
  mkdirSync(join(dir, 'reviews', 'test-plan'), { recursive: true })
  writeJson(join(dir, 'reviews', 'test-plan', 'library-01.json'), {
    target: { kind: 'shard', shard_id: 'library-01' },
    verdict: 'PASS',
    input_hashes: { target_sha256: hashPlanBytes('<!-- unit: scenario-01 -->\n') },
  })
  mkdirSync(join(dir, 'scenarios', 'foo'), { recursive: true })
  writeJson(join(dir, 'scenarios', 'foo', 'result.json'), { status: 'pass' })
  writeFileSync(join(dir, 'events.jsonl'), `${JSON.stringify({
    kind: 'scenario_start', id: 'scenario-01--Library-Report--authoring', timestamp: '2026-09-10T12:00:00Z',
  })}\n`)
}

describe('plan reuse copy', () => {
  let sourceDir
  let destDir

  beforeEach(() => {
    sourceDir = mkdtempSync(join(tmpdir(), 'plan-reuse-src-'))
    destDir = mkdtempSync(join(tmpdir(), 'plan-reuse-dst-'))
    seedRun(sourceDir)
    seedSourceArtifacts(sourceDir)
    seedRun(destDir)
  })

  afterEach(() => {
    rmSync(sourceDir, { recursive: true, force: true })
    rmSync(destDir, { recursive: true, force: true })
  })

  it('A1: matching fingerprints copy the three frozen artifacts and skip results', async () => {
    const result = await runPlanReuseAttempt({ destRunDir: destDir, sourceRunDir: sourceDir, flagPresent: true })
    expect(result.decision).toEqual({ reuse: true })
    expect(result.copied).toEqual([
      'coverage_execution_manifest.json',
      'test_progress/',
      'reviews/test-plan/',
    ])
    const sidecar = JSON.parse(readFileSync(join(destDir, 'context', 'plan_reuse.json'), 'utf8'))
    expect(sidecar).toMatchObject({
      source_run_dir: sourceDir,
      fingerprint: result.fingerprint,
      copied: result.copied,
      skipped_reason: null,
    })
    expect(existsSync(join(destDir, 'coverage_execution_manifest.json'))).toBe(true)
    expect(existsSync(join(destDir, 'test_progress', 'header.md'))).toBe(true)
    expect(existsSync(join(destDir, 'reviews', 'test-plan', 'library-01.json'))).toBe(true)
    expect(existsSync(join(destDir, 'scenarios'))).toBe(false)
    expect(existsSync(join(destDir, 'events.jsonl'))).toBe(false)
  })

  it('A5: source scenarios/ and scenario_start events are not imported', async () => {
    writeFileSync(join(destDir, 'events.jsonl'), `${JSON.stringify({ kind: 'start', stage: 'test_plan' })}\n`)
    await runPlanReuseAttempt({ destRunDir: destDir, sourceRunDir: sourceDir, flagPresent: true })
    expect(existsSync(join(destDir, 'scenarios', 'foo', 'result.json'))).toBe(false)
    const destEvents = readFileSync(join(destDir, 'events.jsonl'), 'utf8')
    expect(destEvents).toContain('"kind":"start"')
    expect(destEvents).not.toContain('scenario_start')
  })

  it('A3: an invalidated 9446-shaped predecessor refuses and copies nothing', async () => {
    seedRun(sourceDir, { invalidated: true, marker: true })
    seedSourceArtifacts(sourceDir)
    const result = await runPlanReuseAttempt({ destRunDir: destDir, sourceRunDir: sourceDir, flagPresent: true })
    expect(result.decision).toEqual({ reuse: false, skipped_reason: 'source_invalidated' })
    expect(result.copied).toEqual([])
    expect(existsSync(join(destDir, 'coverage_execution_manifest.json'))).toBe(false)
    expect(existsSync(join(destDir, 'test_progress'))).toBe(false)
    expect(JSON.parse(readFileSync(join(destDir, 'context', 'plan_reuse.json'), 'utf8'))).toMatchObject({
      skipped_reason: 'source_invalidated',
      copied: [],
    })
  })

  it('A3b: a predecessor invalidated by the Stage 4 verb refuses with source_invalidated and copies nothing', async () => {
    writeJson(join(sourceDir, 'run.json'), {
      invalidated: {
        at: '2026-09-16T10:00:00.000Z',
        reason: 'fixture revised',
        sha256: 'ab'.repeat(32),
        reason_file: 'reason.md',
      },
    })
    writeJson(join(sourceDir, 'task.json'), { status: 'invalidated', flags: {} })
    const result = await runPlanReuseAttempt({ destRunDir: destDir, sourceRunDir: sourceDir, flagPresent: true })
    expect(result.decision).toEqual({ reuse: false, skipped_reason: 'source_invalidated' })
    expect(result.copied).toEqual([])
    expect(existsSync(join(destDir, 'coverage_execution_manifest.json'))).toBe(false)
    recordS4Refusal('plan-reuse', readFileSync(join(destDir, 'context', 'plan_reuse.json'), 'utf8'))
  })

  it('A2: a plan-byte mismatch refuses and copies nothing', async () => {
    seedRun(destDir, { plan: `${PLAN}\nchanged\n` })
    const result = await runPlanReuseAttempt({ destRunDir: destDir, sourceRunDir: sourceDir, flagPresent: true })
    expect(result.decision).toEqual({ reuse: false, skipped_reason: 'fingerprint_mismatch' })
    expect(result.copied).toEqual([])
    expect(existsSync(join(destDir, 'coverage_execution_manifest.json'))).toBe(false)
  })

  it('A4: scope_expression mismatch refuses even when plan bytes match', async () => {
    writeJson(join(destDir, 'execution_scope.json'), { expression: 'priority:P0' })
    const result = await runPlanReuseAttempt({ destRunDir: destDir, sourceRunDir: sourceDir, flagPresent: true })
    expect(result.decision).toEqual({ reuse: false, skipped_reason: 'fingerprint_mismatch' })
    expect(result.copied).toEqual([])
  })

  it('does not overwrite a dest frozen manifest with a different content_hash', async () => {
    writeJson(join(destDir, 'coverage_execution_manifest.json'), {
      ...MANIFEST, content_hash: 'other-hash', plan_sha256: hashPlanBytes(PLAN),
    })
    const result = await runPlanReuseAttempt({ destRunDir: destDir, sourceRunDir: sourceDir, flagPresent: true })
    expect(result.decision).toEqual({ reuse: false, skipped_reason: 'fingerprint_mismatch' })
    expect(JSON.parse(readFileSync(join(destDir, 'coverage_execution_manifest.json'), 'utf8')).content_hash)
      .toBe('other-hash')
  })

  it('a Stage-3 dest without execution_scope.json matches a source that also has no selector (all)', async () => {
    rmSync(join(destDir, 'execution_scope.json'), { force: true })
    rmSync(join(sourceDir, 'execution_scope.json'), { force: true })
    const result = await runPlanReuseAttempt({ destRunDir: destDir, sourceRunDir: sourceDir, flagPresent: true })
    expect(result.decision).toEqual({ reuse: true })
    expect(result.copied).toContain('coverage_execution_manifest.json')
  })

  it('still writes the sidecar with copied: [] when reuse is false', async () => {
    await applyPlanReuseCopy({
      destRunDir: destDir,
      sourceRunDir: sourceDir,
      decision: { reuse: false, skipped_reason: 'flag_absent' },
      fingerprint: 'abc',
    })
    expect(JSON.parse(readFileSync(join(destDir, 'context', 'plan_reuse.json'), 'utf8'))).toEqual({
      source_run_dir: sourceDir,
      fingerprint: 'abc',
      copied: [],
      skipped_reason: 'flag_absent',
    })
    expect(existsSync(join(destDir, 'coverage_execution_manifest.json'))).toBe(false)
  })
})

it('resets reused prose runtime glyphs and never copies source attempt or journal history', async () => {
  const { proseFixture } = await import('../progress-tracking/proseLifecycle.fixtures.mjs')
  const { initializeProgressStore, mutateProgressUnit } = await import('../../lib/progress-tracking/progressStore.mjs')
  const { updateCheckBoxById } = await import('../../lib/progress-tracking/progressMdWriter.mjs')
  const { readProgress } = await import('../../lib/progress-tracking/progressRepository.mjs')
  const source = mkdtempSync(join(tmpdir(), 'prose-reuse-source-')), dest = mkdtempSync(join(tmpdir(), 'prose-reuse-dest-'))
  try {
    const ctx = proseFixture(), c = ctx.coverageManifest.checks[0]
    for (const dir of [source, dest]) {
      mkdirSync(join(dir, 'context'), { recursive: true })
      writeFileSync(join(dir, 'context/qa_plan_input.md'), ctx.sourcePlanBytes)
      writeJson(join(dir, 'coverage_execution_manifest.json'), ctx.coverageManifest)
    }
    await initializeProgressStore(source, ctx)
    const { approveProseFixture } = await import('../progress-tracking/proseLifecycle.fixtures.mjs')
    await approveProseFixture(source, ctx)
    await mutateProgressUnit(source, c.unit_id, 'runtime', (block) => updateCheckBoxById(block, c.check_id, 'pass', { ...ctx, unitId: c.unit_id }), ctx)
    await applyPlanReuseCopy({ sourceRunDir: source, destRunDir: dest, decision: { reuse: true } })
    const copied = await readProgress(dest, ctx)
    expect(copied.parsed.scenarios[0].checks[0].status).toBe('pending')
    expect(copied.parsed.scenarios[0].credit_status).toBe('pending')
    expect(existsSync(join(dest, 'scenarios'))).toBe(false)
  } finally { rmSync(source, { recursive: true, force: true }); rmSync(dest, { recursive: true, force: true }) }
})
