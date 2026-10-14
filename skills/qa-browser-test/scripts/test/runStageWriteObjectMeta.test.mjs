import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { installObjectsManifest, readObjectsManifest as repoReadObjectsManifest } from '../lib/object-provisioning/objectsRepository.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

function makeFakeSyncFindings(dir, payload = { ok: true, applied_files: [], already_promoted: [] }) {
  const p = join(dir, 'bin', 'strategy-test-run')
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, `#!/bin/sh\necho '${JSON.stringify(payload)}'\nexit 0\n`)
  chmodSync(p, 0o755)
  return p
}

function run(args, env = {}) {
  return spawnResilient(process.execPath, [RUNSTAGE, 'write-object-meta', ...args], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, RUN_ID: 'R', ...env },
  })
}

// Task 8b: seed through the canonical objects_to_create/ directory store
// (Task 8 activated it for all new runs) rather than the legacy monolith.
async function seed(runDir) {
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    run_id: 'R', status: 'in_progress',
    stages: { object_creation: { status: 'in_progress', items_total: 1, items_completed: 0, items_pending: ['QA-Foo'] } },
    scenarios: [],
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'R', strategy_test_run_dir: join(runDir, 'st'), started_at: '2026-05-04T00:00:00Z',
  }))
  mkdirSync(join(runDir, 'st'), { recursive: true })
  await installObjectsManifest(runDir, {
    strategy_objects: [{ name: 'QA-Foo', status: 'in_progress' }],
    standalone_files: [],
  }, { expectedFormat: 'missing' })
  mkdirSync(join(runDir, 'objects/QA-Foo'), { recursive: true })
  writeFileSync(join(runDir, 'objects/QA-Foo/result.json'),
    JSON.stringify({ object_name: 'QA-Foo', status: 'created', started_at: '2026-05-04T00:00:00Z', completed_at: '2026-05-04T00:01:00Z' }))
  writeFileSync(join(runDir, 'spawn_manifest_objects.json'), JSON.stringify({
    requests: [{
      openclaw: {
        agentName: 'qa-object-creator',
        args: { label: 'create-object-1-QA-Foo', task: 'x'.repeat(40), output_file: join(runDir, 'objects/QA-Foo/result.json') },
        env: { QA_BROWSER_UNIT_ID: 'QA-Foo' },
      },
    }],
  }))
}

describe('runStage write-object-meta (atomic commit)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'wom-ac-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes meta.json into the unit container, not at run-dir root', { timeout: 45000 }, async () => {
    await seed(runDir)
    const cli = makeFakeSyncFindings(runDir)
    const r = run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator', '--agent-runtime', 'claude', '--fallback-used', 'false'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'objects/QA-Foo/meta.json'))).toBe(true)
    expect(existsSync(join(runDir, 'object_meta_QA-Foo.json'))).toBe(false)
  })

  it('forwards --session-owner-dir and rejects a conflict with the object dispatch ledger', { timeout: 45000 }, async () => {
    await seed(runDir)
    const pinnedOwner = join(runDir, 'pinned-owner')
    const conflictingOwner = join(runDir, 'other-owner')
    mkdirSync(join(runDir, 'dispatch'), { recursive: true })
    writeFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), JSON.stringify([{
      stage: 'object_creation', unit_kind: 'object', unit_id: 'QA-Foo', generation: 1,
      output_path: join(runDir, 'objects/QA-Foo/result.json'), session: 'qa-R-o1',
      parallel: false, session_owner_dir: pinnedOwner,
    }]))
    const cli = makeFakeSyncFindings(runDir)

    const result = run([
      runDir, 'QA-Foo', '--agent-name', 'qa-object-creator', '--attempt', '1',
      '--session-owner-dir', conflictingOwner,
    ], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })

    expect(result.status).not.toBe(0)
    expect(result.stderr).toMatch(/SESSION_OWNER_CONFLICT/)
    expect(existsSync(join(runDir, 'objects/QA-Foo/meta.json'))).toBe(false)
  })

  it('mirrors errors[] from result.json into objects_to_create.json[]', { timeout: 45000 }, async () => {
    await seed(runDir)
    writeFileSync(join(runDir, 'objects/QA-Foo/result.json'), JSON.stringify({
      object_name: 'QA-Foo', status: 'partial',
      errors: [{ component: 'cg_filter', code: '-2147217147', message: 'fail', screenshot: 'objects/QA-Foo/screenshots/047.png', captured_at: '2026-05-04T00:00:30Z' }],
    }))
    const cli = makeFakeSyncFindings(runDir)
    const r = run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator', '--agent-runtime', 'claude', '--fallback-used', 'false'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    expect(r.status).toBe(0)
    const manifest = await repoReadObjectsManifest(runDir)
    const foo = manifest.strategy_objects[0]
    expect(foo.status).toBe('partial')
    expect(foo.errors).toHaveLength(1)
    expect(foo.errors[0].screenshot).toBe('objects/QA-Foo/screenshots/047.png')
  })

  it('appends object_end event with status from result.json', { timeout: 45000 }, async () => {
    await seed(runDir)
    const cli = makeFakeSyncFindings(runDir)
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator', '--agent-runtime', 'claude'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'object_end' && e.id === 'QA-Foo')?.status).toBe('created')
  })

  it('updates run_usage.json totals from the unit usage.json', { timeout: 45000 }, async () => {
    await seed(runDir)
    const cli = makeFakeSyncFindings(runDir)
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    const usage = JSON.parse(readFileSync(join(runDir, 'run_usage.json'), 'utf8'))
    expect(usage.totals.total_tokens).toBeGreaterThan(0)
    expect(usage.canonical).toBeUndefined()
  })

  it('reconciles task.json items_completed from disk after commit', { timeout: 45000 }, async () => {
    await seed(runDir)
    const cli = makeFakeSyncFindings(runDir)
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.stages.object_creation.items_completed).toBe(1)
    expect(task.stages.object_creation.items_pending).toEqual([])
  })

  it('defers manifest findings_synced_files until the queued sync completes', { timeout: 45000 }, async () => {
    await seed(runDir)
    const cli = makeFakeSyncFindings(runDir, { ok: true, applied_files: ['skills/strategy-test/domain-skills/library/bar.md'], already_promoted: [] })
    writeFileSync(join(runDir, 'objects/QA-Foo/.findings_before'), '0')
    writeFileSync(join(runDir, 'st/findings.jsonl'), JSON.stringify({ captured_at: '1' }) + '\n')
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    const manifest = await repoReadObjectsManifest(runDir)
    const foo = manifest.strategy_objects[0]
    expect(foo.findings_synced_files).toBeUndefined()
    const queue = JSON.parse(readFileSync(join(runDir, 'control/findings_sync_queue.json'), 'utf8'))
    expect(queue.intents[0].status).toBe('pending')
  })

  it('records no synced files in meta before the queued sync completes', { timeout: 45000 }, async () => {
    await seed(runDir)
    const cli = makeFakeSyncFindings(runDir, { ok: true, applied_files: ['skills/strategy-test/domain-skills/library/foo.md'], already_promoted: [] })
    writeFileSync(join(runDir, 'objects/QA-Foo/.findings_before'), '0')
    writeFileSync(join(runDir, 'st/findings.jsonl'), JSON.stringify({ captured_at: '1' }) + '\n')
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    const meta = JSON.parse(readFileSync(join(runDir, 'objects/QA-Foo/meta.json'), 'utf8'))
    expect(meta.findings_synced_files).toEqual([])
    const queue = JSON.parse(readFileSync(join(runDir, 'control/findings_sync_queue.json'), 'utf8'))
    expect(queue.intents[0].status).toBe('pending')
  })

  it('audits stray screenshots into objects/<name>/screenshots/', { timeout: 45000 }, async () => {
    await seed(runDir)
    writeFileSync(join(runDir, 'screenshot-stray.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    const cli = makeFakeSyncFindings(runDir)
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    expect(existsSync(join(runDir, 'screenshot-stray.png'))).toBe(false)
    const moved = readdirSync(join(runDir, 'objects/QA-Foo/screenshots'))
    expect(moved.length).toBe(1)
  })

  it('is idempotent: a second invocation leaves disk unchanged', { timeout: 85000 }, async () => {
    await seed(runDir)
    const cli = makeFakeSyncFindings(runDir)
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    const events1 = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    const meta1 = JSON.parse(readFileSync(join(runDir, 'objects/QA-Foo/meta.json'), 'utf8'))
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    expect(readFileSync(join(runDir, 'events.jsonl'), 'utf8')).toBe(events1)
    const meta2 = JSON.parse(readFileSync(join(runDir, 'objects/QA-Foo/meta.json'), 'utf8'))
    // written_at is timestamp-based and may differ; all other fields must match
    const { written_at: _w1, ...rest1 } = meta1
    const { written_at: _w2, ...rest2 } = meta2
    expect(rest2).toEqual(rest1)
  })

  it('returns RESULT_INVALID exit code when result.json is missing required fields', { timeout: 45000 }, async () => {
    await seed(runDir)
    writeFileSync(join(runDir, 'objects/QA-Foo/result.json'), JSON.stringify({ object_name: 'QA-Foo' }))
    const cli = makeFakeSyncFindings(runDir)
    const r = run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    expect(r.status).toBe(3)
    expect(r.stderr).toMatch(/RESULT_INVALID/)
  })

  // Review follow-up (fix A4 review): handleCommitUnit's exit-code mapping only checked
  // RESULT_INVALID — the four component-aware rejection codes from checkComponentAwareResult
  // (atomicUnitCommit.mjs) fell through to the generic `throw err` and crashed the CLI with
  // exit 1 (an uncaught-exception exit), not the actionable exit 3 every other commit-time
  // validation failure gets. Proven here via the same subprocess-probe pattern as the
  // RESULT_INVALID case above, for the evidence-invalid code specifically.
  it('returns exit 3 (not 1) with OBJECT_COMPONENT_EVIDENCE_INVALID on stderr for bad component evidence', { timeout: 45000 }, async () => {
    await seed(runDir)
    writeFileSync(join(runDir, 'objects/QA-Foo/result.json'), JSON.stringify({
      object_name: 'QA-Foo',
      components: [{
        component_id: 'panel',
        status: 'ready',
        verification: {
          component_id: 'panel',
          verified_field: 'title',
          observed_value: 'Foo',
          verified_at: 'not-a-timestamp',
          status: 'ready',
          evidence_ref: 'objects/QA-Foo/screenshots/001-panel.png',
        },
      }],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))
    const cli = makeFakeSyncFindings(runDir)
    const r = run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    expect(r.status).toBe(3)
    expect(r.stderr).toMatch(/OBJECT_COMPONENT_EVIDENCE_INVALID/)
  })

  it('exits 2 with deprecation message when --findings-count is passed', { timeout: 45000 }, async () => {
    await seed(runDir)
    const r = run([runDir, 'QA-Foo', '--findings-count', '5'])
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/--findings-count/)
  })

  it('exits 2 with deprecation message when --object-result-path is passed', { timeout: 45000 }, async () => {
    await seed(runDir)
    const r = run([runDir, 'QA-Foo', '--object-result-path', '/p.json'])
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/--object-result-path/)
    expect(r.stderr).toMatch(/removed/)
  })

  it('uses the object booking when a scenario with the same id has another output path', { timeout: 45000 }, async () => {
    await seed(runDir)
    const bookedObjectPath = join(runDir, 'objects/QA-Foo/attempts/1/result.json')
    writeFileSync(join(runDir, 'events.jsonl'), [
      {
        kind: 'scenario_start', stage: 'execution', id: 'QA-Foo', scenario_id: 'QA-Foo',
        attempt: 1, output_path: join(runDir, 'scenarios/QA-Foo/result.json'), timestamp: '2026-05-04T00:00:00Z',
      },
      {
        kind: 'object_start', stage: 'object_creation', id: 'QA-Foo', object_name: 'QA-Foo',
        attempt: 1, output_path: bookedObjectPath, timestamp: '2026-05-04T00:00:01Z',
      },
    ].map(JSON.stringify).join('\n') + '\n')
    const cli = makeFakeSyncFindings(runDir)

    const result = run([
      runDir, 'QA-Foo', '--agent-name', 'qa-object-creator', '--attempt', '1', '--generation', '1',
    ], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })

    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('BOOKED_OUTPUT_MISSING')
    expect(existsSync(join(runDir, 'objects/QA-Foo/meta.json'))).toBe(false)
  })

  it('uses Stage 5 --attempt as the retry for source lookup, promotion, and lifecycle', { timeout: 45000 }, async () => {
    await seed(runDir)
    const canonicalPath = join(runDir, 'objects/QA-Foo/result.json')
    const attemptPath = join(runDir, 'objects/QA-Foo/attempts/2/result.json')
    mkdirSync(dirname(attemptPath), { recursive: true })
    writeFileSync(attemptPath, JSON.stringify({
      object_name: 'QA-Foo', status: 'failed', completed_at: '2026-05-04T00:02:00Z',
    }))
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({
      kind: 'object_start', stage: 'object_creation', id: 'QA-Foo', object_name: 'QA-Foo',
      attempt: 2, output_path: attemptPath, timestamp: '2026-05-04T00:01:00Z',
    }) + '\n')
    const cli = makeFakeSyncFindings(runDir)

    const result = run([
      runDir, 'QA-Foo', '--agent-name', 'qa-object-creator', '--attempt', '2',
    ], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })

    expect(result.status).toBe(0)
    expect(JSON.parse(readFileSync(canonicalPath, 'utf8')).status).toBe('failed')
    expect(JSON.parse(readFileSync(join(runDir, 'objects/QA-Foo/meta.json'), 'utf8')).attempt).toBe(2)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'object_end' && e.id === 'QA-Foo')?.attempt).toBe(2)
  })
})
