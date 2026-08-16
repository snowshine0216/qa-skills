import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, unlinkSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSinglePhaseAgent, buildSinglePhaseReviewAgent } from '../../lib/promptDrafting/phaseAgentBuilders.mjs'
import { resolvePhase5aSeedPaths } from '../../lib/reviewLoop/reviewRoundPaths.mjs'
import { frozenRuntimeDigest } from '../../lib/frozenEvidence/runtime.mjs'

let toCleanup = []
function makeRunDir(featureId) {
  const dir = mkdtempSync(join(tmpdir(), 'phase-agent-builders-test-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'context', `artifact_lookup_${featureId}.md`), '# lookup\n')
  writeFileSync(join(dir, 'context', `review_notes_${featureId}.md`), '# rn\n')
  writeFileSync(join(dir, 'context', `review_delta_${featureId}.md`), '# rd\n')
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4a_r1.md'), '- <P1> Scenario one\n    - step\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: featureId }))
  toCleanup.push(dir)
  return dir
}

function writeFrozenRuntime(dir, featureId) {
  const runtime = {
    manifestPath: '/frozen/manifest.json', manifestDigest: 'a'.repeat(64), featureId,
    lane: 'cutoff_clean', trial: 1, asOf: '2026-01-01T00:00:00.000Z',
    families: {
      supplemental_research: {
        status: 'frozen', files: [{ target_path: 'context/research.md' }],
      },
    },
  }
  const binding = {
    manifest_path: runtime.manifestPath, manifest_digest: runtime.manifestDigest,
    runtime_digest: frozenRuntimeDigest(runtime), lane: runtime.lane, trial: runtime.trial,
  }
  const task = JSON.parse(readFileSync(join(dir, 'task.json'), 'utf8'))
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ ...task, frozen_evidence: binding }))
  writeFileSync(join(dir, 'run.json'), JSON.stringify({ frozen_evidence: binding }))
  writeFileSync(join(dir, 'context', 'frozen_evidence_runtime.json'), JSON.stringify(runtime))
}

afterEach(() => {
  while (toCleanup.length) rmSync(toCleanup.pop(), { recursive: true, force: true })
})

describe('phaseAgentBuilders.mjs (batch-5 leaf)', () => {
  it('preserves blank-line separators around frozen instructions in review prompts', async () => {
    const dir = makeRunDir('FEAT1')
    writeFrozenRuntime(dir, 'FEAT1')
    writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '- <P1> Scenario one\n    - step\n')

    const review = await buildSinglePhaseReviewAgent('phase5a', 'FEAT1', dir, {
      feature_id: 'FEAT1',
      phase5a_round: 0,
      phase5a_disk_round: 0,
    })

    expect(review.prompt).toContain('- Do not invoke a live supplemental-research skill.\n\nFrozen evidence mode:')
    expect(review.prompt).toContain('and stop.\n\n- Return the written artifact paths in the session result.')
    expect(review.prompt).not.toContain('skill.\n\n\nFrozen evidence mode:')
  })

  it('builds phase5a reviewer paths with immutable phase and round identity', async () => {
    const dir = makeRunDir('FEAT1')
    writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '- <P1> Scenario one\n    - step\n')

    const review = await buildSinglePhaseReviewAgent('phase5a', 'FEAT1', dir, {
      feature_id: 'FEAT1',
      phase5a_round: 0,
      phase5a_disk_round: 0,
    })

    expect(review.outputFile).toBe(join(dir, 'phase5a_review_output_r1.md'))
    expect(review.outputDraftPath).toBe(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'))
    expect(review.prompt).toContain(join(dir, 'context', 'review_notes_FEAT1_phase5a_r1.md'))
    expect(review.prompt).toContain(join(dir, 'context', 'review_delta_FEAT1_phase5a_r1.md'))
    expect(review.prompt).not.toContain(join(dir, 'context', 'review_notes_FEAT1.md'))
  })

  it('does not require an absent design artifact in a no-design phase5a review prompt', async () => {
    const featureId = 'FEAT-NO-DESIGN'
    const dir = makeRunDir(featureId)
    writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '- <P1> Scenario one\n    - step\n')
    writeFileSync(join(dir, 'context', `jira_issue_${featureId}.md`), '# Jira issue\n')
    writeFileSync(join(dir, 'context', `jira_related_issues_${featureId}.md`), '# Related issues\n')

    const review = await buildSinglePhaseReviewAgent('phase5a', featureId, dir, {
      feature_id: featureId,
      phase5a_round: 0,
      phase5a_disk_round: 0,
      design_ingestion: 'skipped',
    })

    expect(review.prompt).toContain(join(dir, 'context', `jira_issue_${featureId}.md`))
    expect(review.prompt).not.toContain(join(dir, 'context', `confluence_design_${featureId}.md`))
  })

  it('builds a full phase3 agent descriptor, then a phase5b review agent descriptor', async () => {
    const dir = makeRunDir('FEAT1')
    const agent = await buildSinglePhaseAgent('phase3', 'FEAT1', dir, { feature_id: 'FEAT1' })
    expect(agent.agentId).toBe('phase3')
    writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '- <P1> Scenario one\n    - step\n')
    writeFileSync(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'), '- <P1> Scenario one\n    - step\n')
    unlinkSync(join(dir, 'context', 'review_notes_FEAT1.md'))
    unlinkSync(join(dir, 'context', 'review_delta_FEAT1.md'))
    writeFileSync(join(dir, 'context', 'review_notes_FEAT1_phase5a_r1.md'), '# rn\n')
    writeFileSync(join(dir, 'context', 'review_delta_FEAT1_phase5a_r1.md'), '# rd\n')
    writeFileSync(join(dir, 'context', `checkpoint_audit_FEAT1.md`), '# ca\n')
    writeFileSync(join(dir, 'context', `checkpoint_delta_FEAT1.md`), '# cd\n')
    const review = await buildSinglePhaseReviewAgent('phase5b', 'FEAT1', dir, {
      feature_id: 'FEAT1',
      latest_draft_path: join(dir, 'drafts', 'qa_plan_phase5a_r1.md'),
    })
    expect(review.agentName).toBe('qa-reviewer')
    expect(review.prompt).toContain(join(dir, 'context', 'review_notes_FEAT1_phase5a_r1.md'))
    expect(review.prompt).toContain(join(dir, 'context', 'review_delta_FEAT1_phase5a_r1.md'))
    expect(review.prompt).toContain(join(dir, 'context', 'checkpoint_audit_FEAT1_phase5b_r1.md'))
    expect(review.prompt).toContain(join(dir, 'context', 'checkpoint_delta_FEAT1_phase5b_r1.md'))
  })

  it('gives phase6 the accepted round-specific review and checkpoint artifacts', async () => {
    const dir = makeRunDir('FEAT1')
    const draft = join(dir, 'drafts', 'qa_plan_phase5b_r2.md')
    writeFileSync(draft, '- <P1> Scenario one\n    - step\n')
    writeFileSync(join(dir, 'task.json'), JSON.stringify({
      feature_id: 'FEAT1', latest_draft_path: draft, phase5a_round: 7, phase5b_round: 2,
    }))
    for (const name of [
      'review_notes_FEAT1_phase5a_r7.md',
      'review_delta_FEAT1_phase5a_r7.md',
      'checkpoint_audit_FEAT1_phase5b_r2.md',
      'checkpoint_delta_FEAT1_phase5b_r2.md',
    ]) writeFileSync(join(dir, 'context', name), `# ${name}\n`)

    const agent = await buildSinglePhaseAgent('phase6', 'FEAT1', dir, {
      feature_id: 'FEAT1',
      latest_draft_path: draft,
      phase5a_round: 7,
      phase5b_round: 2,
    })

    expect(agent.prompt).toContain(join(dir, 'context', 'review_notes_FEAT1_phase5a_r7.md'))
    expect(agent.prompt).toContain(join(dir, 'context', 'review_delta_FEAT1_phase5a_r7.md'))
    expect(agent.prompt).toContain(join(dir, 'context', 'checkpoint_audit_FEAT1_phase5b_r2.md'))
    expect(agent.prompt).toContain(join(dir, 'context', 'checkpoint_delta_FEAT1_phase5b_r2.md'))
    expect(agent.prompt).not.toContain(join(dir, 'context', 'review_notes_FEAT1.md'))
  })

  it('seeds after collapse and duplicate prepasses and names seed paths/digest in the prompt', async () => {
    const featureId = 'FEAT-SEED'
    const dir = makeRunDir(featureId)
    writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), [
      '- EndToEnd',
      '  - Flow',
      '    * <P1> Scenario A',
      '      - step',
      '        - ok',
      '    * <P1> Scenario A near duplicate',
      '      - step',
      '        - ok',
    ].join('\n'))
    writeFileSync(join(dir, 'context', `coverage_ledger_${featureId}.md`), [
      '## Acceptance Criteria Traceability',
      '| ac_id | ac_text | source |',
      '| --- | --- | --- |',
      '| AC1 | Works | explicit |',
    ].join('\n'))
    writeFileSync(join(dir, 'context', `coverage_ledger_${featureId}.json`), JSON.stringify({
      risk_vectors: [{ display_id: 'RISK-001', priority: 'P1' }],
    }))

    const review = await buildSinglePhaseReviewAgent('phase5a', featureId, dir, {
      feature_id: featureId,
      phase5a_round: 0,
      phase5a_disk_round: 0,
      phase5a_review_seed_enabled: true,
    })

    expect(existsSync(join(dir, 'context', 'collapse_evidence_advisories.md'))).toBe(true)
    const seedPaths = resolvePhase5aSeedPaths({ runDir: dir, round: 1 })
    expect(existsSync(seedPaths.markdown)).toBe(true)
    expect(existsSync(seedPaths.manifest)).toBe(true)
    const manifest = JSON.parse(readFileSync(seedPaths.manifest, 'utf8'))
    expect(review.prompt).toContain(seedPaths.markdown)
    expect(review.prompt).toContain(seedPaths.manifest)
    expect(review.prompt).toContain(manifest.seed_digest)
    expect(review.prompt).toMatch(/Do NOT edit, overwrite, or relocate the seed pair/i)
    expect(review.prompt).toContain('hydrate ordinary review notes')
    expect(manifest.input_hashes.context_artifacts).toBeTruthy()
  })
})
