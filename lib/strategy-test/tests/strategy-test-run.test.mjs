// lib/strategy-test/tests/strategy-test-run.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient } from '../../../test-support/spawnResilient.mjs'
import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

// Measured, not guessed: these children were timed across a full idle run and
// three concurrent full-suite runs. The slowest sample in the repo was 13.6s and
// none of 417 exceeded 15s, so 30000 leaves >2x headroom over the measured tail —
// only a genuinely wedged child trips it. Bounding is the point: an unbounded slow
// child surfaces as a vitest testTimeout naming the TEST, while a bound surfaces as
// ETIMEDOUT naming the SPAWN, and spawnResilient then gives the transient one a retry.
//
const SPAWN_TIMEOUT_MS = 30000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + SETUP_HEADROOM_MS
const ONE_SPAWN_BUDGET_MS = 65000
// 2 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + SETUP_HEADROOM_MS
const TWO_SPAWN_BUDGET_MS = 125000
// 3 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + SETUP_HEADROOM_MS
const THREE_SPAWN_BUDGET_MS = 185000

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO = join(__dirname, '..', '..', '..')
const CLI = join(REPO, 'bin', 'strategy-test-run')
const execFileP = promisify(execFile)
// MEASURED, not guessed. An instrumented probe timed every `git` child reached
// through execFileP here: 901ms max IDLE and 1494ms max under SIX concurrent
// full-suite runs across 382 samples (p99 1266ms) — ~2x amplification, against
// 13.4x for a node startup in the same run. 4000 is 2.7x that worst case, so it
// catches a WEDGED git and never a merely slow one.
//
// The bound is declared per file rather than imported because the gate resolves
// constants only within the file it is reading — an imported bound would read as
// unresolvable and the whole file would go unchecked.
// Derivation: docs/handoffs/2026-07-30-unbounded-exec-bounds.md.
const GIT_TIMEOUT_MS = 4000


async function initRepoFixture(repoRoot) {
  await execFileP('git', ['init', '-q'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['config', 'user.email', 'test@example.com'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['config', 'user.name', 'Test'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
  await writeFile(join(repoRoot, 'skills/strategy-test/SKILL.md'),
    `# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n### Benchmarks\n`, 'utf8')
  await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'),
    'Purpose: BI Web\nRelated:\n\n', 'utf8')
  await execFileP('git', ['add', '.'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['commit', '-q', '-m', 'init'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
}

describe('bin/strategy-test-run', () => {
  let repoRoot, runsRoot
  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-cli-repo-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-cli-runs-'))
    await initRepoFixture(repoRoot)
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('begin --json creates the run dir and emits usage_instruction_path', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const result = spawnResilient(process.execPath, [CLI, 'begin', 'cli-1', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json'], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(result.status).toBe(0)
    const parsed = JSON.parse(result.stdout)
    expect(parsed.ok).toBe(true)
    expect(parsed.run_id).toBe('cli-1')
    expect(parsed.run_dir).toBe(join(runsRoot, 'cli-1'))
    expect(parsed.usage_instruction).toContain('<usage>')
    expect(parsed.usage_instruction_path).toBe(join(runsRoot, 'cli-1', 'usage_instruction.txt'))
  })

  it('capture-finding --from-file with missing file exits 1 / INPUT_FILE_UNREADABLE', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const r = spawnResilient(process.execPath, [
      CLI, 'begin', 'cli-2', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    const beginPayload = JSON.parse(r.stdout)
    const cf = spawnResilient(process.execPath, [
      CLI, 'capture-finding', beginPayload.run_dir,
      '--from-file', join(runsRoot, 'missing.json'), '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(cf.status).toBe(1)
    expect(JSON.parse(cf.stdout).error_code).toBe('INPUT_FILE_UNREADABLE')
  })

  it('capture-finding rejects malformed JSON with parser location and a schema-valid example', { timeout: ONE_SPAWN_BUDGET_MS }, async () => {
    const { validateFindingPayload } = await import('../findingSchema.mjs')
    const findingFile = join(runsRoot, 'malformed-finding.json')
    await writeFile(findingFile, '{"snippet":"Open the "More" menu"}', 'utf8')

    const cf = spawnResilient(process.execPath, [
      CLI, 'capture-finding', join(runsRoot, 'unused-run'),
      '--from-file', findingFile, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })

    expect(cf.status).toBe(1)
    const failure = JSON.parse(cf.stdout)
    expect(failure.error_code).toBe('MALFORMED_JSON')
    expect(failure.message).toMatch(/position 22/)
    expect(failure.message).toMatch(/line 1/)
    expect(failure.message).toMatch(/column 23/)
    for (const field of [
      'captured_at', 'type', 'surface', 'proposed_destination',
      'evidence', 'finding', 'snippet',
    ]) expect(failure.message).toContain(field)
    const exampleJson = failure.message.slice(failure.message.indexOf('Example:') + 'Example:'.length).trim()
    const example = JSON.parse(exampleJson)
    expect(example.captured_at).toBeTruthy()
    expect(() => validateFindingPayload(example)).not.toThrow()
  })

  it('full cycle: begin -> capture-finding -> finalize', { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
    const begin = JSON.parse(spawnResilient(process.execPath, [
      CLI, 'begin', 'cli-3', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' }).stdout)

    const findingFile = join(runsRoot, 'finding.json')
    await writeFile(findingFile, JSON.stringify({
      captured_at: '2026-04-23T10:00:00Z', type: 'workflow', surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
      evidence: 'e', finding: 'Prompt editor note', snippet: 'click', why: 'w',
    }), 'utf8')

    const cf = spawnResilient(process.execPath, [
      CLI, 'capture-finding', begin.run_dir, '--from-file', findingFile, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(cf.status).toBe(0)

    const fin = spawnResilient(process.execPath, [
      CLI, 'finalize', begin.run_dir, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(fin.status).toBe(0)
    const parsed = JSON.parse(fin.stdout)
    expect(parsed.ok).toBe(true)
    expect(parsed.promoted_findings).toBeGreaterThanOrEqual(1)
    expect(parsed.cost_report_json).toBe(join(begin.run_dir, 'cost_report.json'))
  })

  it('unknown subcommand exits 1', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const r = spawnResilient(process.execPath, [CLI, 'oops'], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(r.status).toBe(1)
  })

  it('sync-findings exits 0 with synced: 0 when there are no findings', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const begin = JSON.parse(spawnResilient(process.execPath, [
      CLI, 'begin', 'cli-sf-1', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' }).stdout)

    const r = spawnResilient(process.execPath, [
      CLI, 'sync-findings', begin.run_dir, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })

    expect(r.status).toBe(0)
    const parsed = JSON.parse(r.stdout)
    expect(parsed.ok).toBe(true)
    expect(parsed.synced).toBe(0)
    expect(parsed.promoted).toHaveLength(0)
  })

  it('sync-findings promotes captured findings and marks them synced', { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
    const begin = JSON.parse(spawnResilient(process.execPath, [
      CLI, 'begin', 'cli-sf-2', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' }).stdout)

    const findingFile = join(runsRoot, 'sf-finding.json')
    await writeFile(findingFile, JSON.stringify({
      captured_at: '2026-05-03T08:00:00Z',
      type: 'quirk',
      surface: 'library',
      proposed_destination: 'domain-skills/bi-web/search-box.md',
      evidence: 'test run 2026-05-03',
      finding: 'The Allow instant search checkbox is absent in some builds.',
      snippet: '# No checkbox — skip\ntime.sleep(0.3)',
      why: 'Build ships with OK/Cancel as default.',
    }), 'utf8')

    spawnResilient(process.execPath, [
      CLI, 'capture-finding', begin.run_dir, '--from-file', findingFile, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })

    const r = spawnResilient(process.execPath, [
      CLI, 'sync-findings', begin.run_dir, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })

    expect(r.status).toBe(0)
    const parsed = JSON.parse(r.stdout)
    expect(parsed.ok).toBe(true)
    expect(parsed.synced).toBe(1)
    expect(parsed.promoted.length).toBeGreaterThanOrEqual(1)
  })

  it('sync-findings exits 1 with RUN_ALREADY_FINALIZED when run is finalized', { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
    const begin = JSON.parse(spawnResilient(process.execPath, [
      CLI, 'begin', 'cli-sf-3', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' }).stdout)

    spawnResilient(process.execPath, [
      CLI, 'finalize', begin.run_dir, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })

    const r = spawnResilient(process.execPath, [
      CLI, 'sync-findings', begin.run_dir, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })

    expect(r.status).not.toBe(0)
    expect(JSON.parse(r.stdout).error_code).toBe('RUN_ALREADY_FINALIZED')
  })

  it('sync-findings exits 1 when run-dir argument is missing', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const r = spawnResilient(process.execPath, [CLI, 'sync-findings', '--json'], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(r.status).toBe(1)
  })

  it('sync-findings --json includes counts, skip reasons, and force-promoted findings', { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
    const begin = JSON.parse(spawnResilient(process.execPath, [
      CLI, 'begin', 'cli-sf-counts', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' }).stdout)

    const findingFile = join(runsRoot, 'sf-counts-finding.json')
    await writeFile(findingFile, JSON.stringify({
      captured_at: '2026-05-03T08:00:00Z',
      type: 'quirk', surface: 'library',
      proposed_destination: 'domain-skills/bi-web/counts-test.md',
      evidence: 'test run', finding: 'Count test finding', snippet: 'click()', why: 'why',
    }), 'utf8')

    spawnResilient(process.execPath, [
      CLI, 'capture-finding', begin.run_dir, '--from-file', findingFile, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })

    const r = spawnResilient(process.execPath, [
      CLI, 'sync-findings', begin.run_dir, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })

    expect(r.status).toBe(0)
    const parsed = JSON.parse(r.stdout)
    expect(typeof parsed.promoted_count).toBe('number')
    expect(typeof parsed.candidate_count).toBe('number')
    expect(typeof parsed.skipped_count).toBe('number')
    expect(parsed.skipped_by_reason).toEqual(expect.any(Object))
    expect(parsed.force_promoted).toEqual(expect.any(Array))
  })

  it('sync-findings non-json mode emits promoted X / candidate Y / skipped Z summary', { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
    const begin = JSON.parse(spawnResilient(process.execPath, [
      CLI, 'begin', 'cli-sf-txt', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' }).stdout)

    const findingFile = join(runsRoot, 'sf-txt-finding.json')
    await writeFile(findingFile, JSON.stringify({
      captured_at: '2026-05-03T08:00:00Z',
      type: 'quirk', surface: 'library',
      proposed_destination: 'domain-skills/bi-web/txt-test.md',
      evidence: 'test run', finding: 'Text mode test finding', snippet: 'click()', why: 'why',
    }), 'utf8')

    spawnResilient(process.execPath, [
      CLI, 'capture-finding', begin.run_dir, '--from-file', findingFile, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })

    const r = spawnResilient(process.execPath, [
      CLI, 'sync-findings', begin.run_dir, '--repo-root', repoRoot,
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })

    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/promoted \d+ \/ candidate \d+ \/ skipped \d+/)
  })
})
