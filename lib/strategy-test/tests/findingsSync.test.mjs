// lib/strategy-test/tests/findingsSync.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { spawnResilient } from '../../../test-support/spawnResilient.mjs'
import {
  listUnsyncedFindings,
  markSynced,
  markPromoted,
  syncFindings,
} from '../findingsSync.mjs'
import { planConsolidation } from '../consolidator.mjs'
import { readRunState } from '../runStateStore.mjs'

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
// 3 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
const THREE_SPAWN_BUDGET_MS = 180000
// 4 CLI spawns + the 6 bounded git children of initRepoFixture:
// 4 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + 6 x GIT_TIMEOUT_MS + SETUP_HEADROOM_MS.
// Renamed from FOUR_SPAWN_BUDGET_MS, which stopped being true the moment those git
// children carried a declared bound — the gate counts TEN children here now, and a
// const whose name undercounts by six is how the next reader gets misled.
const TEN_CHILD_BUDGET_MS = 269000
// A HOOK carries its own budget (vitest.config.js hookTimeout, 30000) and is
// checked against that, never against the tests it runs before. Each beforeEach
// below spawns the real CLI once AND runs initRepoFixture's 6 git children:
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + 6 x GIT_TIMEOUT_MS + SETUP_HEADROOM_MS.
// Was ONE_SPAWN_HOOK_BUDGET_MS at 65000, which counted the CLI spawn and none of
// the git children because none of them declared a bound to count.
const SEVEN_CHILD_HOOK_BUDGET_MS = 89000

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


// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function validFinding(overrides = {}) {
  return {
    captured_at: '2026-05-03T08:00:00Z',
    type: 'quirk',
    surface: 'library',
    proposed_destination: 'domain-skills/library/search-box-selector.md',
    evidence: 'BCDA-8653 object creation 2026-05-03',
    finding: 'The Allow instant search checkbox is absent in some builds.',
    snippet: '# No checkbox present — skip this step\ntime.sleep(0.3)',
    why: 'Build tec-l-1183620 ships with OK/Cancel as default.',
    recorded_at: '2026-05-03T08:01:00Z',
    ...overrides,
  }
}

async function initRepoFixture(repoRoot) {
  await execFileP('git', ['init', '-q'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['config', 'user.email', 'test@example.com'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['config', 'user.name', 'Test'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/library'), { recursive: true })
  await writeFile(
    join(repoRoot, 'skills/strategy-test/SKILL.md'),
    '# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n### Benchmarks\n',
    'utf8',
  )
  await execFileP('git', ['add', '.'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['commit', '-q', '-m', 'init'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
}

async function beginRun(runDir) {
  await mkdir(runDir, { recursive: true })
  const r = spawnResilient(process.execPath, [
    CLI, 'begin', 'test-run',
    '--runs-root', dirname(runDir),
    '--repo-root', REPO,
    '--json',
  ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`begin failed: ${r.stderr}`)
  return JSON.parse(r.stdout)
}

async function writeFindingsFile(runDir, findings) {
  const lines = findings.map((f) => JSON.stringify(f)).join('\n') + '\n'
  await writeFile(join(runDir, 'findings.jsonl'), lines, 'utf8')
}

async function readFindingsFile(runDir) {
  const raw = await readFile(join(runDir, 'findings.jsonl'), 'utf8')
  return raw.split('\n').filter(Boolean).map((l) => JSON.parse(l))
}

// ---------------------------------------------------------------------------
// listUnsyncedFindings
// ---------------------------------------------------------------------------

describe('listUnsyncedFindings', () => {
  let runDir

  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-sync-'))
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
  })

  it('returns all findings when none have synced_at', async () => {
    const f1 = validFinding({ captured_at: '2026-05-03T08:00:00Z' })
    const f2 = validFinding({ captured_at: '2026-05-03T08:01:00Z' })
    await writeFindingsFile(runDir, [f1, f2])

    const result = await listUnsyncedFindings(runDir)

    expect(result).toHaveLength(2)
    expect(result[0].captured_at).toBe('2026-05-03T08:00:00Z')
    expect(result[1].captured_at).toBe('2026-05-03T08:01:00Z')
  })

  it('returns only entries without synced_at', async () => {
    const synced = validFinding({ captured_at: '2026-05-03T07:00:00Z', synced_at: '2026-05-03T07:30:00Z' })
    const unsynced = validFinding({ captured_at: '2026-05-03T08:00:00Z' })
    await writeFindingsFile(runDir, [synced, unsynced])

    const result = await listUnsyncedFindings(runDir)

    expect(result).toHaveLength(1)
    expect(result[0].captured_at).toBe('2026-05-03T08:00:00Z')
  })

  it('returns empty array when all findings are synced', async () => {
    const f = validFinding({ synced_at: '2026-05-03T09:00:00Z' })
    await writeFindingsFile(runDir, [f])

    const result = await listUnsyncedFindings(runDir)

    expect(result).toHaveLength(0)
  })

  it('returns empty array when findings.jsonl does not exist', async () => {
    const result = await listUnsyncedFindings(runDir)
    expect(result).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// markSynced
// ---------------------------------------------------------------------------

describe('markSynced', () => {
  let runDir

  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-sync-'))
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
  })

  it('adds synced_at to matching entries by finding_id', async () => {
    const f1 = validFinding({ captured_at: '2026-05-03T08:00:00Z', finding_id: 'u:1:0' })
    const f2 = validFinding({ captured_at: '2026-05-03T08:01:00Z', finding_id: 'u:1:1' })
    await writeFindingsFile(runDir, [f1, f2])

    await markSynced(runDir, ['u:1:0'], () => '2026-05-03T09:00:00Z')

    const result = await readFindingsFile(runDir)
    expect(result.find(r => r.finding_id === 'u:1:0').synced_at).toBe('2026-05-03T09:00:00Z')
    expect(result.find(r => r.finding_id === 'u:1:1').synced_at).toBeUndefined()
  })

  it('preserves already-synced entries unchanged', async () => {
    const f = validFinding({ captured_at: '2026-05-03T07:00:00Z', finding_id: 'u:1:0', synced_at: 'original-ts' })
    await writeFindingsFile(runDir, [f])

    await markSynced(runDir, ['u:1:0'], () => 'new-ts')

    const result = await readFindingsFile(runDir)
    expect(result[0].synced_at).toBe('original-ts')
  })

  it('is a no-op when findingIds is empty', async () => {
    const f = validFinding({ captured_at: '2026-05-03T08:00:00Z', finding_id: 'u:1:0' })
    await writeFindingsFile(runDir, [f])

    await markSynced(runDir, [], () => '2026-05-03T09:00:00Z')

    const result = await readFindingsFile(runDir)
    expect(result[0].synced_at).toBeUndefined()
  })

  it('rewrites all lines preserving non-matched entries intact', async () => {
    const f1 = validFinding({ captured_at: '2026-05-03T08:00:00Z', finding_id: 'u:1:0' })
    const f2 = validFinding({ captured_at: '2026-05-03T08:02:00Z', finding_id: 'u:1:1' })
    await writeFindingsFile(runDir, [f1, f2])

    await markSynced(runDir, ['u:1:0'], () => 'ts-x')

    const result = await readFindingsFile(runDir)
    expect(result).toHaveLength(2)
    expect(result.find(r => r.finding_id === 'u:1:1').synced_at).toBeUndefined()
  })
})

// ---------------------------------------------------------------------------
// markPromoted
// ---------------------------------------------------------------------------

describe('markPromoted', () => {
  let runDir

  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-sync-mp-'))
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
  })

  it('stamps promoted_at on matching entries by finding_id', async () => {
    const f1 = validFinding({ captured_at: '2026-05-03T08:00:00Z', finding_id: 'u:1:0' })
    const f2 = validFinding({ captured_at: '2026-05-03T08:01:00Z', finding_id: 'u:1:1' })
    await writeFindingsFile(runDir, [f1, f2])

    await markPromoted(runDir, ['u:1:0'], () => '2026-05-03T09:00:00Z')

    const result = await readFindingsFile(runDir)
    expect(result.find(r => r.finding_id === 'u:1:0').promoted_at).toBe('2026-05-03T09:00:00Z')
    expect(result.find(r => r.finding_id === 'u:1:1').promoted_at).toBeUndefined()
  })

  it('is idempotent — does not overwrite an existing promoted_at', async () => {
    const f = validFinding({ captured_at: '2026-05-03T07:00:00Z', finding_id: 'u:1:0', promoted_at: 'original-ts' })
    await writeFindingsFile(runDir, [f])

    await markPromoted(runDir, ['u:1:0'], () => 'new-ts')

    const result = await readFindingsFile(runDir)
    expect(result[0].promoted_at).toBe('original-ts')
  })

  it('is a no-op when findingIds is empty', async () => {
    const f = validFinding({ captured_at: '2026-05-03T08:00:00Z', finding_id: 'u:1:0' })
    await writeFindingsFile(runDir, [f])

    await markPromoted(runDir, [], () => '2026-05-03T09:00:00Z')

    const result = await readFindingsFile(runDir)
    expect(result[0].promoted_at).toBeUndefined()
  })

  it('preserves all other fields unchanged', async () => {
    const f = validFinding({ captured_at: '2026-05-03T08:00:00Z', finding_id: 'u:1:0', synced_at: 'sync-ts' })
    await writeFindingsFile(runDir, [f])

    await markPromoted(runDir, ['u:1:0'], () => 'promo-ts')

    const result = await readFindingsFile(runDir)
    expect(result[0].synced_at).toBe('sync-ts')
    expect(result[0].promoted_at).toBe('promo-ts')
    expect(result[0].finding).toBe(f.finding)
  })

  it('undefined-id collapse guard: does NOT stamp promoted_at on a record whose finding_id is absent when a DIFFERENT (real) id is targeted', async () => {
    // Two findings with NO finding_id — simulates agent-written findings before backfill.
    // markPromoted is called with a real id that matches neither record.
    // Without the guard, Set{undefined}.has(undefined) === true stamps BOTH records.
    const f1 = validFinding({ captured_at: '2026-05-03T08:00:00Z' }) // no finding_id
    const f2 = validFinding({ captured_at: '2026-05-03T08:01:00Z' }) // no finding_id
    await writeFindingsFile(runDir, [f1, f2])

    await markPromoted(runDir, ['u:1:0'], () => '2026-05-03T09:00:00Z')

    const result = await readFindingsFile(runDir)
    expect(result[0].promoted_at).toBeUndefined()
    expect(result[1].promoted_at).toBeUndefined()
  })

  it('undefined-id collapse guard: does NOT stamp synced_at on a record whose finding_id is absent when a DIFFERENT (real) id is targeted', async () => {
    // Same collapse scenario for markSynced
    const f1 = validFinding({ captured_at: '2026-05-03T08:00:00Z' }) // no finding_id
    const f2 = validFinding({ captured_at: '2026-05-03T08:01:00Z' }) // no finding_id
    await writeFindingsFile(runDir, [f1, f2])

    await markSynced(runDir, ['u:1:0'], () => '2026-05-03T09:00:00Z')

    const result = await readFindingsFile(runDir)
    expect(result[0].synced_at).toBeUndefined()
    expect(result[1].synced_at).toBeUndefined()
  })
})

// ---------------------------------------------------------------------------
// syncFindings
// ---------------------------------------------------------------------------

describe('syncFindings', () => {
  let repoRoot, runsRoot, runDir

  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-sync-repo-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-sync-runs-'))
    await initRepoFixture(repoRoot)
    // Begin a run using the real CLI so run state is properly seeded
    runDir = join(runsRoot, 'sync-test')
    const r = spawnResilient(process.execPath, [
      CLI, 'begin', 'sync-test',
      '--runs-root', runsRoot,
      '--repo-root', repoRoot,
      '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`begin failed: ${r.stderr}`)
  }, SEVEN_CHILD_HOOK_BUDGET_MS)
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('promotes unsynced findings to skill file and marks them synced', async () => {
    await writeFindingsFile(runDir, [validFinding()])

    const result = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    expect(result.ok).toBe(true)
    expect(result.synced).toBe(1)
    expect(result.promoted.length).toBeGreaterThanOrEqual(1)

    // Finding is now synced_at in findings.jsonl
    const findings = await readFindingsFile(runDir)
    expect(findings[0].synced_at).toBe('2026-05-03T10:00:00Z')

    // Skill file was written
    const skillPath = join(repoRoot, 'skills/strategy-test/domain-skills/library/search-box-selector.md')
    const content = await readFile(skillPath, 'utf8')
    expect(content).toContain('Allow instant search checkbox is absent')
  })

  it('force-promotes all three closed classes when dirty content has the fingerprint but HEAD does not', async () => {
    const destination = 'domain-skills/library/force-promotion.md'
    const destinationPath = join(repoRoot, 'skills/strategy-test', destination)
    const findings = [
      validFinding({
        finding_id: 'forced:iserver',
        captured_at: '2026-05-03T08:00:00Z',
        proposed_destination: destination,
        finding: 'Intelligence Server is not connected overlay blocks the page.',
        snippet: 'Inspect #loginForm before retrying.',
        why: 'The login overlay hides the requested surface.',
      }),
      validFinding({
        finding_id: 'forced:spa',
        captured_at: '2026-05-03T08:01:00Z',
        proposed_destination: destination,
        finding: 'An already-open SPA can stop painting.',
        snippet: 'Open a clean session before retrying.',
        why: 'The dead paint can mimic a missing product control.',
      }),
      validFinding({
        finding_id: 'forced:save-as',
        captured_at: '2026-05-03T08:02:00Z',
        proposed_destination: destination,
        finding: 'Reseed the folder selector before Save As.',
        snippet: 'Open Save In and choose the destination again.',
        why: 'The last-saved folder can leave the chooser stale.',
      }),
    ]
    await writeFile(
      destinationPath,
      `# Dirty destination\n\n${findings.map((f) => `${f.finding} ${f.snippet}`).join('\n')}`,
      'utf8',
    )
    await writeFindingsFile(runDir, findings)

    const result = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })
    const report = JSON.parse(await readFile(join(runDir, 'sync_report.json'), 'utf8'))

    expect(result.promoted_count).toBe(3)
    expect(result.skipped_count).toBe(0)
    expect(result.force_promoted).toEqual([
      { finding_id: 'forced:iserver', class: 'iserver-overlay', destination: `skills/strategy-test/${destination}` },
      { finding_id: 'forced:spa', class: 'dead-spa-paint', destination: `skills/strategy-test/${destination}` },
      { finding_id: 'forced:save-as', class: 'save-as-folder-reseed', destination: `skills/strategy-test/${destination}` },
    ])
    expect(report.force_promoted).toEqual(result.force_promoted)
    const promotedContent = await readFile(destinationPath, 'utf8')
    for (const finding of findings) {
      expect(promotedContent.split(finding.finding)).toHaveLength(2)
      expect(promotedContent.split(finding.snippet)).toHaveLength(2)
    }
  })

  it('does not render a force-promoted finding twice before HEAD advances and retains its force summary', async () => {
    const destination = 'domain-skills/library/force-idempotent.md'
    const destinationPath = join(repoRoot, 'skills/strategy-test', destination)
    const closed = validFinding({
      finding_id: 'forced:once',
      proposed_destination: destination,
      finding: 'An already-open SPA can stop painting.',
      snippet: 'Open a clean session before retrying.',
      why: 'The dead paint can mimic a missing product control.',
    })
    await writeFile(destinationPath, `${closed.finding} ${closed.snippet}\n`, 'utf8')
    await writeFindingsFile(runDir, [closed])
    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })
    const afterFirst = await readFile(destinationPath, 'utf8')

    const second = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T11:00:00Z' })
    const afterSecond = await readFile(destinationPath, 'utf8')

    expect(second.promoted_count).toBe(0)
    expect(second.force_promoted).toEqual([
      { finding_id: 'forced:once', class: 'dead-spa-paint', destination: `skills/strategy-test/${destination}` },
    ])
    expect(afterSecond).toBe(afterFirst)
  })

  it('fails closed when existing force-promotion evidence has a transient read error', async () => {
    const destination = 'domain-skills/library/force-read-error.md'
    const closed = validFinding({
      finding_id: 'forced:read-error',
      proposed_destination: destination,
      finding: 'An already-open SPA can stop painting.',
      snippet: 'Open a clean session before retrying.',
      why: 'The dead paint can mimic a missing product control.',
    })
    await writeFindingsFile(runDir, [closed])
    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })
    const reportPath = join(runDir, 'sync_report.json')
    const before = await readFile(reportPath, 'utf8')
    const transientReadFailure = Object.assign(new Error('temporary read failure'), { code: 'EIO' })

    await expect(syncFindings({
      runDir,
      repoRoot,
      readSyncReport: async () => { throw transientReadFailure },
      now: () => '2026-05-03T11:00:00Z',
    })).rejects.toBe(transientReadFailure)

    expect(await readFile(reportPath, 'utf8')).toBe(before)
    expect(JSON.parse(before).force_promoted).toEqual([{
      finding_id: 'forced:read-error',
      class: 'dead-spa-paint',
      destination: `skills/strategy-test/${destination}`,
    }])
  })

  it('fails closed without replacing malformed force-promotion evidence', async () => {
    const destination = 'domain-skills/library/force-malformed-report.md'
    const closed = validFinding({
      finding_id: 'forced:malformed-report',
      proposed_destination: destination,
      finding: 'An already-open SPA can stop painting.',
      snippet: 'Open a clean session before retrying.',
      why: 'The dead paint can mimic a missing product control.',
    })
    await writeFindingsFile(runDir, [closed])
    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })
    const reportPath = join(runDir, 'sync_report.json')
    const malformed = '{"force_promoted":['
    await writeFile(reportPath, malformed, 'utf8')

    await expect(syncFindings({
      runDir, repoRoot, now: () => '2026-05-03T11:00:00Z',
    })).rejects.toBeInstanceOf(SyntaxError)

    expect(await readFile(reportPath, 'utf8')).toBe(malformed)
  })

  it('publishes force-promotion recovery evidence before stamping findings and resumes after report failure', async () => {
    const destination = 'domain-skills/library/force-report-recovery.md'
    const destinationPath = join(repoRoot, 'skills/strategy-test', destination)
    const closed = validFinding({
      finding_id: 'forced:recover',
      proposed_destination: destination,
      finding: 'An already-open SPA can stop painting.',
      snippet: 'Open a clean session before retrying.',
      why: 'The dead paint can mimic a missing product control.',
    })
    await writeFindingsFile(runDir, [closed])
    const reportPath = join(runDir, 'sync_report.json')
    await mkdir(reportPath)

    await expect(syncFindings({
      runDir, repoRoot, now: () => '2026-05-03T10:00:00Z',
    })).rejects.toThrow()

    const afterFailure = await readFindingsFile(runDir)
    expect(afterFailure[0].promoted_at).toBeUndefined()
    expect(afterFailure[0].synced_at).toBeUndefined()

    await rm(reportPath, { recursive: true })
    const resumed = await syncFindings({
      runDir, repoRoot, now: () => '2026-05-03T11:00:00Z',
    })

    expect(resumed.force_promoted).toEqual([{
      finding_id: 'forced:recover',
      class: 'dead-spa-paint',
      destination: `skills/strategy-test/${destination}`,
    }])
    const content = await readFile(destinationPath, 'utf8')
    expect(content.split(closed.finding)).toHaveLength(2)
  })

  it('keeps a closed class at not_non_obvious when HEAD already contains its fingerprint', async () => {
    const destination = 'domain-skills/library/head-known.md'
    const destinationPath = join(repoRoot, 'skills/strategy-test', destination)
    const closed = validFinding({
      finding_id: 'known:iserver',
      proposed_destination: destination,
      finding: 'Intelligence Server is not connected overlay blocks the page.',
      snippet: 'Inspect #loginForm before retrying.',
      why: 'The overlay hides the requested surface.',
    })
    await writeFile(destinationPath, `${closed.finding} ${closed.snippet}\n`, 'utf8')
    await execFileP('git', ['add', '.'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
    await execFileP('git', ['commit', '-q', '-m', 'known force finding'], { cwd: repoRoot, timeout: GIT_TIMEOUT_MS })
    await writeFindingsFile(runDir, [closed])

    const result = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })
    const report = JSON.parse(await readFile(join(runDir, 'sync_report.json'), 'utf8'))

    expect(result.promoted_count).toBe(0)
    expect(result.skipped_count).toBe(1)
    expect(result.force_promoted).toEqual([])
    expect(report.skipped_by_reason.not_non_obvious).toEqual(['known:iserver'])
  })

  it.each([
    ['not_durable', { type: 'note' }],
    ['not_actionable', { snippet: ' ' }],
  ])('does not let a closed class bypass the %s gate', async (reason, overrides) => {
    const closed = validFinding({
      finding_id: `rejected:${reason}`,
      finding: 'Intelligence Server is not connected overlay blocks the page.',
      snippet: 'Inspect #loginForm before retrying.',
      why: 'The overlay hides the requested surface.',
      ...overrides,
    })
    await writeFindingsFile(runDir, [closed])

    const result = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })
    const report = JSON.parse(await readFile(join(runDir, 'sync_report.json'), 'utf8'))

    expect(result.promoted_count).toBe(0)
    expect(result.force_promoted).toEqual([])
    expect(report.skipped_by_reason[reason]).toEqual([`rejected:${reason}`])
  })

  it('is idempotent — second call promotes 0 findings when already in skill file', async () => {
    await writeFindingsFile(runDir, [validFinding()])
    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    const second = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:05:00Z' })

    expect(second.ok).toBe(true)
    expect(second.promoted).toHaveLength(0)
  })

  it('returns synced: 0 and ok: true when there are no unsynced findings', async () => {
    // findings.jsonl does not exist
    const result = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    expect(result.ok).toBe(true)
    expect(result.synced).toBe(0)
    expect(result.promoted).toHaveLength(0)
  })

  it('throws RUN_ALREADY_FINALIZED when the run is finalized', { timeout: ONE_SPAWN_BUDGET_MS }, async () => {
    // Finalize the run first
    spawnResilient(process.execPath, [
      CLI, 'finalize', runDir, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })

    await expect(
      syncFindings({ runDir, repoRoot }),
    ).rejects.toMatchObject({ code: 'RUN_ALREADY_FINALIZED' })
  })

  it('stamps promoted_at on actually-promoted findings (not just synced_at)', async () => {
    await writeFindingsFile(runDir, [validFinding()])

    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    const findings = await readFindingsFile(runDir)
    expect(findings[0].promoted_at).toBe('2026-05-03T10:00:00Z')
  })

  it('does not stamp promoted_at on gate-failed (non-promotable) findings', async () => {
    const badFinding = validFinding({ type: 'stale' })
    await writeFindingsFile(runDir, [badFinding])

    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    const findings = await readFindingsFile(runDir)
    expect(findings[0].promoted_at).toBeUndefined()
    // synced_at is still stamped on all previously-unsynced findings
    expect(findings[0].synced_at).toBe('2026-05-03T10:00:00Z')
  })

  it('writes sync_report.json in the run dir after promotion', async () => {
    await writeFindingsFile(runDir, [validFinding()])

    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    const reportPath = join(runDir, 'sync_report.json')
    const report = JSON.parse(await readFile(reportPath, 'utf8'))
    expect(typeof report.candidate_count).toBe('number')
    expect(typeof report.promoted_count).toBe('number')
    expect(report.promoted_count).toBeGreaterThanOrEqual(1)
    expect(Array.isArray(report.promoted)).toBe(true)
    expect(Array.isArray(report.candidate)).toBe(true)
    // skipped is keyed by reason (object), distinct from the array-valued `skipped`
    // on the syncFindings return value
    expect(report.skipped_by_reason).toBeDefined()
    expect(typeof report.skipped_by_reason).toBe('object')
    expect(report.skipped).toBeUndefined()
  })

  it('sets warning in result and sync_report when 0 of N candidates promoted', async () => {
    const badFinding = validFinding({ type: 'stale' })
    await writeFindingsFile(runDir, [badFinding])

    const result = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    expect(result.warning).toBeDefined()
    expect(result.warning).toContain('0 of')

    const reportPath = join(runDir, 'sync_report.json')
    const report = JSON.parse(await readFile(reportPath, 'utf8'))
    expect(report.warning).toBeDefined()
  })

  it('does not set warning when all candidates are promoted', async () => {
    await writeFindingsFile(runDir, [validFinding()])

    const result = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    expect(result.warning).toBeUndefined()
  })

  it('backfill: unstamped findings (no finding_id) get ids stamped before sync so matchers work without cross-contamination', async () => {
    // Two findings with NO finding_id — one promotable, one not (type=stale)
    const promotable = validFinding({ captured_at: '2026-05-03T08:00:00Z' })
    const skipped = validFinding({ captured_at: '2026-05-03T08:01:00Z', type: 'stale' })
    await writeFindingsFile(runDir, [promotable, skipped])

    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    const findings = await readFindingsFile(runDir)
    // Back-fill must have stamped distinct finding_ids
    expect(typeof findings[0].finding_id).toBe('string')
    expect(typeof findings[1].finding_id).toBe('string')
    expect(findings[0].finding_id).not.toBe(findings[1].finding_id)
    // Only the promotable finding gets promoted_at; the skipped one must NOT
    const promotedFinding = findings.find((f) => f.captured_at === '2026-05-03T08:00:00Z')
    const skippedFinding = findings.find((f) => f.captured_at === '2026-05-03T08:01:00Z')
    expect(promotedFinding.promoted_at).toBe('2026-05-03T10:00:00Z')
    expect(skippedFinding.promoted_at).toBeUndefined()
  })

  it('does not warn on idempotent re-sync — no unsynced candidates the second time', async () => {
    await writeFindingsFile(runDir, [validFinding()])
    // First sync promotes + marks synced
    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    // Second sync: everything is already synced + on-disk (gateNonObvious dedups),
    // so promoted_count === 0 — but candidate_count must be 0, so no warning.
    const result = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T11:00:00Z' })

    expect(result.candidate_count).toBe(0)
    expect(result.warning).toBeFalsy()
  })

  it('returns richer result with promoted_count, candidate_count, skipped_count', async () => {
    await writeFindingsFile(runDir, [validFinding()])

    const result = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    expect(typeof result.promoted_count).toBe('number')
    expect(typeof result.candidate_count).toBe('number')
    expect(typeof result.skipped_count).toBe('number')
    expect(result.promoted_count).toBeGreaterThanOrEqual(1)
  })

  it('fixes already_promoted to reflect promoted_at (not synced_at)', async () => {
    // First sync: promotes f1
    const f1 = validFinding({ captured_at: '2026-05-03T08:00:00Z' })
    await writeFindingsFile(runDir, [f1])
    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    // Second sync: f1 is already promoted_at, so already_promoted reflects it
    const result = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T11:00:00Z' })
    expect(result.already_promoted.length).toBeGreaterThanOrEqual(1)
  })

  it('reports latest-sync and cumulative promotion counts separately across sequential syncs', async () => {
    const f1 = validFinding({
      finding_id: 'cumul:f1',
      proposed_destination: 'domain-skills/library/cumulative-a.md',
      finding: 'The library search box is not mounted before the first keystroke.',
      snippet: 'Wait for the search box before typing.',
      why: 'Typing too early is swallowed.',
    })
    const f2 = validFinding({
      finding_id: 'cumul:f2',
      proposed_destination: 'domain-skills/library/cumulative-b.md',
      finding: 'The filter panel can hide the visible row count.',
      snippet: 'Open the filter panel before asserting rows.',
      why: 'A collapsed panel is not an empty grid.',
    })

    await writeFindingsFile(runDir, [f1])
    const syncA = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })
    const reportA = JSON.parse(await readFile(join(runDir, 'sync_report.json'), 'utf8'))
    expect(syncA.promoted_count).toBe(1)
    expect(syncA.latest_sync_promoted_count).toBe(1)
    expect(syncA.cumulative_promoted_count).toBe(1)
    expect(reportA.promoted_count).toBe(1)
    expect(reportA.latest_sync_promoted_count).toBe(1)
    expect(reportA.cumulative_promoted_count).toBe(1)

    const afterA = await readFindingsFile(runDir)
    await writeFindingsFile(runDir, [...afterA, f2])
    const syncB = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T11:00:00Z' })
    const reportB = JSON.parse(await readFile(join(runDir, 'sync_report.json'), 'utf8'))
    expect(syncB.promoted_count).toBe(1)
    expect(syncB.latest_sync_promoted_count).toBe(1)
    expect(syncB.cumulative_promoted_count).toBe(2)
    expect(reportB.latest_sync_promoted_count).toBe(1)
    expect(reportB.cumulative_promoted_count).toBe(2)
    expect(reportB.cumulative_promoted_count).not.toBe(1)
    expect(reportB.cumulative_promoted_count).not.toBe(3)
    expect(syncB.already_promoted).toEqual(['cumul:f1'])
    expect(reportB.already_promoted).toEqual(['cumul:f1'])
    expect(reportB.skipped_by_reason.not_non_obvious ?? []).not.toContain('cumul:f1')

    const syncC = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T12:00:00Z' })
    const reportC = JSON.parse(await readFile(join(runDir, 'sync_report.json'), 'utf8'))
    expect(syncC.promoted_count).toBe(0)
    expect(syncC.latest_sync_promoted_count).toBe(0)
    expect(syncC.cumulative_promoted_count).toBe(2)
    expect(reportC.latest_sync_promoted_count).toBe(0)
    expect(reportC.cumulative_promoted_count).toBe(2)

    const runId = (await readRunState(runDir)).state.run_id
    const remaining = await planConsolidation({ runDir, repoRoot, runId })
    expect(remaining.promotedFindings).toEqual([])
    expect(remaining.writes).toEqual([])
    expect(remaining.consolidationReport.promoted).toEqual([])
    expect(syncB.latest_sync_promoted_count).not.toBe(syncB.cumulative_promoted_count)
    expect(syncB.latest_sync_promoted_count).not.toBe(remaining.promotedFindings.length)
    expect(syncB.cumulative_promoted_count).not.toBe(remaining.promotedFindings.length)
  })

  it('does not double-count the same finding_id in cumulative_promoted_count', async () => {
    const f = validFinding({ finding_id: 'dup:1' })
    await writeFindingsFile(runDir, [f])
    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })
    const after = await readFindingsFile(runDir)
    await writeFindingsFile(runDir, [...after, { ...after[0] }])

    const second = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T11:00:00Z' })
    const report = JSON.parse(await readFile(join(runDir, 'sync_report.json'), 'utf8'))

    expect(second.promoted_count).toBe(0)
    expect(second.latest_sync_promoted_count).toBe(0)
    expect(second.cumulative_promoted_count).toBe(1)
    expect(report.cumulative_promoted_count).toBe(1)
  })
})

describe('syncFindings — applied_files in --json output', () => {
  it('returns applied_files and already_promoted in the JSON payload', { timeout: TEN_CHILD_BUDGET_MS }, async () => {
    const { mkdtemp, rm } = await import('node:fs/promises')
    const repoRoot = await mkdtemp(join(tmpdir(), 'st-repo-'))
    await initRepoFixture(repoRoot)
    const runDir = join(repoRoot, 'st-runs', 'test-run')
    await beginRun(runDir)
    const f1 = validFinding({ captured_at: '2026-05-04T08:00:00Z' })
    const f2 = validFinding({ captured_at: '2026-05-04T08:00:01Z', proposed_destination: 'domain-skills/library/other-topic.md' })
    for (const f of [f1, f2]) {
      const r = spawnResilient(process.execPath, [CLI, 'capture-finding', runDir, '--stdin', '--repo-root', repoRoot, '--json'], { timeout: SPAWN_TIMEOUT_MS, input: JSON.stringify(f), encoding: 'utf8' })
      expect(r.status).toBe(0)
    }
    const r = spawnResilient(process.execPath, [CLI, 'sync-findings', runDir, '--repo-root', repoRoot, '--json'], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(r.status).toBe(0)
    const payload = JSON.parse(r.stdout.trim())
    expect(payload.ok).toBe(true)
    expect(Array.isArray(payload.applied_files)).toBe(true)
    expect(payload.applied_files.length).toBeGreaterThan(0)
    expect(Array.isArray(payload.already_promoted)).toBe(true)
    await rm(repoRoot, { recursive: true, force: true })
  })
})

// ---------------------------------------------------------------------------
// Stale corrections: review trail + sync counts (task 5.3 / 5.4)
// ---------------------------------------------------------------------------

describe('syncFindings — stale correction review trail', () => {
  let repoRoot, runsRoot, runDir

  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-sync-stale-repo-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-sync-stale-runs-'))
    await initRepoFixture(repoRoot)
    runDir = join(runsRoot, 'sync-test')
    const r = spawnResilient(process.execPath, [
      CLI, 'begin', 'sync-test', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`begin failed: ${r.stderr}`)
  }, SEVEN_CHILD_HOOK_BUDGET_MS)
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  const REVIEW = 'stale_findings_review.json'

  const correction = (overrides = {}) => validFinding({
    type: 'stale',
    finding: 'The instant-search claim is no longer true.',
    evidence: 'The checkbox is present in this build.',
    ...overrides,
  })

  const readJson = async (name) => JSON.parse(await readFile(join(runDir, name), 'utf8'))
  const exists = async (name) => readFile(join(runDir, name), 'utf8').then(() => true, () => false)

  it('writes stale_findings_review.json with the three review keys', async () => {
    await writeFindingsFile(runDir, [
      validFinding({ finding_id: 'u:1:0', captured_at: '2026-05-03T08:00:00Z' }),
      correction({ finding_id: 'u:1:1', captured_at: '2026-05-03T09:00:00Z', supersedes_finding_id: 'u:1:0' }),
    ])

    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    const review = await readJson(REVIEW)
    expect(Object.keys(review).sort()).toEqual(['corrections', 'invalid_corrections', 'suppressed_finding_ids'])
    expect(review.corrections[0]).toMatchObject({ finding_id: 'u:1:1', supersedes_finding_id: 'u:1:0' })
    expect(review.invalid_corrections).toEqual([])
    expect(review.suppressed_finding_ids).toEqual(expect.arrayContaining(['u:1:0', 'u:1:1']))
  })

  // Back-compat: a run with no stale records must look exactly like it did before.
  it('does NOT write stale_findings_review.json when the run has no stale records', async () => {
    await writeFindingsFile(runDir, [validFinding({ finding_id: 'u:1:0' })])

    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    expect(await exists(REVIEW)).toBe(false)
    const report = await readJson('sync_report.json')
    expect(report.stale_corrections).toBe(0)
    expect(report.suppressed_by_stale).toBe(0)
    expect(report.invalid_stale_corrections).toBe(0)
    expect(report.warning).toBeUndefined()
  })

  it('extends sync_report.json with stale counts and id arrays', async () => {
    await writeFindingsFile(runDir, [
      validFinding({ finding_id: 'u:1:0', captured_at: '2026-05-03T08:00:00Z' }),
      correction({ finding_id: 'u:1:1', captured_at: '2026-05-03T09:00:00Z', supersedes_finding_id: 'u:1:0' }),
    ])

    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    const report = await readJson('sync_report.json')
    expect(report.stale_corrections).toBe(1)
    expect(report.invalid_stale_corrections).toBe(0)
    expect(report.suppressed_by_stale).toBe(2)
    expect(report.stale_correction_ids).toEqual(['u:1:1'])
    expect(report.suppressed_by_stale_ids).toEqual(expect.arrayContaining(['u:1:0', 'u:1:1']))
    expect(report.invalid_stale_correction_ids).toEqual([])
  })

  it('warns about an invalid correction even when unrelated findings promoted fine', async () => {
    await writeFindingsFile(runDir, [
      validFinding({ finding_id: 'u:1:0', captured_at: '2026-05-03T08:00:00Z' }),
      correction({
        finding_id: 'u:1:1',
        captured_at: '2026-05-03T09:00:00Z',
        supersedes_finding_id: 'u:9:9-nope',
      }),
    ])

    const result = await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    // the unrelated finding still promoted, so the "0 of N" warning must NOT be why we warn
    expect(result.promoted_count).toBe(1)
    expect(result.warning).toBeDefined()
    expect(result.warning).toMatch(/stale/i)
    const report = await readJson('sync_report.json')
    expect(report.warning).toMatch(/stale/i)
    expect(report.invalid_stale_corrections).toBe(1)
    const review = await readJson(REVIEW)
    expect(review.invalid_corrections[0]).toMatchObject({ finding_id: 'u:1:1', reason: 'missing_target' })
  })

  it('redacts secrets from persisted review data', async () => {
    await writeFindingsFile(runDir, [
      validFinding({ finding_id: 'u:1:0', captured_at: '2026-05-03T08:00:00Z' }),
      correction({
        finding_id: 'u:1:1',
        captured_at: '2026-05-03T09:00:00Z',
        supersedes_finding_id: 'u:1:0',
        evidence: 'retried with Bearer abc.def.ghi and it worked',
      }),
    ])

    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    const raw = await readFile(join(runDir, REVIEW), 'utf8')
    expect(raw).not.toMatch(/Bearer abc\.def\.ghi/)
    expect(raw).toMatch(/redacted/i)
  })

  it('scrubs the run_id from persisted review data', async () => {
    const { readRunState } = await import('../runStateStore.mjs')
    const state = (await readRunState(runDir)).state
    await writeFindingsFile(runDir, [
      validFinding({ finding_id: 'u:1:0', captured_at: '2026-05-03T08:00:00Z' }),
      correction({
        finding_id: 'u:1:1',
        captured_at: '2026-05-03T09:00:00Z',
        supersedes_finding_id: 'u:1:0',
        finding: `Observed during ${state.run_id} that the claim no longer holds.`,
      }),
    ])

    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    const raw = await readFile(join(runDir, REVIEW), 'utf8')
    expect(raw).not.toContain(state.run_id)
  })

  it('keeps the superseded finding out of the durable doc', async () => {
    await writeFindingsFile(runDir, [
      validFinding({ finding_id: 'u:1:0', captured_at: '2026-05-03T08:00:00Z' }),
      correction({ finding_id: 'u:1:1', captured_at: '2026-05-03T09:00:00Z', supersedes_finding_id: 'u:1:0' }),
    ])

    await syncFindings({ runDir, repoRoot, now: () => '2026-05-03T10:00:00Z' })

    const skillPath = join(repoRoot, 'skills/strategy-test/domain-skills/library/search-box-selector.md')
    expect(await readFile(skillPath, 'utf8').then(() => true, () => false)).toBe(false)
    const findings = await readFindingsFile(runDir)
    expect(findings.every((f) => f.promoted_at === undefined)).toBe(true)
  })
})
