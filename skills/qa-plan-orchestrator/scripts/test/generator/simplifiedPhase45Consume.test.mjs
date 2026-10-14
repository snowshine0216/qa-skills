// Stage 3: simplified Phase 4.5 consumes a real v5-aliased 4b draft.
// #963: XF selection now runs before the outline, so 4.5 passes the draft
// through unchanged — no audit section, no inserted scenario.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validPlan } from '../../../benchmarks/dynamic-template-v5/test/fixtures.mjs'
import { V5_PHASE4B_ALIAS } from '../../lib/generator/aliasV5Draft.mjs'

vi.mock('../../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(async () => ({ articles: [], rejectedArticles: [], warnings: [], status: 'ok' })),
}))

vi.mock('../../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../../lib/spawnAgents.mjs')
  return { ...actual, runSingleAgent: vi.fn(() => { throw new Error('LLM dispatch must not occur on empty reservoir') }) }
})

import { runPhase4_5 } from '../../lib/runPhase4_5.mjs'
import { runSingleAgent } from '../../lib/spawnAgents.mjs'

const FEATURE_ID = 'BCIN-8194'
const V5_SHA = 'v5-aliased-test-sha'
const V5_ALIASED_DRAFT = validPlan(V5_SHA)

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-v5-consume-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  mkdirSync(join(dir, 'context'), { recursive: true })
  writeFileSync(join(dir, V5_PHASE4B_ALIAS), V5_ALIASED_DRAFT)
  writeFileSync(join(dir, 'task.json'), JSON.stringify({
    feature_id: FEATURE_ID,
    generator: 'simplified',
    current_phase: 'phase_v5_refactor',
    jira_labels: ['x'],
    jira_components: ['y'],
  }, null, 2))
  return dir
}

describe('simplified Phase 4.5 consumes a v5-aliased draft', () => {
  let runDir, savedEnv
  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
  })
  afterEach(() => {
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
  })

  it('copies the v5 draft through to qa_plan_phase4_5_r1.md without creating an XF section', async () => {
    await runPhase4_5(FEATURE_ID, runDir)
    expect(runSingleAgent).not.toHaveBeenCalled()

    const draft = readFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), 'utf8')
    expect(draft).toContain('Feature QA Plan (BCIN-8194)')
    expect(draft).toContain('<!-- template_sha256: v5-aliased-test-sha -->')
    expect(draft).toContain('## Coverage Lens Dispositions')
    expect(draft).toContain('## Source Traceability Audit')
    expect(draft).toContain('## Journey Synthesis Table')
    expect(draft).toContain('* <P2> Snapshot happy path')
    expect(draft).not.toContain('Patterns evaluated')
    expect(draft).not.toMatch(/^##\s+Cross-Functional Coverage Audit/m)
    expect(draft.trim()).toBe(V5_ALIASED_DRAFT.trim())
    expect(draft).not.toMatch(/^##\s+Usage\s*$/m)
  })

  it('strips a trailing ## Usage section from the aliased v5 draft it writes', async () => {
    writeFileSync(join(runDir, V5_PHASE4B_ALIAS), `${V5_ALIASED_DRAFT}\n\n## Usage\n\n- input_tokens: 0\n`)
    await runPhase4_5(FEATURE_ID, runDir)
    const draft = readFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), 'utf8')
    expect(draft).toContain('Feature QA Plan (BCIN-8194)')
    expect(draft).not.toMatch(/^##\s+Usage\s*$/m)
  })
})
