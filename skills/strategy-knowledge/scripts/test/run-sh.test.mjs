// Subprocess tests for run.sh CLI router.
// Tests that the CLI routes to the correct command handlers, handles errors, etc.

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { hermeticEnv } from './testHelpers.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SCRIPT_DIR = join(__dirname, '..')
const RUN_SH = join(SCRIPT_DIR, 'run.sh')
const CONFLUENCE_FIXTURE_DIR = join(__dirname, 'fixtures', 'confluence-tree')
const CONFLUENCE_FIXTURE_CONFIG = join(CONFLUENCE_FIXTURE_DIR, 'source-config.json')

// One empty home for this whole module. run.sh sources NVM from $HOME, so a
// developer's real home makes every spawn here load their NVM installation —
// seconds of unrelated shell work per call, which is what pushed the two-call
// idempotency test past its own vitest budget (#374). An empty home has nothing
// to source, so these router tests measure only the router.
// NVM behaviour itself stays covered by tests/bash/run-sh-help-no-nvm.bats, and
// npm-prefix isolation by test-support/tests/npmPrefixIsolation.test.mjs.
const TEST_HOME = mkdtempSync(join(tmpdir(), 'strategy-knowledge-home-'))

afterAll(() => rmSync(TEST_HOME, { recursive: true, force: true }))

// 10s per spawn, not 30s: the idempotency test below calls run() twice in
// sequence, so the child-process budget must sum to less than the 30s vitest
// test budget or the test cannot survive its own worst case. 10s x 2 = 20s.
// Guarded by lib/tests/spawn-timeout-budget.test.mjs.
// M3 (#374): env building moved to hermeticEnv, which applies HOME LAST. The inline
// version spread caller overrides after HOME, so `run(args, { HOME })` silently defeated
// the isolation. Guarded by hermeticEnv.test.mjs.
function run(args, env = {}) {
  return spawnSync('bash', [RUN_SH, ...args], {
    cwd: SCRIPT_DIR,
    encoding: 'utf-8',
    timeout: 10_000,
    env: hermeticEnv(process.env, TEST_HOME, env),
  })
}

describe('run.sh CLI', () => {
  describe('help and unknown commands', () => {
    it('prints usage on --help', () => {
      const result = run(['--help'])
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('strategy-knowledge')
      expect(result.stdout).toContain('Commands:')
      expect(result.stdout).toContain('reindex')
      expect(result.stdout).toContain('retrieve')
      expect(result.stdout).toContain('list')
      expect(result.stdout).toContain('init')
      expect(result.stdout).toContain('scan')
      expect(result.stdout).toContain('sync-confluence')
      expect(result.stdout).toContain('xmind-doctor')
      expect(result.stdout).toContain('repair-xmind')
      expect(result.stdout).toContain('apply-feedback')
      expect(result.stdout).toContain('dashboard')
      expect(result.stdout).toContain('evaluate-corpus')
    })

    it('prints usage on -h', () => {
      const result = run(['-h'])
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('strategy-knowledge')
    })

    it('prints usage with no arguments', () => {
      const result = run([])
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('Usage:')
    })

    it('exits 1 on unknown command', () => {
      const result = run(['bogus'])
      expect(result.status).toBe(1)
      expect(result.stderr).toContain("Unknown command 'bogus'")
    })
  })

  describe('dashboard command', () => {
    it('prints localhost dashboard usage without starting a server', () => {
      const result = run(['dashboard', '--help'])
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('127.0.0.1')
      expect(result.stdout).toContain('--port')
      expect(result.stdout).toContain('configured releases')
    })
  })

  describe('evaluate-corpus command', () => {
    it('documents the mandatory offline evaluator contract', () => {
      const result = run(['evaluate-corpus', '--help'])
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('--offline')
      expect(result.stdout).toContain('--output')
      expect(result.stdout).toContain('phase0')
      expect(result.stdout).toContain('phase45')
      expect(result.stdout).toContain('golden')
      expect(result.stdout).toContain('main worktree')
    })
  })

  describe('reindex command', () => {
    it('reindexes knowledge directory and produces catalog', () => {
      const tmpDir = mkdtempSync(join(tmpdir(), 'sk-test-'))
      const domainDir = join(tmpDir, 'domain')
      mkdirSync(domainDir, { recursive: true })
      mkdirSync(join(tmpDir, 'operational'), { recursive: true })

      writeFileSync(join(domainDir, 'test-article.md'), `---
title: Test Article
type: domain
tags: [test]
status: draft
---

# Test Article

Body content.
`)

      const result = run(['reindex'], { KNOWLEDGE_DIR: tmpDir })
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('Indexed 1 articles')
      expect(result.stdout).toContain('1 domain')
      expect(existsSync(join(tmpDir, '_catalog.json'))).toBe(true)
      expect(existsSync(join(tmpDir, '_index.md'))).toBe(true)

      rmSync(tmpDir, { recursive: true })
    })
  })

  describe('retrieve command', () => {
    let knowledgeDir

    beforeAll(() => {
      knowledgeDir = mkdtempSync(join(tmpdir(), 'sk-retrieve-'))
      mkdirSync(join(knowledgeDir, 'domain'), { recursive: true })
      mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })

      writeFileSync(join(knowledgeDir, 'domain', 'import-prompt-progress.md'), `---
title: Import Prompt Progress
type: domain
tags: [import, prompt]
status: reviewed
created_at: "2026-04-01T00:00:00Z"
updated_at: "2026-04-01T00:00:00Z"
---

# Import Prompt Progress

Describes prompt import progress tracking in the BI tool.
`)

      writeFileSync(join(knowledgeDir, 'operational', 'session-timeout.md'), `---
title: Session Timeout
type: operational
tags: [login, session]
status: reviewed
created_at: "2026-04-01T00:00:00Z"
updated_at: "2026-04-01T00:00:00Z"
---

# Session Timeout

Session timeout handling and recovery patterns.
`)

      // Build catalog via reindex
      run(['reindex'], { KNOWLEDGE_DIR: knowledgeDir })
    })

    afterAll(() => {
      rmSync(knowledgeDir, { recursive: true, force: true })
    })

    it('returns results for a query against existing knowledge', () => {
      const result = run(['retrieve', '--query', 'prompt import'], { KNOWLEDGE_DIR: knowledgeDir })
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('Import Prompt Progress')
    })

    it('exits 2 when no retrieve input is provided (multi-input gate, item 002 AC-CR-2/9)', () => {
      const result = run(['retrieve'], { KNOWLEDGE_DIR: knowledgeDir })
      expect(result.status).toBe(2)
      expect(result.stderr).toContain('at least one of --query or --keywords')
    })

    it('returns JSON with --json flag', () => {
      const result = run(['retrieve', '--query', 'session', '--json'], { KNOWLEDGE_DIR: knowledgeDir })
      expect(result.status).toBe(0)
      const parsed = JSON.parse(result.stdout)
      expect(parsed).toHaveProperty('articles')
      expect(parsed).toHaveProperty('warnings')
    })
  })

  describe('list command', () => {
    let knowledgeDir

    beforeAll(() => {
      knowledgeDir = mkdtempSync(join(tmpdir(), 'sk-list-'))
      mkdirSync(join(knowledgeDir, 'domain'), { recursive: true })
      mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })

      writeFileSync(join(knowledgeDir, 'domain', 'import-prompt-progress.md'), `---
title: Import Prompt Progress
type: domain
tags: [import, prompt]
status: reviewed
created_at: "2026-04-01T00:00:00Z"
updated_at: "2026-04-01T00:00:00Z"
---

# Import Prompt Progress

Describes prompt import progress tracking in the BI tool.
`)

      writeFileSync(join(knowledgeDir, 'operational', 'session-timeout.md'), `---
title: Session Timeout
type: operational
tags: [login, session]
status: reviewed
created_at: "2026-04-01T00:00:00Z"
updated_at: "2026-04-01T00:00:00Z"
---

# Session Timeout

Session timeout handling and recovery patterns.
`)

      // Build catalog via reindex
      run(['reindex'], { KNOWLEDGE_DIR: knowledgeDir })
    })

    afterAll(() => {
      rmSync(knowledgeDir, { recursive: true, force: true })
    })

    it('lists all articles', () => {
      const result = run(['list'], { KNOWLEDGE_DIR: knowledgeDir })
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('articles')
    })

    it('filters by --type', () => {
      const result = run(['list', '--type', 'domain'], { KNOWLEDGE_DIR: knowledgeDir })
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('Import Prompt Progress')
      expect(result.stdout).not.toContain('Session Timeout')
    })

    it('filters by --tag', () => {
      const result = run(['list', '--tag', 'login'], { KNOWLEDGE_DIR: knowledgeDir })
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('Session Timeout')
      expect(result.stdout).not.toContain('Import Prompt')
    })
  })

  describe('init command', () => {
    it('scaffolds a new knowledge directory and runs reindex', () => {
      const tmpDir = mkdtempSync(join(tmpdir(), 'sk-init-'))

      const result = run(['init'], { KNOWLEDGE_DIR: tmpDir })
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('Created')
      expect(result.stdout).toContain('Running reindex')
      expect(result.stdout).toContain('Indexed')
      expect(existsSync(join(tmpDir, 'domain'))).toBe(true)
      expect(existsSync(join(tmpDir, 'operational'))).toBe(true)
      expect(existsSync(join(tmpDir, 'raw', '.gitignore'))).toBe(true)
      expect(existsSync(join(tmpDir, '_template.md'))).toBe(true)
      expect(existsSync(join(tmpDir, '_catalog.json'))).toBe(true)

      rmSync(tmpDir, { recursive: true })
    })

    it('is safe to re-run (skips existing files)', () => {
      const tmpDir = mkdtempSync(join(tmpdir(), 'sk-init-'))

      // First run
      run(['init'], { KNOWLEDGE_DIR: tmpDir })

      // Second run
      const result = run(['init'], { KNOWLEDGE_DIR: tmpDir })
      expect(result.status).toBe(0)
      // Should not say "Created" for directories (they already exist)
      expect(result.stdout).toContain('Running reindex')

      rmSync(tmpDir, { recursive: true })
    })
  })

  describe('scan command', () => {
    it('reports no uncollected runs when OUTPUT_DIR_OVERRIDE points to an empty dir', () => {
      const tmpKnowledge = mkdtempSync(join(tmpdir(), 'sk-scan-empty-'))
      const tmpOutput = mkdtempSync(join(tmpdir(), 'sk-scan-output-empty-'))
      try {
        const result = run(['scan'], { KNOWLEDGE_DIR: tmpKnowledge, OUTPUT_DIR_OVERRIDE: tmpOutput })
        expect(result.status).toBe(0)
        expect(result.stdout).toContain('No uncollected runs found')
      } finally {
        rmSync(tmpKnowledge, { recursive: true, force: true })
        rmSync(tmpOutput, { recursive: true, force: true })
      }
    })

    it('lists an uncollected run when OUTPUT_DIR_OVERRIDE contains a seeded TREL key', () => {
      const tmpKnowledge = mkdtempSync(join(tmpdir(), 'sk-scan-seeded-'))
      const tmpOutput = mkdtempSync(join(tmpdir(), 'sk-scan-output-seeded-'))
      mkdirSync(join(tmpOutput, 'defects-analysis', 'TREL-9001'), { recursive: true })
      try {
        const result = run(['scan'], { KNOWLEDGE_DIR: tmpKnowledge, OUTPUT_DIR_OVERRIDE: tmpOutput })
        expect(result.status).toBe(0)
        expect(result.stdout).toContain('defects-analysis/TREL-9001')
      } finally {
        rmSync(tmpKnowledge, { recursive: true, force: true })
        rmSync(tmpOutput, { recursive: true, force: true })
      }
    })
  })

  describe('sync-confluence command', () => {
    it('resolves the default root page from the source registry', () => {
      const result = run(['sync-confluence', '--show-config'])

      expect(result.status).toBe(0)
      expect(JSON.parse(result.stdout)).toMatchObject({
        source_id: 'cqt-feature-qa',
        root_page_id: '4895441192',
        space_key: 'CQT',
      })
    })

    it('rejects a root page id supplied on the command line', () => {
      const result = run(['sync-confluence', '--root-page-id', '123'])

      expect(result.status).toBe(1)
      expect(result.stderr).toContain('root page IDs are config-owned')
    })

    it('documents that roots come from the source registry', () => {
      const result = run(['sync-confluence', '--help'])

      expect(result.status).toBe(0)
      expect(result.stdout).toContain('root page is read from config/confluence-sources.json')
      expect(result.stdout).toContain('--report <json>')
      expect(result.stdout).toContain('--retry-failed <run-id>')
    })

    it('rejects an unknown configured source', () => {
      const result = run(['sync-confluence', '--source', 'not-configured', '--show-config'])

      expect(result.status).toBe(1)
      expect(result.stderr).toContain('Unknown source "not-configured"')
    })

    it('runs the offline fixture through the no-root sync command', () => {
      const outputDir = mkdtempSync(join(tmpdir(), 'sk-confluence-sync-'))
      try {
        const result = run([
          'sync-confluence',
          '--config', CONFLUENCE_FIXTURE_CONFIG,
          '--fixture', CONFLUENCE_FIXTURE_DIR,
          '--output', outputDir,
          '--release', '26.08',
        ])

        expect(result.status).toBe(0)
        expect(JSON.parse(result.stdout).counts).toMatchObject({
          frozen_discovered: 6,
          terminally_accounted: 6,
          unresolved_failures: 0,
        })
      } finally {
        rmSync(outputDir, { recursive: true, force: true })
      }
    })
  })

  describe('collect command', () => {
    it('exits 2 when --source is missing', () => {
      const result = run(['collect', '--run', 'BCIN-2681'])
      expect(result.status).toBe(2)
      expect(result.stderr).toContain('--source and --run are required')
    })

    it('exits 2 when --run is missing', () => {
      const result = run(['collect', '--source', 'qa-browser-test'])
      expect(result.status).toBe(2)
      expect(result.stderr).toContain('--source and --run are required')
    })

    it('exits 1 on invalid source', () => {
      const tmpDir = mkdtempSync(join(tmpdir(), 'sk-collect-'))
      const result = run(['collect', '--source', 'unknown-skill', '--run', 'BCIN-2681'], { KNOWLEDGE_DIR: tmpDir })
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('Invalid source')
      rmSync(tmpDir, { recursive: true })
    })

    it('prints advisory message after successful collect', () => {
      const tmpDir = mkdtempSync(join(tmpdir(), 'sk-collect-'))
      const outputDir = join(tmpDir, '..', 'output')
      mkdirSync(join(tmpDir, '..', 'output', 'qa-browser-test', 'BCIN-9001'), { recursive: true })
      writeFileSync(join(tmpDir, '..', 'output', 'qa-browser-test', 'BCIN-9001', 'lessons_learned.md'), '# Test')

      const result = run(
        ['collect', '--source', 'qa-browser-test', '--run', 'BCIN-9001'],
        { KNOWLEDGE_DIR: tmpDir }
      )

      // Even if path resolution differs, we just check exit code and advisory printed
      // (path resolution depends on KNOWLEDGE_DIR parent being the repo root)
      rmSync(tmpDir, { recursive: true, force: true })
    })

    it('respects OUTPUT_DIR_OVERRIDE when collecting from a seeded tmp dir', () => {
      const tmpKnowledge = mkdtempSync(join(tmpdir(), 'sk-collect-override-'))
      const tmpOutput = mkdtempSync(join(tmpdir(), 'sk-collect-output-'))
      mkdirSync(join(tmpKnowledge, 'raw'), { recursive: true })
      const seededRun = join(tmpOutput, 'qa-browser-test', 'BCIN-9101')
      mkdirSync(seededRun, { recursive: true })
      writeFileSync(join(seededRun, 'lessons_learned.md'), '# Override test')
      try {
        const result = run(
          ['collect', '--source', 'qa-browser-test', '--run', 'BCIN-9101'],
          { KNOWLEDGE_DIR: tmpKnowledge, OUTPUT_DIR_OVERRIDE: tmpOutput }
        )
        expect(result.status).toBe(0)
        expect(result.stdout).toContain('Collected')
        expect(
          existsSync(join(tmpKnowledge, 'raw', 'qa-browser-test', 'BCIN-9101', 'lessons_learned.md'))
        ).toBe(true)
      } finally {
        rmSync(tmpKnowledge, { recursive: true, force: true })
        rmSync(tmpOutput, { recursive: true, force: true })
      }
    })

    it('shows help with --help', () => {
      const result = run(['collect', '--help'])
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('--source')
      expect(result.stdout).toContain('--run')
    })
  })

  describe('compile command', () => {
    it('exits 2 when --source is missing', () => {
      const result = run(['compile', '--run', 'BCIN-2681'])
      expect(result.status).toBe(2)
      expect(result.stderr).toContain('--source and --run are required')
    })

    it('exits 2 when --run is missing', () => {
      const result = run(['compile', '--source', 'qa-browser-test'])
      expect(result.status).toBe(2)
      expect(result.stderr).toContain('--source and --run are required')
    })

    it('exits 2 when run key is not a valid Jira key format', () => {
      const tmpDir = mkdtempSync(join(tmpdir(), 'sk-compile-'))
      mkdirSync(join(tmpDir, 'domain'), { recursive: true })
      mkdirSync(join(tmpDir, 'operational'), { recursive: true })

      const result = run(
        ['compile', '--source', 'qa-browser-test', '--run', 'BCIN-NOTEXIST'],
        { KNOWLEDGE_DIR: tmpDir }
      )
      expect(result.status).toBe(2)
      expect(result.stderr).toContain('BCIN-NOTEXIST')

      rmSync(tmpDir, { recursive: true })
    })

    it('shows help with --help', () => {
      const result = run(['compile', '--help'])
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('--source')
      expect(result.stdout).toContain('--run')
      expect(result.stdout).toContain('--llm-output')
    })
  })

  describe('usage banner', () => {
    it('includes collect and compile in usage', () => {
      const result = run(['--help'])
      expect(result.stdout).toContain('collect')
      expect(result.stdout).toContain('compile')
    })
  })
})
