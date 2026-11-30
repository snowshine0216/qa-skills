// Subprocess tests for scripts/verify.mjs and run.sh: start / step / end against a temp data root.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync, execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { NODE_TIMEOUT_MS, BASH_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { buildStageRecord } from '../../../../lib/run-trace/events.mjs'

const SKILL_ROOT = resolve(import.meta.dirname, '..', '..')
const ENTRY = resolve(SKILL_ROOT, 'scripts', 'verify.mjs')
const RUNTIME_KEYS = ['CLAUDE_CODE_SESSION_ID', 'CODEX_THREAD_ID', 'CODEX_SESSION_ID', 'GROK_SESSION_ID', 'QA_SKILLS_MAIN_ROOT']

const cleanEnv = (extra) => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !RUNTIME_KEYS.includes(k))),
  ...extra,
})

const verify = (args, { env, cwd = SKILL_ROOT }) =>
  spawnSync(process.execPath, [ENTRY, ...args], { cwd, env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

const runDirOf = (stdout) => /^RUN_DIR=(.+)$/m.exec(stdout)?.[1]

const readTrace = (runDir) =>
  readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))

let tmp
let env
beforeEach(() => {
  tmp = realpathSync(mkdtempSync(join(tmpdir(), 'defect-verify-')))
  env = cleanEnv({
    QA_SKILLS_MAIN_ROOT: tmp, QA_SKILLS_HOME: join(tmp, 'home'), CLAUDE_CODE_SESSION_ID: 't2-session',
    CLAUDE_PROJECTS_DIR: join(tmp, 'projects'),
  })
})
afterEach(() => {
  rmSync(tmp, { recursive: true, force: true })
})

describe('verify.mjs start / end', () => {
  it('start makes the run folder under the data root, stamps it and prints RUN_DIR', () => {
    const r = verify(['start', 'BCVE-1'], { env })
    expect(r.status).toBe(0)
    const runDir = runDirOf(r.stdout)
    expect(runDir).toMatch(new RegExp(`^${tmp}/output/defect-verify/BCVE-1/\\d{8}T\\d{4}Z-claude$`))
    const stamp = JSON.parse(readFileSync(join(runDir, 'receipts', 'session-claude-t2-session.json'), 'utf8'))
    expect(stamp).toMatchObject({ skill: 'defect-verify', runtime: 'claude', sessionId: 't2-session', endedAt: null })
    expect(stamp.startedAt).toMatch(/Z$/)
  }, 70000)

  it('two starts for one key never share a run folder (same minute gets -2)', () => {
    const first = runDirOf(verify(['start', 'BCVE-1'], { env }).stdout)
    const second = runDirOf(verify(['start', 'BCVE-1'], { env }).stdout)
    expect(second).not.toBe(first)
    expect(second).toMatch(new RegExp(`^${tmp}/output/defect-verify/BCVE-1/\\d{8}T\\d{4}Z-claude(-2)?$`))
  }, 70000)

  it('end rewrites the same stamp with an end time', () => {
    const runDir = runDirOf(verify(['start', 'BCVE-1'], { env }).stdout)
    const r = verify(['end', runDir], { env })
    expect(r.status).toBe(0)
    expect(readdirSync(join(runDir, 'receipts'))).toEqual(['session-claude-t2-session.json'])
    const stamp = JSON.parse(readFileSync(join(runDir, 'receipts', 'session-claude-t2-session.json'), 'utf8'))
    expect(stamp.startedAt).toMatch(/Z$/)
    expect(stamp.endedAt).toMatch(/Z$/)
  }, 70000)

  it('start exits 1 on an invalid key and creates nothing', () => {
    const r = verify(['start', 'bcve-1'], { env })
    expect(r.status).toBe(1)
    expect(existsSync(join(tmp, 'output'))).toBe(false)
  }, 70000)

  it('a failed stamp warns on stderr and still exits 0', () => {
    const r = verify(['start', 'BCVE-1'], { env: { ...env, CLAUDE_CODE_SESSION_ID: 'bad id!' } })
    expect(r.status).toBe(0)
    expect(existsSync(runDirOf(r.stdout))).toBe(true)
    expect(r.stderr).toMatch(/warning/i)
  }, 70000)

  it('end exits 1 for a folder outside output/defect-verify', () => {
    const outside = join(tmp, 'output', 'other', 'BCVE-1')
    mkdirSync(outside, { recursive: true })
    expect(verify(['end', outside], { env }).status).toBe(1)
    expect(verify(['end', join(tmp, 'output', 'defect-verify', 'NOPE-1', 'x')], { env }).status).toBe(1)
  }, 70000)
})

describe('verify.mjs step', () => {
  it('appends open and close records to trace.jsonl', () => {
    const runDir = runDirOf(verify(['start', 'BCVE-1'], { env }).stdout)
    expect(verify(['step', runDir, 'read-ticket', 'open'], { env }).status).toBe(0)
    expect(verify(['step', runDir, 'read-ticket', 'close', '--status', 'skipped', '--note', 'dup'], { env }).status).toBe(0)
    const trace = readTrace(runDir)
    expect(trace.map((t) => [t.stage, t.lifecycle, t.reason])).toEqual([
      ['read-ticket', 'open', null],
      ['read-ticket', 'skip', 'dup'],
    ])
    expect(trace[0].run_id).toBe(runDir.split('/').pop())
  }, 70000)

  it('exits 1 on an unknown step name', () => {
    const runDir = runDirOf(verify(['start', 'BCVE-1'], { env }).stdout)
    expect(verify(['step', runDir, 'coffee', 'open'], { env }).status).toBe(1)
  }, 70000)

  it('an unwritable run folder warns and exits 0', () => {
    const runDir = runDirOf(verify(['start', 'BCVE-1'], { env }).stdout)
    chmodSync(runDir, 0o500)
    try {
      const r = verify(['step', runDir, 'verdict', 'open'], { env })
      expect(r.status).toBe(0)
      expect(r.stderr).toMatch(/warning/i)
    } finally {
      chmodSync(runDir, 0o700)
    }
  }, 70000)
})

describe('verify.mjs report and end write the cost report', () => {
  const T = (hhmmss) => `2026-11-21T${hhmmss}.000Z`
  const stage = (name, lifecycle, hhmmss) =>
    JSON.stringify(buildStageRecord({ runId: 'r', stage: name, attempt: 1, timestamp: T(hhmmss), lifecycle }))
  // Numbers-only lines in the real Claude Code shape.
  const assistant = (hhmmss, mid, output) => JSON.stringify({
    type: 'assistant', timestamp: T(hhmmss), requestId: `req_${mid}`,
    message: { id: `msg_${mid}`, model: 'claude-opus-5-5', usage: { input_tokens: 2, output_tokens: output, cache_read_input_tokens: 1000, cache_creation_input_tokens: 100 } },
  })
  const user = (text) => JSON.stringify({ type: 'user', message: { role: 'user', content: text } })
  const write = (path, lines) => {
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, lines.join('\n') + '\n')
  }
  const makeRun = (runtime, sessionId) => {
    const runDir = join(tmp, 'output', 'defect-verify', 'BCVE-7', `20261121T1000Z-${runtime}`)
    write(join(runDir, 'receipts', `session-${runtime}-${sessionId}.json`), [JSON.stringify({ schema: 1, runtime, sessionId, startedAt: '2026-11-21T10:00:00Z', endedAt: '2026-11-21T10:05:00Z' })])
    write(join(runDir, 'trace.jsonl'), [
      stage('read-ticket', 'open', '10:00:00'), stage('read-ticket', 'close', '10:01:00'),
      stage('verdict', 'open', '10:02:00'), stage('verdict', 'close', '10:04:00'),
    ])
    return runDir
  }

  it('report attributes main and subagent tokens to steps and writes both files', () => {
    const runDir = makeRun('claude', 'sess-7')
    const proj = join(tmp, 'projects', '-repo')
    write(join(proj, 'sess-7.jsonl'), [user('SECRET PROMPT'), assistant('10:00:30', 'a', 853), assistant('10:00:31', 'a', 853)])
    write(join(proj, 'sess-7', 'subagents', 'agent-1.jsonl'), [user('SECRET TASK'), assistant('10:03:00', 'b', 40)])
    const r = verify(['report', runDir, '--json'], { env })
    expect(r.status).toBe(0)
    const report = JSON.parse(r.stdout)
    expect(report.steps.map((s) => [s.name, s.status, s.tokens.output])).toEqual([['read-ticket', 'ok', 853], ['verdict', 'ok', 40]])
    expect(report.totals.tokens).toEqual({ input: 4, output: 893, cacheRead: 2000, cacheCreation: 200 })
    expect(report.totals.usd).toBeGreaterThan(0)
    expect(report.meta).toMatchObject({ key: 'BCVE-7', runtime: 'claude', sessionId: 'sess-7', rateAsOf: '2026-11-22' })
    expect(JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))).toEqual(report)
    const md = readFileSync(join(runDir, 'cost_report.md'), 'utf8')
    expect(md).toMatch(/\| read-ticket \| ok \| 1m 0s \|/)
    expect(md + r.stdout).not.toContain('SECRET')
  }, 70000)

  it('report for a codex session with no rollout says not measured, never 0', () => {
    const runDir = makeRun('codex', 'thread-7')
    const r = verify(['report', runDir], { env: { ...env, CODEX_HOME: join(tmp, 'no-codex') } })
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('not measured: no Codex rollout found for session thread-7')
    const report = JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.totals).toMatchObject({ tokens: null, usd: null })
  }, 70000)

  it('report exits 1 for a folder that is not a run folder', () => {
    const keyOnly = join(tmp, 'output', 'defect-verify', 'BCVE-7')
    mkdirSync(keyOnly, { recursive: true })
    expect(verify(['report', keyOnly], { env }).status).toBe(1)
  }, 70000)

  it('end closes an open step as failed and writes the report with a totals line', () => {
    const runDir = runDirOf(verify(['start', 'BCVE-1'], { env }).stdout)
    verify(['step', runDir, 'read-ticket', 'open'], { env })
    const r = verify(['end', runDir], { env })
    expect(r.status).toBe(0)
    expect(readTrace(runDir).map((t) => [t.stage, t.lifecycle, t.reason])).toEqual([
      ['read-ticket', 'open', null],
      ['read-ticket', 'fail', 'not closed'],
    ])
    expect(r.stdout).toMatch(/^cost: wall .*tokens not measured: no Claude session log found for session t2-session\n$/)
    expect(JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8')).steps[0]).toMatchObject({ name: 'read-ticket', status: 'failed' })
    expect(existsSync(join(runDir, 'cost_report.md'))).toBe(true)
  }, 70000)
})

describe('verify.mjs start without the override', () => {
  it('from inside a .claude/worktrees checkout, writes under the primary checkout', () => {
    const main = join(tmp, 'main')
    mkdirSync(main)
    const git = (args, cwd = main) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, stdio: 'ignore', timeout: SMALL_BINARY_TIMEOUT_MS })
    git(['init', '-q'])
    git(['commit', '-q', '--allow-empty', '-m', 'init'])
    git(['worktree', 'add', '-q', '-b', 'wt', join(main, '.claude', 'worktrees', 'wt')])
    const wt = join(main, '.claude', 'worktrees', 'wt')
    const noOverride = cleanEnv({ QA_SKILLS_HOME: join(tmp, 'home'), CLAUDE_CODE_SESSION_ID: 't2-session' })

    const r = verify(['start', 'BCVE-2'], { env: noOverride, cwd: wt })
    expect(r.status).toBe(0)
    const runDir = runDirOf(r.stdout)
    expect(runDir.startsWith(`${main}/output/defect-verify/BCVE-2/`)).toBe(true)
    expect(existsSync(join(wt, 'output'))).toBe(false)
  }, 70000)
})

// B1: jira-run.sh execs `jira`, so a stub `jira` first on PATH stands in for it. Fake Jira settings in the child
// env stop jira-env.sh reading any .env, and QA_SKILLS_MAIN_ROOT/QA_SKILLS_HOME point loadDotenv at the temp dir.
describe('verify.mjs apply against a stub jira', () => {
  const stubEnv = (body, extra = {}) => {
    const bin = join(tmp, 'bin')
    mkdirSync(bin, { recursive: true })
    writeFileSync(join(bin, 'jira'), `#!/usr/bin/env bash\necho "$*" >> "${join(tmp, 'jira.log')}"\n${body}\n`, { mode: 0o755 })
    const noJira = Object.fromEntries(Object.entries(env).filter(([k]) => !k.startsWith('JIRA_')))
    return {
      ...noJira,
      PATH: `${bin}:${process.env.PATH}`,
      JIRA_BASE_URL: 'https://jira.example.invalid',
      JIRA_API_TOKEN: 'fake-token',
      JIRA_EMAIL: 'fake@example.invalid',
      ...extra,
    }
  }

  it('--confirmed finishes when jira reads stdin until EOF (stdin is closed, not left open)', () => {
    const r = verify(['apply', 'BCVE-9', '--verdict', 'blocked', '--confirmed'], {
      env: stubEnv('cat >/dev/null; exit 0', { DEFECT_VERIFY_JIRA_TIMEOUT_MS: '8000' }),
    })
    expect(r.stderr).not.toMatch(/timed out/)
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('Applied:')
    expect(readFileSync(join(tmp, 'jira.log'), 'utf8')).toBe('issue edit BCVE-9 --label ai-verify-blocked --no-input\n')
  }, 70000)

  it('a jira command that outlives DEFECT_VERIFY_JIRA_TIMEOUT_MS is killed and apply exits 3', () => {
    const r = verify(['apply', 'BCVE-9', '--verdict', 'failed', '--confirmed'], {
      env: stubEnv('exec sleep 30', { DEFECT_VERIFY_JIRA_TIMEOUT_MS: '500' }),
    })
    expect(r.status).toBe(3)
    expect(r.stderr).toMatch(/timed out after 500 ms/)
  }, 70000)
})

describe('run.sh', () => {
  const runSh = (args, opts = {}) =>
    spawnSync('bash', [resolve(SKILL_ROOT, 'scripts', 'run.sh'), ...args], { encoding: 'utf8', timeout: BASH_TIMEOUT_MS, ...opts })

  it('--help lists start, step, end and report', () => {
    const r = runSh(['--help'])
    expect(r.status).toBe(0)
    for (const verb of [/start\s+<KEY>/, /step\s+<RUN_DIR>/, /end\s+<RUN_DIR>/, /report\s+<RUN_DIR> \[--json\]/, /--run-dir/]) expect(r.stdout).toMatch(verb)
  }, 70000)

  it('--help documents exit 2 for a migrate conflict or copy error', () => {
    const r = runSh(['--help'])
    expect(r.stdout).toMatch(/Exit: 0 ok, 1 usage\/config, 2 migrate conflict or copy error, 3 Jira failure/)
  }, 70000)

  it('report is wired through to verify.mjs', () => {
    const r = runSh(['report', join(tmp, 'not-a-run')], { env })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/report needs an existing RUN_DIR/)
  }, 70000)

  it('migrate is wired through and dry-runs by default (writes nothing)', () => {
    const run = join(tmp, 'output', 'rtt-verify', 'BCVE-9', '20261119T0107Z-claude')
    mkdirSync(run, { recursive: true })
    writeFileSync(join(run, 'results.md'), '# BCVE-9: Pass\n')
    const r = runSh(['migrate'], { env: { ...env, HOME: join(tmp, 'home') } })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/DRY RUN/)
    expect(r.stdout).toMatch(/would-move\s+main\/BCVE-9\/20261119T0107Z-claude/)
    expect(existsSync(join(run, 'results.md'))).toBe(true)
    expect(existsSync(join(tmp, 'output', 'defect-verify'))).toBe(false)
  }, 70000)

  it('start is wired through to verify.mjs', () => {
    const r = runSh(['start', 'BCVE-3'], { env })
    expect(r.status).toBe(0)
    expect(runDirOf(r.stdout)).toMatch(new RegExp(`^${tmp}/output/defect-verify/BCVE-3/`))
  }, 70000)
})
