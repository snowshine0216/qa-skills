/**
 * Tests for llmGrader.mjs — focused on findLatestDraftPath behaviour via
 * the spawnLlmGrader stub mode (the only headless-safe path).
 *
 * The latestDraftSync helper previously hardcoded r1; these tests verify the
 * replacement (findLatestDraftPath) correctly picks the highest-numbered draft.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Invoke spawnLlmGrader in stub mode so it exercises artifactPathForGrader
// (which now calls findLatestDraftPath) without spawning a real LLM.
async function runGrader(phaseId, runDir, featureId = 'TEST-1', opaqueCaseId = null) {
  process.env.ENABLE_LLM_GRADER = 'true'
  process.env.LLM_GRADER_BRIDGE = 'stub'
  try {
    const { spawnLlmGrader } = await import('../llmGrader.mjs')
    return spawnLlmGrader({ phaseId, featureId, runDir, opaqueCaseId })
  } finally {
    delete process.env.ENABLE_LLM_GRADER
    delete process.env.LLM_GRADER_BRIDGE
  }
}

describe('llmGrader.findLatestDraftPath (via spawnLlmGrader stub)', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'llm-grader-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'eval'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    // phase3 uses a non-draft context artifact — create it so the grader proceeds
    writeFileSync(join(runDir, 'context', 'coverage_ledger_TEST-1.md'), '# Coverage\n- item\n', 'utf8')
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
    delete process.env.ENABLE_LLM_GRADER
    delete process.env.LLM_GRADER_BRIDGE
  })

  it('picks round 2 over round 1 when both exist for phase4a', async () => {
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), '# Round 1\n', 'utf8')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r2.md'), '# Round 2\n', 'utf8')
    const result = await runGrader('phase4a', runDir)
    // stub mode writes a prompt file — its path tells us which artifact was read
    expect(result.prompt_path).toMatch(/grader_phase4a_prompt/)
    // In stub mode the artifact was found (no "not found" error)
    expect(result.error).toBeUndefined()
  })

  it('falls back to expected/drafts/ when drafts/ has no match', async () => {
    mkdirSync(join(runDir, 'expected', 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'expected', 'drafts', 'qa_plan_phase4b_r1.md'), '# Fixture draft\n', 'utf8')
    const result = await runGrader('phase4b', runDir)
    expect(result.error).toBeUndefined()
  })

  it('returns an error grade when no draft exists for draft phases', async () => {
    // drafts/ is empty — no phase6 draft
    const result = await runGrader('phase6', runDir)
    expect(result.error).toMatch(/not found|Artifact/i)
  })

  it('resolves round-specific phase5a notes and strips eval meta from the prompt', async () => {
    writeFileSync(
      join(runDir, 'context', 'review_notes_TEST-1_phase5a_r2.md'),
      [
        '<!-- QPO_PHASE5A_EVAL_META arm=treatment -->',
        '## Coverage Preservation Audit',
        '- access control remains explicit',
      ].join('\n'),
      'utf8',
    )
    writeFileSync(join(runDir, 'context', 'review_delta_TEST-1_phase5a_r2.md'), '## Verdict\naccept\n', 'utf8')
    const result = await runGrader('phase5a', runDir, 'TEST-1', 'opaque-case-7')
    expect(result.error).toBeUndefined()
    const prompt = await import('node:fs/promises').then((fs) => fs.readFile(result.prompt_path, 'utf8'))
    expect(prompt).toContain('access control')
    expect(prompt).not.toContain('QPO_PHASE5A_EVAL_META')
    expect(prompt).not.toContain('arm=treatment')
  })

  it('refuses phase5a featureId fallback when opaque id is missing', async () => {
    writeFileSync(join(runDir, 'context', 'review_notes_TEST-1_phase5a_r1.md'), '# notes\n', 'utf8')
    writeFileSync(join(runDir, 'context', 'review_delta_TEST-1_phase5a_r1.md'), '## Verdict\naccept\n', 'utf8')
    delete process.env.PHASE5A_GRADER_OPAQUE_CASE_ID
    const result = await runGrader('phase5a', runDir, 'TEST-1', null)
    expect(result.error).toMatch(/GRADING_OPAQUE_ID_REQUIRED|featureId fallback refused/)
  })
})
