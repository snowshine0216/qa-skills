import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { outputLines } from '../run.mjs'

describe('outputLines', () => {
  it('is one JSON line, then SPAWN_MANIFEST: and RESUME: lines when the body carries a manifest', () => {
    const body = { exitCode: 0, state: 'awaiting-judgment', spawnManifest: '/d/run/judgment/manifest.json', resume: 'bash skills/automation-review/scripts/run.sh resume --run /d/run' }
    const lines = outputLines(body)
    expect(lines).toHaveLength(3)
    expect(JSON.parse(lines[0])).toMatchObject({ apiVersion: 'automation-review/v1', ...body })
    expect(lines.slice(1)).toEqual(['SPAWN_MANIFEST: /d/run/judgment/manifest.json', 'RESUME: bash skills/automation-review/scripts/run.sh resume --run /d/run'])
  })

  it('is just the JSON line otherwise', () => {
    expect(outputLines({ exitCode: 0, state: 'rendered' })).toHaveLength(1)
  })
})

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..')
const RUN_SH = join(SCRIPTS, 'run.sh')

const sh = (args, env = {}) =>
  spawnSync('bash', [RUN_SH, ...args], { encoding: 'utf8', timeout: 30_000, env: { ...process.env, ...env } })
const node = (args, env = {}) =>
  spawnSync(process.execPath, [join(SCRIPTS, 'run.mjs'), ...args], { encoding: 'utf8', timeout: 30_000, env: { ...process.env, ...env } })

const jsonLine = (stdout) => JSON.parse(stdout.trim().split('\n')[0])
// Budgets for tests with several 30 s-bounded spawns (spawn-timeout-budget gate: sum + headroom).
const TWO_SPAWNS_BUDGET_MS = 65_000
const THREE_SPAWNS_BUDGET_MS = 95_000

describe('run.sh smoke', () => {
  it('--help exits 0 and prints usage', () => {
    const out = sh(['--help'])
    expect(out.status).toBe(0)
    expect(out.stdout).toMatch(/run --profile/)
  })

  it('run with an unknown profile exits 1 with one JSON line and writes nothing', () => {
    const root = mkdtempSync(join(tmpdir(), 'ar-smoke-'))
    const out = sh(['run', '--profile', 'no-such-profile'], { QA_SKILLS_MAIN_ROOT: root })
    expect(out.status).toBe(1)
    expect(jsonLine(out.stdout)).toMatchObject({ apiVersion: 'automation-review/v1', exitCode: 1, error: 'UNKNOWN_PROFILE' })
    expect(existsSync(join(root, 'output'))).toBe(false)
    rmSync(root, { recursive: true, force: true })
  })

  it('approve without arguments exits 1 USAGE; handoff status on a folder that is no run exits 1, writing nothing (T15)', () => {
    const root = mkdtempSync(join(tmpdir(), 'ar-smoke-approve-'))
    const approve = sh(['approve'], { QA_SKILLS_MAIN_ROOT: root })
    expect(approve.status).toBe(1)
    expect(approve.stdout.trim().split('\n')).toHaveLength(1)
    expect(jsonLine(approve.stdout)).toMatchObject({ apiVersion: 'automation-review/v1', exitCode: 1, command: 'approve', error: 'USAGE' })
    const status = sh(['handoff', 'status', '--run', root], { QA_SKILLS_MAIN_ROOT: root })
    expect(status.status).toBe(1)
    expect(jsonLine(status.stdout)).toMatchObject({ apiVersion: 'automation-review/v1', exitCode: 1, command: 'handoff status', error: 'NOT_A_RUN' })
    expect(existsSync(join(root, 'output'))).toBe(false)
    rmSync(root, { recursive: true, force: true })
  }, TWO_SPAWNS_BUDGET_MS)

  it('outcome list on an empty data root exits 0 and writes nothing; outcome add without arguments exits 1 USAGE (T16)', () => {
    const root = mkdtempSync(join(tmpdir(), 'ar-smoke-outcome-'))
    const list = sh(['outcome', 'list'], { QA_SKILLS_MAIN_ROOT: root })
    expect(list.status).toBe(0)
    expect(jsonLine(list.stdout)).toMatchObject({ apiVersion: 'automation-review/v1', exitCode: 0, command: 'outcome list', exists: false, count: 0 })
    const add = sh(['outcome', 'add'], { QA_SKILLS_MAIN_ROOT: root })
    expect(add.status).toBe(1)
    expect(jsonLine(add.stdout)).toMatchObject({ apiVersion: 'automation-review/v1', exitCode: 1, command: 'outcome', error: 'USAGE' })
    expect(existsSync(join(root, 'output'))).toBe(false)
    rmSync(root, { recursive: true, force: true })
  }, TWO_SPAWNS_BUDGET_MS)

  it('hand without arguments exits 1 USAGE; hand-resume on a folder that is no run exits 1, writing nothing (T17/T18)', () => {
    const root = mkdtempSync(join(tmpdir(), 'ar-smoke-hand-'))
    const hand = sh(['hand'], { QA_SKILLS_MAIN_ROOT: root })
    expect(hand.status).toBe(1)
    expect(jsonLine(hand.stdout)).toMatchObject({ apiVersion: 'automation-review/v1', exitCode: 1, command: 'hand', error: 'USAGE' })
    const resume = sh(['hand-resume', '--run', root], { QA_SKILLS_MAIN_ROOT: root })
    expect(resume.status).toBe(1)
    expect(resume.stdout.trim().split('\n')).toHaveLength(1)
    expect(jsonLine(resume.stdout)).toMatchObject({ apiVersion: 'automation-review/v1', exitCode: 1, command: 'hand-resume', error: 'NOT_A_RUN' })
    expect(existsSync(join(root, 'output'))).toBe(false)
    rmSync(root, { recursive: true, force: true })
  }, TWO_SPAWNS_BUDGET_MS)

  it('pending without --run exits 1 USAGE; pending on a folder that is no run exits 1 NOT_A_RUN, writing nothing (#1268)', () => {
    const root = mkdtempSync(join(tmpdir(), 'ar-smoke-pending-'))
    const usage = sh(['pending'], { QA_SKILLS_MAIN_ROOT: root })
    expect(usage.status).toBe(1)
    expect(jsonLine(usage.stdout)).toMatchObject({ apiVersion: 'automation-review/v1', exitCode: 1, command: 'pending', error: 'USAGE' })
    const notRun = sh(['pending', '--run', root], { QA_SKILLS_MAIN_ROOT: root })
    expect(notRun.status).toBe(1)
    expect(notRun.stdout.trim().split('\n')).toHaveLength(1)
    expect(jsonLine(notRun.stdout)).toMatchObject({ apiVersion: 'automation-review/v1', exitCode: 1, command: 'pending', error: 'NOT_A_RUN' })
    expect(readdirSync(root)).toEqual([])
    rmSync(root, { recursive: true, force: true })
  }, TWO_SPAWNS_BUDGET_MS)

  it('run --dry-run with a bad date exits 1 before any I/O', () => {
    const out = sh(['run', '--profile', 'reporteditor', '--dry-run', '--date', '2026-02-30'])
    expect(out.status).toBe(1)
    expect(jsonLine(out.stdout)).toMatchObject({ error: 'USAGE' })
  })
})

describe('run.mjs main guard', () => {
  it('an unknown command exits 1 with the usage', () => {
    const out = node(['bogus'])
    expect(out.status).toBe(1)
    expect(jsonLine(out.stdout)).toMatchObject({ apiVersion: 'automation-review/v1', error: 'UNKNOWN_COMMAND' })
  })

  it('file without --run / --case exits 1 USAGE (SPEC-actions F4), and --help names it', () => {
    const out = node(['file'])
    expect(out.status).toBe(1)
    expect(jsonLine(out.stdout)).toMatchObject({ command: 'file', error: 'USAGE' })
    expect(sh(['--help']).stdout).toContain('run.sh file --run <run folder> --case <caseId>')
  }, TWO_SPAWNS_BUDGET_MS)

  it('fix-record without a form exits 1 USAGE (SPEC-actions F5), and --help names it', () => {
    const out = node(['fix-record', '--run', '/r', '--case', 'x'])
    expect(out.status).toBe(1)
    expect(jsonLine(out.stdout)).toMatchObject({ command: 'fix-record', error: 'USAGE', errors: ['one of --pr, --status or --check is required'] })
    expect(sh(['--help']).stdout).toContain('run.sh fix-record --run <run folder> --case <caseId>')
  }, TWO_SPAWNS_BUDGET_MS)

  it('fix / fix-resume without --run / --case exit 1 USAGE (SPEC-actions F5 as amended 2026-11-21), and --help names them', () => {
    const fix = node(['fix'])
    expect(fix.status).toBe(1)
    expect(jsonLine(fix.stdout)).toMatchObject({ command: 'fix', error: 'USAGE', errors: ['--run is required', '--case is required'] })
    const help = sh(['--help']).stdout
    expect(help).toContain('run.sh fix --run <run folder> --case <caseId>')
    expect(help).toContain('run.sh fix-resume --run <run folder> --case <caseId> [--finalize]')
    expect(help).toContain('handoff/fix/<slug>/manifest.json')
  }, TWO_SPAWNS_BUDGET_MS)

  it('--help exits 0', () => {
    const out = node(['--help'])
    expect(out.status).toBe(0)
    expect(jsonLine(out.stdout).usage).toMatch(/run --profile/)
    expect(jsonLine(out.stdout).usage).toMatch(/run\.sh known list \| seed --from/)
    expect(jsonLine(out.stdout).usage).toMatch(/run\.sh approve --run .* \| run\.sh handoff status --run/)
  })

  it('known list on an empty data root exits 0 with one JSON line and writes nothing', () => {
    const root = mkdtempSync(join(tmpdir(), 'ar-smoke-known-'))
    const out = sh(['known', 'list'], { QA_SKILLS_MAIN_ROOT: root })
    expect(out.status).toBe(0)
    expect(out.stdout.trim().split('\n')).toHaveLength(1)
    expect(jsonLine(out.stdout)).toMatchObject({ apiVersion: 'automation-review/v1', exitCode: 0, command: 'known list', entries: [] })
    expect(existsSync(join(root, 'output'))).toBe(false)
    rmSync(root, { recursive: true, force: true })
  })

  it('--help lists the resume verb and --no-judge (node usage and run.sh help)', () => {
    const usage = jsonLine(node(['--help']).stdout).usage
    expect(usage).toMatch(/run\.sh resume --run <run folder>/)
    expect(usage).toMatch(/--no-judge/)
  })

  it('run.sh --help lists the resume verb and --no-judge', () => {
    const help = sh(['--help']).stdout
    expect(help).toMatch(/run\.sh resume --run <run folder>/)
    expect(help).toMatch(/--no-judge/)
  })

  it('--help lists hand and hand-resume (node usage and run.sh help; T17/T18)', () => {
    const usage = jsonLine(node(['--help']).stdout).usage
    const help = sh(['--help']).stdout
    for (const text of [usage, help]) {
      expect(text).toMatch(/run\.sh hand --run <run folder> \[--include-cleared\]/)
      expect(text).toMatch(/run\.sh hand-resume --run <run folder> \[--finalize\]/)
    }
    expect(help).toMatch(/cleared by CI pass \(<passRun>, <attribution>\)/)
    expect(help).toMatch(/one request at a time/)
    expect(help).toMatch(/an action outside the script's Actions list voids the verdict/)
    expect(help).toMatch(/approve --for hand-action[^\n]*unlocks nothing for scripted actions/)
    expect(help).not.toMatch(/or a hand-action approval voids/)
  }, TWO_SPAWNS_BUDGET_MS)

  it('--help lists pending (node usage and run.sh help; #1268)', () => {
    const usage = jsonLine(node(['--help']).stdout).usage
    const help = sh(['--help']).stdout
    for (const text of [usage, help]) expect(text).toMatch(/run\.sh pending --run <run folder>/)
    expect(help).toMatch(/missing \| written-since-dispatch \| stale/)
  }, TWO_SPAWNS_BUDGET_MS)

  it('resume on a folder that is not a run exits 1 with one JSON line', () => {
    const root = mkdtempSync(join(tmpdir(), 'ar-smoke-resume-'))
    const out = sh(['resume', '--run', root])
    expect(out.status).toBe(1)
    expect(out.stdout.trim().split('\n')).toHaveLength(1)
    expect(jsonLine(out.stdout)).toMatchObject({ apiVersion: 'automation-review/v1', exitCode: 1, error: 'NOT_A_RUN' })
    rmSync(root, { recursive: true, force: true })
  })

  it('resume on a run awaiting judgment with no judge output exits 1 OUTPUTS_MISSING and changes nothing', () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-smoke-resume-')))
    const runDir = join(root, 'output', 'automation-review', 'reporteditor', '2026-11-18')
    mkdirSync(join(runDir, 'judgment/in'), { recursive: true })
    const run = JSON.stringify({ apiVersion: 'automation-review/v1', runId: 'reporteditor:2026-11-18', profile: 'reporteditor', state: 'awaiting-judgment', history: [], phases: [], errors: [] })
    writeFileSync(join(runDir, 'run.json'), run)
    writeFileSync(join(runDir, 'judgment/in/A_1_aaaa1111.json'), '{}')
    writeFileSync(join(runDir, 'judgment/manifest.json'), JSON.stringify({ requests: [{ cluster: 'A#1:aaaa1111', input: 'judgment/in/A_1_aaaa1111.json', output: 'judgment/out/A_1_aaaa1111.json' }] }))
    const out = node(['resume', '--run', runDir], { QA_SKILLS_MAIN_ROOT: root })
    expect(out.status).toBe(1)
    expect(out.stdout.trim().split('\n')).toHaveLength(1)
    expect(jsonLine(out.stdout)).toMatchObject({ exitCode: 1, command: 'resume', error: 'OUTPUTS_MISSING', state: 'awaiting-judgment', requests: 1, missing: 1 })
    expect(readFileSync(join(runDir, 'run.json'), 'utf8')).toBe(run)
    rmSync(root, { recursive: true, force: true })
  })

  it('status, list and show are routed: one JSON line each, nothing written on an empty data root', () => {
    const root = mkdtempSync(join(tmpdir(), 'ar-smoke-views-'))
    const status = node(['status'], { QA_SKILLS_MAIN_ROOT: root })
    expect(status.status).toBe(0)
    expect(jsonLine(status.stdout)).toMatchObject({ command: 'status', profiles: ['customapp', 'grid', 'libraryhome', 'reporteditor', 'subscription'].map((profile) => ({ profile, latest: null })) })
    const list = node(['list', '--profile', 'customapp'], { QA_SKILLS_MAIN_ROOT: root })
    expect(jsonLine(list.stdout)).toMatchObject({ command: 'list', profiles: [{ profile: 'customapp', runs: [] }] })
    const show = node(['show', '--case', 'customapp:2026-11-18:wdio-jenkins:Job:TC1'], { QA_SKILLS_MAIN_ROOT: root })
    expect(show.status).toBe(1)
    expect(jsonLine(show.stdout)).toMatchObject({ command: 'show', error: 'CASE_NOT_FOUND' })
    expect(existsSync(join(root, 'output'))).toBe(false)
    rmSync(root, { recursive: true, force: true })
  }, THREE_SPAWNS_BUDGET_MS)

  it('--help lists status, list, show and --self-test (node usage and run.sh help)', () => {
    const usage = jsonLine(node(['--help']).stdout).usage
    const help = sh(['--help']).stdout
    for (const text of [usage, help]) {
      expect(text).toMatch(/run\.sh status \[--profile <id>\]/)
      expect(text).toMatch(/show --case <caseId>/)
      expect(text).toMatch(/--self-test/)
    }
  }, TWO_SPAWNS_BUDGET_MS)

  it('known activate of an unknown id exits 1', () => {
    const root = mkdtempSync(join(tmpdir(), 'ar-smoke-known-'))
    const out = node(['known', 'activate', 'K-0001'], { QA_SKILLS_MAIN_ROOT: root })
    expect(out.status).toBe(1)
    expect(jsonLine(out.stdout)).toMatchObject({ exitCode: 1, error: 'UNKNOWN_ID' })
    rmSync(root, { recursive: true, force: true })
  })
})
