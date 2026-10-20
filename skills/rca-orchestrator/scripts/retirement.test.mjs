// T13-09 (ADR-0047): rca-orchestrator is retired. Its publish phase overwrote the
// Jira description and tagged managers in a comment, with no owner review in
// between. These tests pin that no path through this skill can write to Jira:
// phase 4 refuses with RETIRED before it reads any state, run.sh stops there, and
// the publish module and the flag that steered it are gone.

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient, describeSpawn } from '../../../test-support/spawnResilient.mjs'

const SCRIPTS_DIR = dirname(fileURLToPath(import.meta.url))
const SKILL_DIR = dirname(SCRIPTS_DIR)
const RUN_DATE = '2026-10-20'
const ISSUE_KEY = 'SYN-1'
const SPAWN_TIMEOUT_MS = 10_000
const ONE_SPAWN_BUDGET = { timeout: 30_000 }
const RETIRED_LINE = /^RETIRED: /m

let sandbox

const sandboxPath = (...parts) => join(sandbox, ...parts)
const runDir = () => sandboxPath('output', 'rca-orchestrator', RUN_DATE)
const recordedCalls = () => (existsSync(sandboxPath('calls.log')) ? readFileSync(sandboxPath('calls.log'), 'utf8') : '')

// Stand-ins for every binary the publish and notify paths reach for. Each one
// records that it was called and prints `stdout` when one is given for it.
const installRecordingStubs = (stdout = {}) => {
  const bin = sandboxPath('bin')
  mkdirSync(bin)
  for (const name of ['node', 'curl']) {
    const stub = join(bin, name)
    const print = stdout[name] === undefined ? '' : `printf '%s\\n' '${stdout[name]}'\n`
    writeFileSync(stub, `#!/bin/sh\necho "${name} $*" >> "${sandboxPath('calls.log')}"\n${print}exit 0\n`)
    chmodSync(stub, 0o755)
  }
  return bin
}

const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)

// A run whose phases 0-3 are done and whose one issue has a generated RCA: the
// exact state in which the old phase 4 published.
const seedRunReadyToPublish = () => {
  mkdirSync(join(runDir(), 'rca'), { recursive: true })
  mkdirSync(join(runDir(), 'rca-input'), { recursive: true })
  writeJson(join(runDir(), 'manifest.json'), { run_date: RUN_DATE, total_issues: 1, issues: [{ issue_key: ISSUE_KEY, issue_summary: 'Synthetic' }] })
  const completed = { status: 'completed' }
  writeJson(join(runDir(), 'task.json'), {
    run_key: RUN_DATE,
    overall_status: 'in_progress',
    current_phase: 'generate_rcas',
    created_at: '2026-10-20T00:00:00Z',
    updated_at: '2026-10-20T00:00:00Z',
    phases: { check_resume: completed, fetch_candidates: completed, fetch_issues: completed, generate_rcas: completed },
    items: { [ISSUE_KEY]: { status: 'generated' } },
  })
  writeJson(join(runDir(), 'run.json'), {
    data_fetched_at: null, output_generated_at: null, jira_published_at: null, notification_pending: null,
    updated_at: '2026-10-20T00:00:00Z', subtask_timestamps: {}, spawn_sessions: {}, jira_publish: {}, last_error: null,
  })
  writeFileSync(join(runDir(), 'rca', `${ISSUE_KEY}.md`), '# RCA\n\n## 1. Incident Summary\n\nSynthetic.\n')
}

// A run whose phases 0-2 are done and whose one issue has its RCA input but no
// RCA yet: phase 3 still has to hand the generation to the rca-writer agent.
const seedRunAwaitingGeneration = () => {
  mkdirSync(join(runDir(), 'rca-input'), { recursive: true })
  writeJson(join(runDir(), 'manifest.json'), { run_date: RUN_DATE, total_issues: 1, issues: [{ issue_key: ISSUE_KEY, issue_summary: 'Synthetic' }] })
  const completed = { status: 'completed' }
  writeJson(join(runDir(), 'task.json'), {
    run_key: RUN_DATE,
    overall_status: 'in_progress',
    current_phase: 'fetch_issues',
    created_at: '2026-10-20T00:00:00Z',
    updated_at: '2026-10-20T00:00:00Z',
    phases: { check_resume: completed, fetch_candidates: completed, fetch_issues: completed },
    items: { [ISSUE_KEY]: { status: 'fetched' } },
  })
  writeJson(join(runDir(), 'rca-input', `${ISSUE_KEY}.json`), { issue_key: ISSUE_KEY })
}

const runScript = (script, args = [], stubStdout = {}) => {
  const result = spawnResilient('bash', [join(SCRIPTS_DIR, script), ...args], {
    cwd: sandbox,
    encoding: 'utf8',
    timeout: SPAWN_TIMEOUT_MS,
    env: {
      PATH: `${installRecordingStubs(stubStdout)}:/usr/bin:/bin:/usr/sbin:/sbin`,
      HOME: sandbox,
      QA_SKILLS_MAIN_ROOT: sandbox,
      RCA_ORCHESTRATOR_TZ: 'Asia/Shanghai',
    },
  })
  return { ...result, output: `${result.stdout ?? ''}${result.stderr ?? ''}` }
}

const filesUnder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name)
  return entry.isDirectory() ? filesUnder(path) : [path]
})

beforeEach(() => { sandbox = mkdtempSync(join(tmpdir(), 'rca-orchestrator-retired-')) })
afterEach(() => { rmSync(sandbox, { recursive: true, force: true }) })

describe('phase 4 (publish to Jira) is retired', () => {
  it('exits 1 with RETIRED and names ADR-0047 and the RCA bot', ONE_SPAWN_BUDGET, () => {
    seedRunReadyToPublish()
    const result = runScript('phase4_publish_jira.sh', [RUN_DATE])

    expect(result.status, describeSpawn(result)).toBe(1)
    expect(result.stderr).toMatch(RETIRED_LINE)
    expect(result.stderr).toMatch(/ADR-0047/)
    expect(result.stderr).toMatch(/RCA bot/)
  })

  it('calls nothing and leaves the run state untouched, even for a run ready to publish', ONE_SPAWN_BUDGET, () => {
    seedRunReadyToPublish()
    const before = ['task.json', 'run.json'].map((name) => readFileSync(join(runDir(), name), 'utf8'))

    runScript('phase4_publish_jira.sh', [RUN_DATE])

    expect(recordedCalls()).toBe('')
    expect(['task.json', 'run.json'].map((name) => readFileSync(join(runDir(), name), 'utf8'))).toEqual(before)
  })

  it('refuses without a run date or any run directory, creating nothing', ONE_SPAWN_BUDGET, () => {
    const result = runScript('phase4_publish_jira.sh')

    expect(result.status, describeSpawn(result)).toBe(1)
    expect(result.stderr).toMatch(RETIRED_LINE)
    expect(existsSync(sandboxPath('output'))).toBe(false)
  })
})

describe('run.sh stops at phase 4', () => {
  it('exits 1 with RETIRED and never reaches phase 5 or Feishu', ONE_SPAWN_BUDGET, () => {
    seedRunReadyToPublish()
    const result = runScript('run.sh', [RUN_DATE])

    expect(result.status, describeSpawn(result)).toBe(1)
    expect(result.output).toMatch(RETIRED_LINE)
    expect(existsSync(join(runDir(), 'summary.md'))).toBe(false)
    expect(recordedCalls()).toBe('')
  })

  // SKILL loop step 1: a run that hands RCA generation to the agent ends at the
  // SPAWN_MANIFEST with exit 0, before phase 4 can stop it with RETIRED.
  it('exits 0 at the phase 3 SPAWN_MANIFEST without reaching phase 4', ONE_SPAWN_BUDGET, () => {
    seedRunAwaitingGeneration()
    const manifestLine = `SPAWN_MANIFEST: ${runDir()}/spawn-manifest.json`
    const result = runScript('run.sh', [RUN_DATE], { node: manifestLine })

    expect(result.status, describeSpawn(result)).toBe(0)
    expect(result.stdout.split('\n')).toContain(manifestLine)
    expect(result.output).not.toMatch(RETIRED_LINE)
    expect(recordedCalls()).toMatch(/^node \S*generate-rcas\.mjs /)
    expect(recordedCalls().trim().split('\n')).toHaveLength(1)
  })

  it('no longer accepts --dry-run, the flag that steered phases 4-5', ONE_SPAWN_BUDGET, () => {
    const result = runScript('run.sh', [RUN_DATE, '--dry-run'])

    expect(result.status, describeSpawn(result)).toBe(1)
    expect(result.stderr).toMatch(/Unknown option: --dry-run/)
    expect(existsSync(sandboxPath('output'))).toBe(false)
  })

  it('--help drops --dry-run and says phase 4 is retired', ONE_SPAWN_BUDGET, () => {
    const result = runScript('run.sh', ['--help'])

    expect(result.status, describeSpawn(result)).toBe(0)
    expect(result.stdout).toMatch(/^Usage: /m)
    expect(result.stdout).not.toMatch(/--dry-run/)
    expect(result.stdout).toMatch(/[Pp]hase 4 .*RETIRED/)
  })
})

// The skill's own sources (shell and modules, tests excluded).
const skillSources = () => filesUnder(SCRIPTS_DIR)
  .filter((path) => /\.(mjs|sh)$/.test(path) && !path.endsWith('.test.mjs'))
  .map((path) => ({ path, text: readFileSync(path, 'utf8') }))

// Allowlist, not denylist: the one Jira tool the skill may run is jira-run.sh, and only `issue view`.
const JIRA_CLI_SCRIPT = /(?:JIRA_CLI_SCRIPTS\}?|jira-cli\/scripts)\/([\w.-]+)/g
const JIRA_RUN = /jira-run\.sh["']?([^\n]*)/g
const JIRA_MODULE = /(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\s*\(\s*)['"][^'"]*jira[^'"]*['"]|^\s*(?:source|\.)\s+\S*jira/im
const JIRA_CLIENT = /\bjira(?:Request|Client|Api)\b|createJiraClient/i
const HTTP_WRITE = /['"](?:PUT|POST|PATCH|DELETE)['"]|(?:-X|--request)\s*['"]?(?:PUT|POST|PATCH|DELETE)\b/
const JIRA_REST_PATH = /\/rest\/(?:api|agile)\//

describe('no path can overwrite a Jira description', () => {
  it('the publish module is removed', () => {
    expect(existsSync(join(SCRIPTS_DIR, 'lib', 'publish-jira.mjs'))).toBe(false)
  })

  it('no script refers to the publish module or its state', () => {
    const sources = skillSources()
    expect(sources.length).toBeGreaterThan(0)
    for (const { path, text } of sources) {
      expect(text, path).not.toMatch(/publish-jira/)
      expect(text, path).not.toMatch(/OWNER_MANAGER_MAPPING|set_jira_publish_result/)
    }
  })

  it('runs no jira-cli script but jira-run.sh, and jira-run.sh only as `issue view`', () => {
    const scripts = skillSources().flatMap(({ text }) => [...text.matchAll(JIRA_CLI_SCRIPT)].map((match) => match[1]))
    const runs = skillSources().flatMap(({ text }) => [...text.matchAll(JIRA_RUN)].map((match) => match[1].trim()))

    expect(new Set(scripts)).toEqual(new Set(['jira-run.sh']))
    expect(runs.length).toBeGreaterThan(0)
    for (const args of runs) expect(args).toMatch(/^issue view\b/)
  })

  it('imports or sources no Jira client and sends no HTTP write or Jira REST call', () => {
    for (const { path, text } of skillSources()) {
      expect(text, path).not.toMatch(JIRA_MODULE)
      expect(text, path).not.toMatch(JIRA_CLIENT)
      expect(text, path).not.toMatch(HTTP_WRITE)
      expect(text, path).not.toMatch(JIRA_REST_PATH)
    }
  })
})

// R3 keep/drop decisions (owner-approved 11:02 UTC+8).
describe('R3 keeps the config and phase 5 but drops Feishu from SKILL', () => {
  it('SKILL.md names no Feishu variable', () => expect(readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8')).not.toMatch(/FEISHU_/))
  it('config/owner-manager-mapping.json is kept', () => expect(existsSync(join(SKILL_DIR, 'config', 'owner-manager-mapping.json'))).toBe(true))
  it('phase5_finalize.sh is kept', () => expect(existsSync(join(SCRIPTS_DIR, 'phase5_finalize.sh'))).toBe(true))
})

describe('SKILL.md marks the skill deprecated', () => {
  const skill = () => readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8')
  const frontmatter = () => skill().split(/^---$/m)[1]

  it('says DEPRECATED in the frontmatter description', () => {
    expect(frontmatter()).toMatch(/^description: DEPRECATED\b/m)
    expect(frontmatter()).toMatch(/^disable-model-invocation: true$/m)
  })

  it('opens the body with a notice pointing to the RCA bot and ADR-0047', () => {
    const body = skill().split(/^---$/m).slice(2).join('---')
    const notice = body.slice(0, body.indexOf('## Preamble'))
    expect(notice).toMatch(/DEPRECATED/)
    expect(notice).toMatch(/RCA bot/)
    expect(notice).toMatch(/ADR-0047/)
    expect(notice).toMatch(/comment/)
  })

  it('documents phase 4 as RETIRED and drops --dry-run and manager tagging', () => {
    const text = skill()
    expect(text).toMatch(/\| 4 \| `phase4_publish_jira\.sh` \| .*RETIRED/)
    expect(text).not.toMatch(/\| `--dry-run` \|/)
    expect(text).not.toMatch(/run\.sh \[YYYY-MM-DD\][^\n]*--dry-run/)
    expect(text).not.toMatch(/Update Jira description/i)
    expect(text).not.toMatch(/Manager Tagging/)
    expect(text).not.toMatch(/publish to Jira, notify Feishu|publish results to Jira/)
  })
})
