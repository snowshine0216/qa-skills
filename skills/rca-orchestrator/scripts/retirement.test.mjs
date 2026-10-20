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
// records that it was called; none of them may be.
const installRecordingStubs = () => {
  const bin = sandboxPath('bin')
  mkdirSync(bin)
  for (const name of ['node', 'curl']) {
    const stub = join(bin, name)
    writeFileSync(stub, `#!/bin/sh\necho "${name} $*" >> "${sandboxPath('calls.log')}"\nexit 0\n`)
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
    dry_run: false, updated_at: '2026-10-20T00:00:00Z', subtask_timestamps: {}, spawn_sessions: {}, jira_publish: {}, last_error: null,
  })
  writeFileSync(join(runDir(), 'rca', `${ISSUE_KEY}.md`), '# RCA\n\n## 1. Incident Summary\n\nSynthetic.\n')
}

const runScript = (script, args = []) => {
  const result = spawnResilient('bash', [join(SCRIPTS_DIR, script), ...args], {
    cwd: sandbox,
    encoding: 'utf8',
    timeout: SPAWN_TIMEOUT_MS,
    env: {
      PATH: `${installRecordingStubs()}:/usr/bin:/bin:/usr/sbin:/sbin`,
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
  it('exits non-zero with RETIRED and names ADR-0047 and the RCA bot', ONE_SPAWN_BUDGET, () => {
    seedRunReadyToPublish()
    const result = runScript('phase4_publish_jira.sh', [RUN_DATE])

    expect(result.status, describeSpawn(result)).not.toBe(0)
    expect(result.status, describeSpawn(result)).not.toBeNull()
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

    expect(result.status, describeSpawn(result)).not.toBe(0)
    expect(result.stderr).toMatch(RETIRED_LINE)
    expect(existsSync(sandboxPath('output'))).toBe(false)
  })
})

describe('run.sh stops at phase 4', () => {
  it('exits non-zero with RETIRED and never reaches phase 5 or Feishu', ONE_SPAWN_BUDGET, () => {
    seedRunReadyToPublish()
    const result = runScript('run.sh', [RUN_DATE])

    expect(result.status, describeSpawn(result)).not.toBe(0)
    expect(result.status, describeSpawn(result)).not.toBeNull()
    expect(result.output).toMatch(RETIRED_LINE)
    expect(existsSync(join(runDir(), 'summary.md'))).toBe(false)
    expect(recordedCalls()).toBe('')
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

describe('no path can overwrite a Jira description', () => {
  it('the publish module is removed', () => {
    expect(existsSync(join(SCRIPTS_DIR, 'lib', 'publish-jira.mjs'))).toBe(false)
  })

  it('no script refers to the publish module or writes a Jira issue', () => {
    const sources = filesUnder(SCRIPTS_DIR)
      .filter((path) => /\.(mjs|sh)$/.test(path) && !path.endsWith('.test.mjs'))
      .map((path) => ({ path, text: readFileSync(path, 'utf8') }))

    expect(sources.length).toBeGreaterThan(0)
    for (const { path, text } of sources) {
      expect(text, path).not.toMatch(/publish-jira/)
      expect(text, path).not.toMatch(/['"](PUT|POST)['"]\s*,\s*[`'"]\/rest\/api\/\d\/issue/)
      expect(text, path).not.toMatch(/OWNER_MANAGER_MAPPING|set_jira_publish_result/)
    }
  })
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
