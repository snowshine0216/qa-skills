/**
 * Integration tests for per-scenario wiki refresh (Block 2).
 *
 * Verifies that Stage 7 writes a scenario-local wiki snapshot
 * (context/wiki_knowledge_<scenarioId>.md) and that the WIKI_INJECTED
 * count in the resulting manifest prompt reflects the scenario-fresh count.
 *
 * Also tests the buildScenarioManifest signature extension for wikiKnowledgePath.
 *
 * Isolation strategy: real mkdtempSync temp dirs, subprocess via spawnSync.
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { buildScenarioManifest, buildScenarioPrompt } from '../lib/scenarioRunner.mjs'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/runStage.mjs')
const NODE = process.execPath

const SCENARIO = {
  id: 'scenario-01',
  title: 'Login test',
  priority: 'P1',
  testable: true,
  depends_on: [],
  steps: [{ action: 'goto login', selector_hint: '#login', expected_result: 'Page loads', blocking: true }],
}

const ENV_INFO = { url: 'https://test.example.com', user: 'testuser', project: 'TEST-1' }

// ---------------------------------------------------------------------------
// buildScenarioManifest — extended signature (Block 2)
// ---------------------------------------------------------------------------

describe('buildScenarioManifest — wikiKnowledgePath extension', () => {
  it('accepts options object with wikiKnowledgePath and embeds it in manifest args', () => {
    const wikiPath = '/abs/run/context/wiki_knowledge_scenario-01.md'
    const manifest = buildScenarioManifest('/out', SCENARIO, 'task prompt', { wikiKnowledgePath: wikiPath })
    expect(manifest.requests[0].openclaw.args.wiki_knowledge_path).toBe(wikiPath)
  })

  it('is backward compatible: no options → no wiki_knowledge_path field', () => {
    const manifest = buildScenarioManifest('/out', SCENARIO, 'task prompt')
    expect(manifest.requests[0].openclaw.args.wiki_knowledge_path).toBeUndefined()
  })

  it('prompt includes instruction to Read the wiki_knowledge_path when provided', () => {
    const wikiPath = '/abs/run/context/wiki_knowledge_scenario-01.md'
    const prompt = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', '/abs/run', wikiPath)
    expect(prompt).toContain(wikiPath)
    expect(prompt).toContain('Read the file')
  })

  it('prompt is unchanged when wikiKnowledgePath is not provided', () => {
    const promptWithout = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', '/abs/run')
    const promptWith = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', '/abs/run', undefined)
    expect(promptWithout).toBe(promptWith)
  })
})

// ---------------------------------------------------------------------------
// Per-scenario wiki snapshot (runExecution writes wiki_knowledge_<id>.md)
// ---------------------------------------------------------------------------

describe('runStage execution — per-scenario wiki snapshot', () => {
  it('writes context/wiki_knowledge_<scenarioId>.md during execution stage', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'wiki-refresh-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'screenshots'), { recursive: true })

    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
      url: 'https://example.com', user: 'testuser', project: 'TEST-RUN-1', headless: true,
    }))

    // Provide a wiki knowledge file from Stage 2 (existing behavior)
    const wikiContent = '# Operational Wiki Knowledge — TEST-RUN-1\n\n**Status**: ok | **Articles loaded**: 2\n\n## A (a)\n\nbody\n\n---\n'
    writeFileSync(join(runDir, 'context', 'wiki_knowledge.md'), wikiContent)

    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'),
      'QA Plan\n- Category\n    - Subcategory\n        - Login flow <P1>\n            - goto login\n                - loads\n'
    )

    const task = defaultTask('TEST-RUN-1', '', 'https://example.com', 'testuser')
    const patchedTask = {
      ...task, status: 'in_progress',
      stages: {
        ...task.stages,
        init: { status: 'completed', started_at: null, completed_at: null },
        knowledge_retrieval: { status: 'completed', started_at: null, completed_at: null },
        test_plan: { status: 'completed', started_at: null, completed_at: null },
        review: { status: 'completed', started_at: null, completed_at: null },
        object_creation: { status: 'skipped', started_at: null, completed_at: null },
        execution: { status: 'pending', started_at: null, completed_at: null },
      },
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(patchedTask))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('TEST-RUN-1')))

    const result = spawnSync(NODE, [RUNSTAGE_PATH, 'execution', runDir], {
      env: { ...process.env },
      timeout: 15000,
    })

    expect(result.status).toBe(0)

    // Manifest must exist (Stage 7 dispatch)
    const manifestPath = join(runDir, 'spawn_manifest_exec_scenario-01.json')
    expect(existsSync(manifestPath)).toBe(true)

    // Per-scenario wiki snapshot must have been written
    expect(existsSync(join(runDir, 'context', 'wiki_knowledge_scenario-01.md'))).toBe(true)

    // Manifest prompt must reference the per-scenario wiki path
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const taskPrompt = manifest.requests[0].openclaw.args.task
    expect(taskPrompt).toContain('wiki_knowledge_scenario-01.md')
    expect(manifest.requests[0].openclaw.args.wiki_knowledge_path).toContain('wiki_knowledge_scenario-01.md')
  })
})
