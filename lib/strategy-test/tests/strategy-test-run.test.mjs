// lib/strategy-test/tests/strategy-test-run.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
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
    const result = spawnSync(process.execPath, [CLI, 'begin', 'cli-1', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json'], { encoding: 'utf8' })
    expect(result.status).toBe(0)
    const parsed = JSON.parse(result.stdout)
    expect(parsed.ok).toBe(true)
    expect(parsed.run_id).toBe('cli-1')
    expect(parsed.run_dir).toBe(join(runsRoot, 'cli-1'))
    expect(parsed.usage_instruction).toContain('<usage>')
    expect(parsed.usage_instruction_path).toBe(join(runsRoot, 'cli-1', 'usage_instruction.txt'))
  })

  it('capture-finding --from-file with missing file exits 1 / INPUT_FILE_UNREADABLE', () => {
    const r = spawnSync(process.execPath, [
      CLI, 'begin', 'cli-2', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' })
    const beginPayload = JSON.parse(r.stdout)
    const cf = spawnSync(process.execPath, [
      CLI, 'capture-finding', beginPayload.run_dir,
      '--from-file', join(runsRoot, 'missing.json'), '--json',
    ], { encoding: 'utf8' })
    expect(cf.status).toBe(1)
    expect(JSON.parse(cf.stdout).error_code).toBe('INPUT_FILE_UNREADABLE')
  })

  it('full cycle: begin -> capture-finding -> finalize', async () => {
    const begin = JSON.parse(spawnSync(process.execPath, [
      CLI, 'begin', 'cli-3', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' }).stdout)

    const findingFile = join(runsRoot, 'finding.json')
    await writeFile(findingFile, JSON.stringify({
      captured_at: '2026-04-23T10:00:00Z', type: 'workflow', surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
      evidence: 'e', finding: 'Prompt editor note', snippet: 'click', why: 'w',
    }), 'utf8')

    const cf = spawnSync(process.execPath, [
      CLI, 'capture-finding', begin.run_dir, '--from-file', findingFile, '--json',
    ], { encoding: 'utf8' })
    expect(cf.status).toBe(0)

    const fin = spawnSync(process.execPath, [
      CLI, 'finalize', begin.run_dir, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' })
    expect(fin.status).toBe(0)
    const parsed = JSON.parse(fin.stdout)
    expect(parsed.ok).toBe(true)
    expect(parsed.promoted_findings).toBeGreaterThanOrEqual(1)
    expect(parsed.cost_report_json).toBe(join(begin.run_dir, 'cost_report.json'))
  })

  it('unknown subcommand exits 1', () => {
    const r = spawnSync(process.execPath, [CLI, 'oops'], { encoding: 'utf8' })
    expect(r.status).toBe(1)
  })
})
