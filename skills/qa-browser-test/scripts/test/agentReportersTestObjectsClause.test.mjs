import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, '..', '..', '..', '..')
const agentPaths = (name) => [
  resolve(REPO_ROOT, '.claude', 'agents', `${name}.agent.md`),
  resolve(REPO_ROOT, '.github', 'agents', `${name}.agent.md`),
]
const TEMPLATE_PATH = resolve(REPO_ROOT, 'skills', 'qa-browser-test', 'templates', 'reverification_report.md')

// S5.2 (qbt-test-objects-row/v1): the final_report prompt embeds a pre-rendered
// `## Test objects` table and the reverification sidecar gains top-level `test_objects[]`
// plus bindings-resolved `uses[]`. The two tracked agent definitions are the consumer
// contracts for those producers and are updated in the same work item (readiness review
// CI-4); this pins the exact clauses in both .md copies — the pattern of
// agentRunSummarizerScopeClause.test.mjs — and that the generated .codex profiles are fresh.
const SUMMARIZER_CLAUSE = '`## Test objects` — copied verbatim from the prompt when present (omit when the prompt has no such table)'
const REPRO_SHAPE_CLAUSE = 'test_objects: [ { unit_id, alias, role, title, object_id, folder_path, open_url, source } ]'
const REPRO_OBJECT_RULE = '**Object under test:** for each `uses` entry → `<alias>` (<role>, <source>) → type `<object_type>`, id `<object_id>`, at `<folder_path>`; unresolved entries as plain names; never invent an id or URL'
const REPRO_SECTION_HEADING = '`## Test objects (all scenarios)`'
const REPRO_TABLE_HEADER = '| Scenario | Alias | Role | Title | Object id | Folder | Open |'
const OPEN_URL_RULE = 'Open = `[open](<open_url>)` when non-null, `—` only when null'

describe('qa-run-summarizer / qa-repro-reporter — Test objects awareness', () => {
  const [summarizerClaude, summarizerGithub] = agentPaths('qa-run-summarizer').map((p) => readFileSync(p, 'utf8'))
  const [reproClaude, reproGithub] = agentPaths('qa-repro-reporter').map((p) => readFileSync(p, 'utf8'))

  it('both agent definitions mirror byte-identically between .claude/agents and .github/agents', () => {
    expect(summarizerClaude).toBe(summarizerGithub)
    expect(reproClaude).toBe(reproGithub)
  })

  it('the summarizer names the Test objects section and the repro reporter documents test_objects[] and the live open-URL rule (`[open](url)` when non-null, `—` when null) in both tracked copies', () => {
    for (const md of [summarizerClaude, summarizerGithub]) {
      expect(md).toContain(SUMMARIZER_CLAUSE)
      expect(md.indexOf(SUMMARIZER_CLAUSE)).toBeGreaterThan(md.indexOf('`## Per-Scenario Detail`'))
    }
    for (const md of [reproClaude, reproGithub]) {
      expect(md).toContain(REPRO_SHAPE_CLAUSE)
      expect(md).toContain(REPRO_OBJECT_RULE)
      expect(md).toContain(REPRO_SECTION_HEADING)
      expect(md).toContain(REPRO_TABLE_HEADER)
      expect(md).toContain(OPEN_URL_RULE)
      expect(md).not.toContain('for each resolved `uses` entry → `<name>` → type `<object_type>`, id `<object_id>`, at `<target_location>`')
    }
  })

  it('the reverification template carries the same section spec and Object-under-test rule', () => {
    const template = readFileSync(TEMPLATE_PATH, 'utf8')
    expect(template).toContain('## Test objects (all scenarios)')
    expect(template).toContain(REPRO_TABLE_HEADER)
    expect(template).toContain(OPEN_URL_RULE)
    expect(template).toContain(REPRO_OBJECT_RULE)
  })

  it('the generated .codex/agents profiles are not stale (generate-codex-agents.mjs --check exits 0)', () => {
    const result = spawnSync(process.execPath, ['scripts/generate-codex-agents.mjs', '--check'], {
      cwd: REPO_ROOT, encoding: 'utf8', timeout: 30000,
    })
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
  })
})
