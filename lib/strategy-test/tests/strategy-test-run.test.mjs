// lib/strategy-test/tests/strategy-test-run.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient } from '../../../test-support/spawnResilient.mjs'
import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO = join(__dirname, '..', '..', '..')
const CLI = join(REPO, 'bin', 'strategy-test-run')
const execFileP = promisify(execFile)

async function initRepoFixture(repoRoot) {
  await execFileP('git', ['init', '-q'], { cwd: repoRoot })
  await execFileP('git', ['config', 'user.email', 'test@example.com'], { cwd: repoRoot })
  await execFileP('git', ['config', 'user.name', 'Test'], { cwd: repoRoot })
  await execFileP('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoRoot })
  await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
  await writeFile(join(repoRoot, 'skills/strategy-test/SKILL.md'),
    `# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n### Benchmarks\n`, 'utf8')
  await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'),
    'Purpose: BI Web\nRelated:\n\n', 'utf8')
  await execFileP('git', ['add', '.'], { cwd: repoRoot })
  await execFileP('git', ['commit', '-q', '-m', 'init'], { cwd: repoRoot })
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

  it('begin --json creates the run dir and emits usage_instruction_path', () => {
    const result = spawnResilient(process.execPath, [CLI, 'begin', 'cli-1', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json'], { encoding: 'utf8' })
    expect(result.status).toBe(0)
    const parsed = JSON.parse(result.stdout)
    expect(parsed.ok).toBe(true)
    expect(parsed.run_id).toBe('cli-1')
    expect(parsed.run_dir).toBe(join(runsRoot, 'cli-1'))
    expect(parsed.usage_instruction).toContain('<usage>')
    expect(parsed.usage_instruction_path).toBe(join(runsRoot, 'cli-1', 'usage_instruction.txt'))
  })

  it('capture-finding --from-file with missing file exits 1 / INPUT_FILE_UNREADABLE', () => {
    const r = spawnResilient(process.execPath, [
      CLI, 'begin', 'cli-2', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' })
    const beginPayload = JSON.parse(r.stdout)
    const cf = spawnResilient(process.execPath, [
      CLI, 'capture-finding', beginPayload.run_dir,
      '--from-file', join(runsRoot, 'missing.json'), '--json',
    ], { encoding: 'utf8' })
    expect(cf.status).toBe(1)
    expect(JSON.parse(cf.stdout).error_code).toBe('INPUT_FILE_UNREADABLE')
  })

  it('full cycle: begin -> capture-finding -> finalize', async () => {
    const begin = JSON.parse(spawnResilient(process.execPath, [
      CLI, 'begin', 'cli-3', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' }).stdout)

    const findingFile = join(runsRoot, 'finding.json')
    await writeFile(findingFile, JSON.stringify({
      captured_at: '2026-04-23T10:00:00Z', type: 'workflow', surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
      evidence: 'e', finding: 'Prompt editor note', snippet: 'click', why: 'w',
    }), 'utf8')

    const cf = spawnResilient(process.execPath, [
      CLI, 'capture-finding', begin.run_dir, '--from-file', findingFile, '--json',
    ], { encoding: 'utf8' })
    expect(cf.status).toBe(0)

    const fin = spawnResilient(process.execPath, [
      CLI, 'finalize', begin.run_dir, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' })
    expect(fin.status).toBe(0)
    const parsed = JSON.parse(fin.stdout)
    expect(parsed.ok).toBe(true)
    expect(parsed.promoted_findings).toBeGreaterThanOrEqual(1)
    expect(parsed.cost_report_json).toBe(join(begin.run_dir, 'cost_report.json'))
  })

  it('unknown subcommand exits 1', () => {
    const r = spawnResilient(process.execPath, [CLI, 'oops'], { encoding: 'utf8' })
    expect(r.status).toBe(1)
  })

  it('sync-findings exits 0 with synced: 0 when there are no findings', () => {
    const begin = JSON.parse(spawnResilient(process.execPath, [
      CLI, 'begin', 'cli-sf-1', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' }).stdout)

    const r = spawnResilient(process.execPath, [
      CLI, 'sync-findings', begin.run_dir, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' })

    expect(r.status).toBe(0)
    const parsed = JSON.parse(r.stdout)
    expect(parsed.ok).toBe(true)
    expect(parsed.synced).toBe(0)
    expect(parsed.promoted).toHaveLength(0)
  })

  it('sync-findings promotes captured findings and marks them synced', async () => {
    const begin = JSON.parse(spawnResilient(process.execPath, [
      CLI, 'begin', 'cli-sf-2', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' }).stdout)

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
    ], { encoding: 'utf8' })

    const r = spawnResilient(process.execPath, [
      CLI, 'sync-findings', begin.run_dir, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' })

    expect(r.status).toBe(0)
    const parsed = JSON.parse(r.stdout)
    expect(parsed.ok).toBe(true)
    expect(parsed.synced).toBe(1)
    expect(parsed.promoted.length).toBeGreaterThanOrEqual(1)
  })

  it('sync-findings exits 1 with RUN_ALREADY_FINALIZED when run is finalized', async () => {
    const begin = JSON.parse(spawnResilient(process.execPath, [
      CLI, 'begin', 'cli-sf-3', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' }).stdout)

    spawnResilient(process.execPath, [
      CLI, 'finalize', begin.run_dir, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' })

    const r = spawnResilient(process.execPath, [
      CLI, 'sync-findings', begin.run_dir, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' })

    expect(r.status).not.toBe(0)
    expect(JSON.parse(r.stdout).error_code).toBe('RUN_ALREADY_FINALIZED')
  })

  it('sync-findings exits 1 when run-dir argument is missing', () => {
    const r = spawnResilient(process.execPath, [CLI, 'sync-findings', '--json'], { encoding: 'utf8' })
    expect(r.status).toBe(1)
  })

  it('sync-findings --json includes promoted_count, candidate_count, skipped_count', async () => {
    const begin = JSON.parse(spawnResilient(process.execPath, [
      CLI, 'begin', 'cli-sf-counts', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' }).stdout)

    const findingFile = join(runsRoot, 'sf-counts-finding.json')
    await writeFile(findingFile, JSON.stringify({
      captured_at: '2026-05-03T08:00:00Z',
      type: 'quirk', surface: 'library',
      proposed_destination: 'domain-skills/bi-web/counts-test.md',
      evidence: 'test run', finding: 'Count test finding', snippet: 'click()', why: 'why',
    }), 'utf8')

    spawnResilient(process.execPath, [
      CLI, 'capture-finding', begin.run_dir, '--from-file', findingFile, '--json',
    ], { encoding: 'utf8' })

    const r = spawnResilient(process.execPath, [
      CLI, 'sync-findings', begin.run_dir, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' })

    expect(r.status).toBe(0)
    const parsed = JSON.parse(r.stdout)
    expect(typeof parsed.promoted_count).toBe('number')
    expect(typeof parsed.candidate_count).toBe('number')
    expect(typeof parsed.skipped_count).toBe('number')
  })

  it('sync-findings non-json mode emits promoted X / candidate Y / skipped Z summary', async () => {
    const begin = JSON.parse(spawnResilient(process.execPath, [
      CLI, 'begin', 'cli-sf-txt', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' }).stdout)

    const findingFile = join(runsRoot, 'sf-txt-finding.json')
    await writeFile(findingFile, JSON.stringify({
      captured_at: '2026-05-03T08:00:00Z',
      type: 'quirk', surface: 'library',
      proposed_destination: 'domain-skills/bi-web/txt-test.md',
      evidence: 'test run', finding: 'Text mode test finding', snippet: 'click()', why: 'why',
    }), 'utf8')

    spawnResilient(process.execPath, [
      CLI, 'capture-finding', begin.run_dir, '--from-file', findingFile, '--json',
    ], { encoding: 'utf8' })

    const r = spawnResilient(process.execPath, [
      CLI, 'sync-findings', begin.run_dir, '--repo-root', repoRoot,
    ], { encoding: 'utf8' })

    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/promoted \d+ \/ candidate \d+ \/ skipped \d+/)
  })
})
