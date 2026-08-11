import { describe, it, expect, afterEach } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildSinglePhaseReviewAgent, buildSinglePhaseAgent } from '../../lib/promptDrafting/phaseAgentBuilders.mjs'
import { resolvePhaseSpawnOutputFiles } from '../../lib/promptDrafting/phasePaths.mjs'
import { buildPhase1Agents } from '../../lib/promptDrafting/phase1RequestBuilders.mjs'
import { buildUxAccessProbePrompt, UX_MARKER_SNIPPET } from '../../lib/promptDrafting/uxAccessProbePrompt.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../../lib/cost-tracker/usageReportingInstruction.mjs'
import { makeTaskTmpRunDir, makeReviewTmpRunDir } from '../fixtures/promptRunDirs.mjs'

async function makeRunDir(featureId) {
  const dir = await mkdtemp(join(tmpdir(), 'fqpo-prompt-test-'))
  await mkdir(join(dir, 'drafts'), { recursive: true })
  await mkdir(join(dir, 'context'), { recursive: true })
  // Write prerequisite files so assertPhasePrerequisites passes for phase5a and phase5b
  await writeFile(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# draft\n')
  await writeFile(join(dir, 'context', `artifact_lookup_${featureId}.md`), '# artifact lookup\n')
  await writeFile(join(dir, 'context', `review_notes_${featureId}.md`), '# review notes\n')
  await writeFile(join(dir, 'context', `review_delta_${featureId}.md`), '# review delta\n')
  await writeFile(join(dir, 'task.json'), JSON.stringify({ feature_id: featureId, current_phase: '' }))
  return dir
}

describe('resolvePhaseSpawnOutputFiles', () => {
  const runDir = '/run'
  it('returns the round-numbered agent output for a round-tracked authoring phase', () => {
    // getNextPhaseRound with phase4a_round=0 → r1
    expect(resolvePhaseSpawnOutputFiles('phase4a', 'F-1', runDir, {})).toEqual([
      join(runDir, 'phase4a_output_r1.md'),
    ])
  })
  it('uses the review_output suffix for phase5a/phase5b', () => {
    expect(resolvePhaseSpawnOutputFiles('phase5a', 'F-1', runDir, { phase5a_round: 2 })).toEqual([
      join(runDir, 'phase5a_review_output_r3.md'),
    ])
  })
  it('returns one file per requested source family (plus supporting) for phase1', () => {
    const files = resolvePhaseSpawnOutputFiles('phase1', 'F-1', runDir, {
      requested_source_families: ['jira', 'confluence'],
      supporting_issue_keys: ['ABC-9'],
    })
    expect(files).toEqual([
      join(runDir, 'phase1_jira_output.md'),
      join(runDir, 'phase1_confluence_output.md'),
      join(runDir, 'phase1_supporting_ABC-9_output.md'),
    ])
  })
  it('returns the flat output name for a non-round-tracked phase (phase3)', () => {
    expect(resolvePhaseSpawnOutputFiles('phase3', 'F-1', runDir, {})).toEqual([
      join(runDir, 'phase3_output.md'),
    ])
  })
})

describe('buildSinglePhaseReviewAgent', () => {
  it('returns agentId matching phaseId for phase5a', async () => {
    const dir = await makeRunDir('TEST-1')
    try {
      const agent = await buildSinglePhaseReviewAgent('phase5a', 'TEST-1', dir, {})
      expect(agent.agentId).toBe('phase5a')
      expect(agent.agentName).toBe('qa-reviewer')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('returns agentId matching phaseId for phase5b', async () => {
    const dir = await makeRunDir('TEST-1')
    try {
      await writeFile(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'), '# phase5a draft\n')
      const agent = await buildSinglePhaseReviewAgent('phase5b', 'TEST-1', dir, {})
      expect(agent.agentId).toBe('phase5b')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase5a prompt contains report-only instruction', async () => {
    const dir = await makeRunDir('TEST-2')
    try {
      const agent = await buildSinglePhaseReviewAgent('phase5a', 'TEST-2', dir, {})
      expect(agent.prompt).toContain('do NOT edit or write the draft file')
      expect(agent.prompt).toContain('report-only')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('writes an actual collapse-evidence advisory sidecar and names it in the Phase 5a reviewer input', async () => {
    const featureId = 'TEST-COLLAPSE-ADVISORY'
    const dir = await makeRunDir(featureId)
    try {
      await writeFile(join(dir, 'coverage_spine.json'), JSON.stringify({
        dimensions: [{ id: 'render-surface', values: [{
          value: 'Dashboard', role: 'collapsed', reason: 'dashboard rendering mechanism', evidence_ids: ['design.md#document'],
        }] }],
      }))
      await writeFile(join(dir, 'context', 'design.md'), '## document\nThe Document editor persists document definitions only.\n')

      const agent = await buildSinglePhaseReviewAgent('phase5a', featureId, dir, {})
      const sidecarPath = join(dir, 'context', 'collapse_evidence_advisories.md')

      expect(agent.prompt).toContain(sidecarPath)
      await expect(readFile(sidecarPath, 'utf8')).resolves.toMatch(/COLLAPSE_EVIDENCE_OFF_TOPIC/)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase5b prompt contains report-only instruction', async () => {
    const dir = await makeRunDir('TEST-3')
    try {
      await writeFile(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'), '# phase5a draft\n')
      const agent = await buildSinglePhaseReviewAgent('phase5b', 'TEST-3', dir, {})
      expect(agent.prompt).toContain('do NOT edit or write the draft file')
      expect(agent.prompt).toContain('report-only')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('throws for unsupported phaseId', async () => {
    const dir = await makeRunDir('TEST-4')
    try {
      await expect(buildSinglePhaseReviewAgent('phase4a', 'TEST-4', dir, {})).rejects.toThrow('only supports phase5a and phase5b')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

async function makeFullRunDir(featureId) {
  const dir = await makeRunDir(featureId)
  await writeFile(join(dir, 'drafts', 'qa_plan_phase4a_r1.md'), '# phase4a draft\n')
  await writeFile(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'), '# phase5a draft\n')
  await writeFile(join(dir, 'context', `coverage_ledger_${featureId}.md`), '# ledger\n')
  await writeFile(join(dir, 'context', `checkpoint_audit_${featureId}.md`), '# audit\n')
  await writeFile(join(dir, 'context', `checkpoint_delta_${featureId}.md`), '# delta\n')
  return dir
}

describe('buildSinglePhaseAgent — Phase 4a and 4b prompt content', () => {
  it('phase4a prompt mentions platform/responsive/pendo awareness', async () => {
    const dir = await makeFullRunDir('FEAT-10')
    try {
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT-10', dir, {})
      const prompt = agent.prompt.toLowerCase()
      expect(
        prompt.includes('platform') || prompt.includes('pendo') || prompt.includes('responsive')
      ).toBe(true)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4a prompt includes the Journey Synthesis Table section when feature_classification is absent (defaults to user_facing, matching the post-validator)', async () => {
    const dir = await makeFullRunDir('FEAT-UNCLASSIFIED')
    try {
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT-UNCLASSIFIED', dir, {})
      expect(agent.prompt).toContain('Journey Synthesis Table')
      expect(agent.prompt).toContain('MANDATORY FINAL CHECKLIST')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4a prompt includes the MANDATORY FINAL CHECKLIST for Journey Synthesis Table when user_facing', async () => {
    const dir = await makeFullRunDir('FEAT-USERFACING')
    try {
      const agent = await buildSinglePhaseAgent(
        'phase4a', 'FEAT-USERFACING', dir, { feature_classification: 'user_facing' },
      )
      expect(agent.prompt).toContain('MANDATORY FINAL CHECKLIST')
      expect(agent.prompt).toContain('`## Journey Synthesis Table` as a literal')
      expect(agent.prompt).toContain('at least one data row')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4a prompt omits the MANDATORY FINAL CHECKLIST for non-user-facing features', async () => {
    const dir = await makeFullRunDir('FEAT-INFRA')
    try {
      const agent = await buildSinglePhaseAgent(
        'phase4a', 'FEAT-INFRA', dir, { feature_classification: 'non_user_facing' },
      )
      expect(agent.prompt).not.toContain('MANDATORY FINAL CHECKLIST')
      expect(agent.prompt).not.toContain('Journey Synthesis Table')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4a prompt instructs the agent to emit a ## Pre-Requisites section', async () => {
    const dir = await makeFullRunDir('FEAT-PREREQ')
    try {
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT-PREREQ', dir, {})
      expect(agent.prompt).toMatch(/##\s*Pre-Requisites/)
      expect(agent.prompt).toMatch(/no additional fixtures required/i)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase3 prompt includes the mandatory final check for coverage-ledger headings and orphan candidates', async () => {
    const dir = await makeFullRunDir('FEAT-LEDGER')
    try {
      const agent = await buildSinglePhaseAgent('phase3', 'FEAT-LEDGER', dir, {})
      expect(agent.prompt).toContain('MANDATORY FINAL CHECK')
      // Task 3 added `## Change Impact Inventory` + `## Risk Interaction Matrix`
      // to the required heading list (15 -> 17; the prose previously said "14"
      // against an actual list of 15 — the count is now accurate).
      expect(agent.prompt).toContain('Every one of the 17 `## ` headings')
      expect(agent.prompt).toContain('no orphan candidates')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase3 prompt instructs the agent to preserve the legacy Scenario Mapping Table + Coverage Distribution + Explicit Exclusions sections', async () => {
    const dir = await makeFullRunDir('FEAT-LEGACY')
    try {
      const agent = await buildSinglePhaseAgent('phase3', 'FEAT-LEGACY', dir, {})
      expect(agent.prompt).toContain('PRESERVE PRE-SEEDED SECTIONS')
      expect(agent.prompt).toContain('`## Scenario Mapping Table`')
      expect(agent.prompt).toContain('`## Coverage Distribution Summary`')
      expect(agent.prompt).toContain('`## Explicit Exclusions`')
      expect(agent.prompt).toContain('qaPlanValidators.mjs:542')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4b prompt contains subcategory cohesion instruction', async () => {
    const dir = await makeFullRunDir('FEAT-11')
    try {
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-11', dir, {})
      const prompt = agent.prompt.toLowerCase()
      expect(
        prompt.includes('subcategory cohesion') || prompt.includes('entire subcategory')
      ).toBe(true)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4b prompt contains standard QA checklist instruction mentioning Platform and Pendo', async () => {
    const dir = await makeFullRunDir('FEAT-12')
    try {
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-12', dir, {})
      expect(agent.prompt).toContain('Platform')
      expect(agent.prompt).toContain('Pendo')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4a prompt injects the priority budget directive when task.priority_budget is present', async () => {
    const dir = await makeFullRunDir('FEAT-BUDGET-4A')
    try {
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT-BUDGET-4A', dir, {
        priority_budget: { budget: 42, formula: 'f = ledgerRows + spineDimensionValues (placeholder, §8.1)' },
      })
      expect(agent.prompt).toContain('PRIORITY BUDGET: aim for ≤ 42 scenarios total')
      expect(agent.prompt).toContain('covered-by: <survivor>')
      expect(agent.prompt).toContain('deferred: below-budget')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4a prompt omits the priority budget directive when task.priority_budget is absent', async () => {
    const dir = await makeFullRunDir('FEAT-BUDGET-4A-ABSENT')
    try {
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT-BUDGET-4A-ABSENT', dir, {})
      expect(agent.prompt).not.toContain('PRIORITY BUDGET')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4b prompt injects the priority budget directive when task.priority_budget is present', async () => {
    const dir = await makeFullRunDir('FEAT-BUDGET-4B')
    try {
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-BUDGET-4B', dir, {
        priority_budget: { budget: 17, formula: 'f = ledgerRows + spineDimensionValues (placeholder, §8.1)' },
      })
      expect(agent.prompt).toContain('PRIORITY BUDGET: aim for ≤ 17 scenarios total')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4b prompt omits the priority budget directive when task.priority_budget is absent', async () => {
    const dir = await makeFullRunDir('FEAT-BUDGET-4B-ABSENT')
    try {
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-BUDGET-4B-ABSENT', dir, {})
      expect(agent.prompt).not.toContain('PRIORITY BUDGET')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4b prompt contains a 3-level Out of Scope / Assumptions example', async () => {
    const dir = await makeFullRunDir('FEAT-13')
    try {
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-13', dir, {})
      expect(agent.prompt).toContain('Out of Scope / Assumptions')
      expect(agent.prompt).toContain('3-level tree')
      expect(agent.prompt).toContain('Upload Method Limitations')
      expect(agent.prompt).toContain('Drag-and-drop upload')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4a prompt injects feature-scoped banned tokens from context artifacts', async () => {
    const dir = await makeFullRunDir('FEAT-14')
    try {
      await writeFile(
        join(dir, 'context', 'confluence_design_FEAT-14.md'),
        '# Design\n\nOpen ExpressionConstantPopup, dispatch an API call, enable supportMSTRFile.\n'
      )
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT-14', dir, {})
      expect(agent.prompt).toContain('Do not use these identifiers verbatim')
      expect(agent.prompt).toContain('ExpressionConstantPopup')
      expect(agent.prompt).toContain('supportMSTRFile')
      expect(agent.prompt).toContain('API')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4b prompt injects feature-scoped banned tokens from task.request_requirements', async () => {
    const dir = await makeFullRunDir('FEAT-15')
    try {
      const task = {
        request_requirements: [
          { requirement: 'Toggle supportMSTRFile and verify the SDK method returns 200' },
          'Another requirement mentioning ExpressionConstantPopup',
        ],
      }
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-15', dir, task)
      expect(agent.prompt).toContain('Do not use these identifiers verbatim')
      expect(agent.prompt).toContain('supportMSTRFile')
      expect(agent.prompt).toContain('ExpressionConstantPopup')
      expect(agent.prompt).toContain('SDK')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4a prompt omits the feature-scoped token block when no tokens are present', async () => {
    const dir = await makeFullRunDir('FEAT-16')
    try {
      // No context artifacts with banned-shape tokens, empty request_requirements
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT-16', dir, {})
      expect(agent.prompt).not.toContain('Do not use these identifiers verbatim')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4a user_facing prompt contains Journey Synthesis Table instruction with example row', async () => {
    const dir = await makeFullRunDir('FEAT-20')
    try {
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT-20', dir, { feature_classification: 'user_facing' })
      expect(agent.prompt).toContain('## Journey Synthesis Table')
      // Check for a concrete example row with 6 pipe-separated cells
      const pipeRow = agent.prompt.split('\n').find((l) => l.includes('|') && l.split('|').length >= 7)
      expect(pipeRow).toBeTruthy()
    } finally { await rm(dir, { recursive: true, force: true }) }
  })

  it('phase4a non_user_facing prompt omits Journey Synthesis Table instruction', async () => {
    const dir = await makeFullRunDir('FEAT-21')
    try {
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT-21', dir, { feature_classification: 'non_user_facing' })
      expect(agent.prompt).not.toContain('## Journey Synthesis Table')
    } finally { await rm(dir, { recursive: true, force: true }) }
  })

  it('phase4b prompt contains all canonical top-layer labels in a contiguous block', async () => {
    const dir = await makeFullRunDir('FEAT-22')
    try {
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-22', dir, {})
      const CANONICAL = ['EndToEnd', 'Core Functional Flows', 'Error Handling / Recovery',
        'Regression / Known Risks', 'Compatibility', 'Security', 'i18n',
        'Accessibility', 'Performance / Resilience', 'Out of Scope / Assumptions']
      // Find the contiguous block: all 10 labels within a 40-line window
      const lines = agent.prompt.split('\n')
      const firstIdx = lines.findIndex((l) => CANONICAL.some((c) => l.includes(c)))
      const window = lines.slice(firstIdx, firstIdx + 40).join('\n')
      expect(CANONICAL.every((c) => window.includes(c))).toBe(true)
    } finally { await rm(dir, { recursive: true, force: true }) }
  })

  it('phase4b prompt contains scenario-level plain-prose rule', async () => {
    const dir = await makeFullRunDir('FEAT-23')
    try {
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-23', dir, {})
      expect(agent.prompt).toContain('scenario-level')
      expect(agent.prompt).toContain('plain prose')
    } finally { await rm(dir, { recursive: true, force: true }) }
  })

  it('phase4b prompt contains negative few-shot for bare token at scenario-level', async () => {
    const dir = await makeFullRunDir('FEAT-24')
    try {
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-24', dir, {})
      expect(agent.prompt).toContain('* <P1> mobile app')
      expect(agent.prompt.toLowerCase()).toContain('rejected')
    } finally { await rm(dir, { recursive: true, force: true }) }
  })

  it('phase5a prompt contains completeness audit rule and Artifact Inventory instruction', async () => {
    const dir = await makeFullRunDir('FEAT-25')
    try {
      await writeFile(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# draft\n')
      const agent = await buildSinglePhaseAgent('phase5a', 'FEAT-25', dir, {})
      expect(agent.prompt).toContain('## Artifact Inventory')
      expect(agent.prompt.toLowerCase()).toContain('completeness')
    } finally { await rm(dir, { recursive: true, force: true }) }
  })

  it('phase6 prompt contains analog-gate indent-8 placement rule', async () => {
    const dir = await makeFullRunDir('FEAT-26')
    try {
      await writeFile(join(dir, 'drafts', 'qa_plan_phase5b_r1.md'), '# draft\n')
      const agent = await buildSinglePhaseAgent('phase6', 'FEAT-26', dir, {})
      expect(agent.prompt).toContain('indent-8')
      expect(agent.prompt.toLowerCase()).toContain('analog gate')
    } finally { await rm(dir, { recursive: true, force: true }) }
  })
})

describe('buildSinglePhaseAgent — phase3 coverage-ledger scaffolding', () => {
  it('phase3 prompt references the phase3 contract file', async () => {
    const dir = await makeRunDir('FEAT-30')
    try {
      const agent = await buildSinglePhaseAgent('phase3', 'FEAT-30', dir, {})
      expect(agent.prompt).toContain('references/phase3-contract.md')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase3 prompt lists every required ledger heading verbatim', async () => {
    const dir = await makeRunDir('FEAT-31')
    try {
      const agent = await buildSinglePhaseAgent('phase3', 'FEAT-31', dir, {})
      const requiredHeadings = [
        '## Feature Summary',
        '## Feature Classification',
        '## Source Inventory',
        '## Primary User Journeys',
        '## Entry Points',
        '## Core Capability Families',
        '## Error / Recovery Behaviors',
        '## Known Risks / Regressions',
        '## Permissions / Auth / Data Constraints',
        '## Environment / Platform Constraints',
        '## Setup / Fixtures Needed',
        '## Mandatory Coverage Candidates',
        '## Scenario Units',
      ]
      for (const heading of requiredHeadings) {
        expect(agent.prompt).toContain(heading)
      }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase3 prompt requires at least one scenario row per candidate', async () => {
    const dir = await makeRunDir('FEAT-32')
    try {
      const agent = await buildSinglePhaseAgent('phase3', 'FEAT-32', dir, {})
      expect(agent.prompt).toMatch(/at least one .* scenario/i)
      expect(agent.prompt).toContain('| S1 ')
      expect(agent.prompt).toContain('| C1 ')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('buildSinglePhaseAgent — phase4a scenario syntax scaffolding', () => {
  it('phase4a prompt requires `* <P?>` scenario prefix with a worked example demonstrating it', async () => {
    const dir = await makeFullRunDir('FEAT-40')
    try {
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT-40', dir, {})
      // Regex must match what the validators actually enforce (<P\d+>, not <P\d>).
      expect(agent.prompt).toContain('<P\\d+>')
      // Priority range must cover P0–P3 so Out-of-Scope <P3> scenarios are not rejected
      // by the LLM in phase4a (see qa-plan-template.md:19 and phase6 fixture BCIN-7289).
      expect(agent.prompt).toContain('<P3>')
      // The worked example must DEMONSTRATE the `* <P?>` convention at the scenario leaf,
      // not just enumerate it in prose. Asserting against the 12-space-indent example line.
      expect(agent.prompt).toMatch(/^ {12}\* <P\d> \w/m)
      expect(agent.prompt).toContain('scenario bullet')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4a prompt for user_facing features names the Journey Synthesis heading verbatim', async () => {
    const dir = await makeFullRunDir('FEAT-41')
    try {
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT-41', dir, { feature_classification: 'user_facing' })
      expect(agent.prompt).toContain('## Journey Synthesis Table')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('buildSinglePhaseAgent round-feedback injection', () => {
  it('prepends PRIOR ROUND FEEDBACK block when round > 0 and feedback file exists', async () => {
    const runDir = makeTaskTmpRunDir('FEAT1')
    try {
      const feedbackPath = join(runDir, 'context', 'phase4a_round_feedback.md')
      writeFileSync(feedbackPath, '---\nphase: phase4a\nround_failed: 1\n---\n\nMISSING JOURNEY TABLE', 'utf8')
      const task = { feature_id: 'FEAT1', feature_classification: 'user_facing', phase4a_round: 1 }
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT1', runDir, task)
      expect(agent.prompt).toMatch(/PRIOR ROUND FEEDBACK — FIX THESE FIRST/)
      expect(agent.prompt).toMatch(/MISSING JOURNEY TABLE/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('omits the feedback block when round is 0 (first attempt)', async () => {
    const runDir = makeTaskTmpRunDir('FEAT1')
    try {
      const task = { feature_id: 'FEAT1', feature_classification: 'user_facing' } // no phase4a_round
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT1', runDir, task)
      expect(agent.prompt).not.toMatch(/PRIOR ROUND FEEDBACK/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('omits the feedback block when the feedback file is absent', async () => {
    const runDir = makeTaskTmpRunDir('FEAT1')
    try {
      const task = { feature_id: 'FEAT1', feature_classification: 'user_facing', phase4a_round: 1 }
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT1', runDir, task)
      expect(agent.prompt).not.toMatch(/PRIOR ROUND FEEDBACK/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('omits the feedback block when phase4a_round is a non-numeric string (treats NaN as 0)', async () => {
    const runDir = makeTaskTmpRunDir('FEAT1')
    try {
      // A feedback file exists — if the NaN guard were missing, Number('oops') = NaN
      // would bypass `currentRound <= 0` and incorrectly inject the preamble.
      writeFileSync(
        join(runDir, 'context', 'phase4a_round_feedback.md'),
        '---\nphase: phase4a\nround_failed: 1\n---\n\nSHOULD NOT APPEAR',
        'utf8',
      )
      const task = { feature_id: 'FEAT1', feature_classification: 'user_facing', phase4a_round: 'oops' }
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT1', runDir, task)
      expect(agent.prompt).not.toMatch(/PRIOR ROUND FEEDBACK/)
      expect(agent.prompt).not.toMatch(/SHOULD NOT APPEAR/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('omits the feedback block when phase4a_round is null (treats non-finite as 0)', async () => {
    const runDir = makeTaskTmpRunDir('FEAT1')
    try {
      writeFileSync(
        join(runDir, 'context', 'phase4a_round_feedback.md'),
        'SHOULD NOT APPEAR',
        'utf8',
      )
      const task = { feature_id: 'FEAT1', feature_classification: 'user_facing', phase4a_round: null }
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT1', runDir, task)
      expect(agent.prompt).not.toMatch(/PRIOR ROUND FEEDBACK/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('buildSinglePhaseReviewAgent round-feedback injection', () => {
  it('phase5a: prepends PRIOR ROUND FEEDBACK block when round > 0 and feedback file exists', async () => {
    const runDir = makeReviewTmpRunDir('FEAT1')
    try {
      const feedbackPath = join(runDir, 'context', 'phase5a_round_feedback.md')
      writeFileSync(feedbackPath, '---\nphase: phase5a\nround_failed: 1\n---\n\nMISSING ARTIFACT INVENTORY', 'utf8')
      const task = { feature_id: 'FEAT1', phase5a_round: 1 }
      const agent = await buildSinglePhaseReviewAgent('phase5a', 'FEAT1', runDir, task)
      expect(agent.prompt).toMatch(/PRIOR ROUND FEEDBACK — FIX THESE FIRST/)
      expect(agent.prompt).toMatch(/MISSING ARTIFACT INVENTORY/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase5a: omits the feedback block when round is 0 (first attempt)', async () => {
    const runDir = makeReviewTmpRunDir('FEAT1')
    try {
      const feedbackPath = join(runDir, 'context', 'phase5a_round_feedback.md')
      writeFileSync(feedbackPath, 'stale feedback from a prior run', 'utf8')
      const task = { feature_id: 'FEAT1' } // no phase5a_round
      const agent = await buildSinglePhaseReviewAgent('phase5a', 'FEAT1', runDir, task)
      expect(agent.prompt).not.toMatch(/PRIOR ROUND FEEDBACK/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase5a: omits the feedback block when round > 0 but the feedback file is absent', async () => {
    const runDir = makeReviewTmpRunDir('FEAT1')
    try {
      const task = { feature_id: 'FEAT1', phase5a_round: 2 }
      const agent = await buildSinglePhaseReviewAgent('phase5a', 'FEAT1', runDir, task)
      expect(agent.prompt).not.toMatch(/PRIOR ROUND FEEDBACK/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase5b: prepends PRIOR ROUND FEEDBACK block when round > 0 and feedback file exists', async () => {
    const runDir = makeReviewTmpRunDir('FEAT1')
    try {
      const feedbackPath = join(runDir, 'context', 'phase5b_round_feedback.md')
      writeFileSync(feedbackPath, '---\nphase: phase5b\nround_failed: 1\n---\n\nCHECKPOINT GAPS', 'utf8')
      const task = { feature_id: 'FEAT1', phase5b_round: 1 }
      const agent = await buildSinglePhaseReviewAgent('phase5b', 'FEAT1', runDir, task)
      expect(agent.prompt).toMatch(/PRIOR ROUND FEEDBACK — FIX THESE FIRST/)
      expect(agent.prompt).toMatch(/CHECKPOINT GAPS/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('buildSinglePhaseAgent round-feedback injection — phase4b and phase6', () => {
  it('phase4b: prepends PRIOR ROUND FEEDBACK when round > 0 and feedback file exists', async () => {
    const runDir = makeTaskTmpRunDir('FEAT1')
    try {
      // phase4b needs a phase4a draft to satisfy assertPhasePrerequisites
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), '# phase4a draft\n', 'utf8')
      writeFileSync(
        join(runDir, 'context', 'phase4b_round_feedback.md'),
        '---\nphase: phase4b\nround_failed: 1\n---\n\nCANONICAL LAYER MISSING',
        'utf8',
      )
      const task = { feature_id: 'FEAT1', phase4b_round: 1 }
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT1', runDir, task)
      expect(agent.prompt).toMatch(/PRIOR ROUND FEEDBACK — FIX THESE FIRST/)
      expect(agent.prompt).toMatch(/CANONICAL LAYER MISSING/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase4b: omits feedback block on round 0 (first attempt)', async () => {
    const runDir = makeTaskTmpRunDir('FEAT1')
    try {
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), '# phase4a draft\n', 'utf8')
      const task = { feature_id: 'FEAT1' } // no phase4b_round
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT1', runDir, task)
      expect(agent.prompt).not.toMatch(/PRIOR ROUND FEEDBACK/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase6: prepends PRIOR ROUND FEEDBACK when round > 0 and feedback file exists', async () => {
    const runDir = makeReviewTmpRunDir('FEAT1')
    try {
      // phase6 needs checkpoint_audit + checkpoint_delta + phase5b_r1 draft
      writeFileSync(join(runDir, 'context', 'checkpoint_audit_FEAT1.md'), '# audit\n', 'utf8')
      writeFileSync(join(runDir, 'context', 'checkpoint_delta_FEAT1.md'), '# delta\n', 'utf8')
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), '# phase5b draft\n', 'utf8')
      writeFileSync(
        join(runDir, 'context', 'phase6_round_feedback.md'),
        '---\nphase: phase6\nround_failed: 1\n---\n\nANALOG GATE MISPLACED',
        'utf8',
      )
      const task = { feature_id: 'FEAT1', phase6_round: 1 }
      const agent = await buildSinglePhaseAgent('phase6', 'FEAT1', runDir, task)
      expect(agent.prompt).toMatch(/PRIOR ROUND FEEDBACK — FIX THESE FIRST/)
      expect(agent.prompt).toMatch(/ANALOG GATE MISPLACED/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase6: omits feedback block on round 0 (first attempt)', async () => {
    const runDir = makeReviewTmpRunDir('FEAT1')
    try {
      writeFileSync(join(runDir, 'context', 'checkpoint_audit_FEAT1.md'), '# audit\n', 'utf8')
      writeFileSync(join(runDir, 'context', 'checkpoint_delta_FEAT1.md'), '# delta\n', 'utf8')
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), '# phase5b draft\n', 'utf8')
      const task = { feature_id: 'FEAT1' } // no phase6_round
      const agent = await buildSinglePhaseAgent('phase6', 'FEAT1', runDir, task)
      expect(agent.prompt).not.toMatch(/PRIOR ROUND FEEDBACK/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('buildSinglePhaseAgent — phase4b Journey Synthesis and draft Usage contract', () => {
  it('phase4b prompt requires Journey Synthesis preservation and forbids draft Usage', async () => {
    const dir = await makeFullRunDir('FEAT-JOURNEY')
    try {
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-JOURNEY', dir, {})
      expect(agent.prompt).toContain('Journey Synthesis Table')
      expect(agent.prompt).toContain('copied verbatim')
      expect(agent.prompt).toContain('Do not write `## Usage` inside the draft')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  // Task 2.5b: spec §3 dropped minScenariosPerCanonical to 1-with-justification
  // (runPhase.mjs postValidatePhase6 call site, Task 2.4) — the priority
  // budget, not a fixed per-layer floor, now bounds volume. The prompt must
  // no longer instruct agents toward the stale "= 2" / "split it, add a
  // second scenario" amplifier and must instead state the 1-with-justification
  // rule.
  it('phase6 prompt states the 1-with-justification canonical minimum, not the stale two-scenario rule', async () => {
    const dir = await makeFullRunDir('FEAT-PHASE6')
    try {
      await writeFile(join(dir, 'drafts', 'qa_plan_phase5b_r1.md'), '# draft\n')
      const agent = await buildSinglePhaseAgent('phase6', 'FEAT-PHASE6', dir, {})
      expect(agent.prompt).not.toContain('minScenariosPerCanonical = 2')
      expect(agent.prompt).toContain('minScenariosPerCanonical = 1')
      expect(agent.prompt).toMatch(/justif/i)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('round-tracked output paths', () => {
  it('phase4b attempt 3 uses r3 draft and r3 output summary', async () => {
    const dir = await makeFullRunDir('FEAT-R3')
    try {
      await writeFile(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# r1\n')
      await writeFile(join(dir, 'drafts', 'qa_plan_phase4b_r2.md'), '# r2\n')
      const task = {
        feature_id: 'FEAT-R3',
        latest_draft_phase: 'phase4b',
        latest_draft_path: 'drafts/qa_plan_phase4b_r2.md',
        phase4b_round: 2,
      }
      await writeFile(join(dir, 'task.json'), JSON.stringify(task), 'utf8')

      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-R3', dir, task)
      expect(agent.outputDraftPath).toBe(join(dir, 'drafts', 'qa_plan_phase4b_r3.md'))
      expect(agent.outputFile).toBe(join(dir, 'phase4b_output_r3.md'))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase5b attempt 3 uses r3 review output', async () => {
    const dir = await makeFullRunDir('FEAT-5B-R3')
    try {
      await writeFile(join(dir, 'drafts', 'qa_plan_phase5a_r2.md'), '# phase5a r2\n')
      const task = {
        feature_id: 'FEAT-5B-R3',
        latest_draft_phase: 'phase5a',
        latest_draft_path: 'drafts/qa_plan_phase5a_r2.md',
        phase5b_round: 2,
      }
      await writeFile(join(dir, 'task.json'), JSON.stringify(task), 'utf8')

      const agent = await buildSinglePhaseReviewAgent('phase5b', 'FEAT-5B-R3', dir, task)
      expect(agent.outputDraftPath).toBe(join(dir, 'drafts', 'qa_plan_phase5b_r3.md'))
      expect(agent.outputFile).toBe(join(dir, 'phase5b_review_output_r3.md'))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Cluster F — JOURNEY SYNTHESIS TABLE SYNC instruction in phase 4b / 5a / 6
// ─────────────────────────────────────────────────────────────────────────────

describe('phase 4b/5a/6 prompts include JOURNEY SYNTHESIS TABLE SYNC instruction', () => {
  it('phase4b prompt contains JOURNEY SYNTHESIS TABLE SYNC', async () => {
    const dir = await makeFullRunDir('FEAT-JST-4B')
    try {
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-JST-4B', dir, {})
      expect(agent.prompt).toContain('JOURNEY SYNTHESIS TABLE SYNC')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase5a prompt contains JOURNEY SYNTHESIS TABLE SYNC', async () => {
    const dir = await makeFullRunDir('FEAT-JST-5A')
    try {
      const agent = await buildSinglePhaseAgent('phase5a', 'FEAT-JST-5A', dir, {})
      expect(agent.prompt).toContain('JOURNEY SYNTHESIS TABLE SYNC')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase6 prompt contains JOURNEY SYNTHESIS TABLE SYNC', async () => {
    const dir = await makeFullRunDir('FEAT-JST-6')
    try {
      await writeFile(join(dir, 'drafts', 'qa_plan_phase5b_r1.md'), '# phase5b draft\n')
      const agent = await buildSinglePhaseAgent('phase6', 'FEAT-JST-6', dir, {})
      expect(agent.prompt).toContain('JOURNEY SYNTHESIS TABLE SYNC')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase4a prompt does NOT contain JOURNEY SYNTHESIS TABLE SYNC (only 4b/5a/6)', async () => {
    const dir = await makeFullRunDir('FEAT-JST-4A')
    try {
      const agent = await buildSinglePhaseAgent('phase4a', 'FEAT-JST-4A', dir, {})
      expect(agent.prompt).not.toContain('JOURNEY SYNTHESIS TABLE SYNC')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Merged from the colocated lib/promptBuilders.test.mjs (directory-restructure
// stage 1, commit 3) — same module under test, different scenarios. Its own
// run-dir helper is renamed makePromptAgentsRunDir (no seeded prerequisite
// files, unlike this file's makeRunDir/makeFullRunDir) to avoid colliding
// with the two helpers above; its own afterEach/tempDirs cleanup is additive
// (vitest composes multiple afterEach hooks in one file) and never touches
// the dirs the helpers above create.
// ─────────────────────────────────────────────────────────────────────────────

const mergedTempDirs = []

async function makePromptAgentsRunDir() {
  const runDir = await mkdtemp(join(tmpdir(), 'qa-plan-orch-'))
  mergedTempDirs.push(runDir)
  return runDir
}

afterEach(async () => {
  await Promise.all(mergedTempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('promptBuilders prompt extraction', () => {
  it('buildPhase1Agents returns non-empty prompts from normalized request payload', async () => {
    const runDir = await makePromptAgentsRunDir()
    const agents = await buildPhase1Agents(
      'BCIN-2681',
      runDir,
      { has_supporting_artifacts: false },
      { requested_source_families: ['jira', 'confluence'] }
    )

    expect(agents).toHaveLength(2)
    expect(agents[0].prompt).toBeTypeOf('string')
    expect(agents[0].prompt.length).toBeGreaterThan(0)
    expect(agents[1].prompt).toBeTypeOf('string')
    expect(agents[1].prompt.length).toBeGreaterThan(0)
  })

  it('buildSinglePhaseAgent returns non-empty prompt for phase3', async () => {
    const runDir = await makePromptAgentsRunDir()
    await mkdir(join(runDir, 'context'), { recursive: true })
    await writeFile(join(runDir, 'task.json'), JSON.stringify({ latest_draft_path: null }, null, 2))
    await writeFile(join(runDir, 'context', 'artifact_lookup_BCIN-2681.md'), '# artifact lookup\n')

    const agent = await buildSinglePhaseAgent('phase3', 'BCIN-2681', runDir, {})
    expect(agent.prompt).toBeTypeOf('string')
    expect(agent.prompt.length).toBeGreaterThan(0)
  })
})

describe('usage reporting instruction is appended to every phase prompt', () => {
  const featureId = 'BCIN-999'

  async function seedMinimalContext(runDir) {
    await mkdir(join(runDir, 'context'), { recursive: true })
    await mkdir(join(runDir, 'drafts'), { recursive: true })
    await writeFile(join(runDir, 'task.json'), JSON.stringify({ latest_draft_path: null }, null, 2))
    await writeFile(join(runDir, 'context', `artifact_lookup_${featureId}.md`), '# artifact lookup\n')
    await writeFile(join(runDir, 'context', `review_notes_${featureId}.md`), '# review notes\n')
    await writeFile(join(runDir, 'context', `review_delta_${featureId}.md`), '# review delta\n')
    await writeFile(join(runDir, 'context', `checkpoint_audit_${featureId}.md`), '# checkpoint audit\n')
    await writeFile(join(runDir, 'context', `checkpoint_delta_${featureId}.md`), '# checkpoint delta\n')
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), '# phase4a draft\n')
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), '# phase4b draft\n')
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), '# phase5a draft\n')
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), '# phase5b draft\n')
  }

  it('instruction block references ## Usage with input_tokens/output_tokens', () => {
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/## Usage/)
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/input_tokens/)
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/output_tokens/)
  })

  it.each(['jira', 'confluence', 'github', 'figma'])(
    'phase1 %s agent prompt ends with the instruction',
    async (family) => {
      const runDir = await makePromptAgentsRunDir()
      const agents = await buildPhase1Agents(
        featureId,
        runDir,
        { has_supporting_artifacts: false },
        { requested_source_families: [family] },
      )
      expect(agents[0].prompt).toContain(USAGE_REPORTING_INSTRUCTION)
    },
  )

  it.each(['phase3', 'phase4a', 'phase4b', 'phase6'])(
    '%s single-phase agent prompt contains the instruction',
    async (phaseId) => {
      const runDir = await makePromptAgentsRunDir()
      await seedMinimalContext(runDir)
      const agent = await buildSinglePhaseAgent(phaseId, featureId, runDir, {})
      expect(agent.prompt).toContain(USAGE_REPORTING_INSTRUCTION)
    },
  )

  it.each(['phase5a', 'phase5b'])(
    '%s review agent prompt contains the instruction',
    async (phaseId) => {
      const runDir = await makePromptAgentsRunDir()
      await seedMinimalContext(runDir)
      const agent = await buildSinglePhaseReviewAgent(phaseId, featureId, runDir, {})
      expect(agent.prompt).toContain(USAGE_REPORTING_INSTRUCTION)
    },
  )
})

// ADR 0026 replaced this block's original contract ("CDP attach only, no anonymous open
// fallback"). Opening a browser is no longer forbidden — it IS tier 2 — so what is pinned
// now is the rule that actually mattered: an unauthenticated page is never evidence.
describe('phase1 figma agent: agent-driven access, unauthenticated page is never evidence', () => {
  const figmaTask = {
    requested_source_families: ['figma'],
    seed_figma_url: 'https://www.figma.com/design/abc/Spec',
  }

  async function getFigmaPrompt() {
    const runDir = await makePromptAgentsRunDir()
    const agents = await buildPhase1Agents(
      'BCIN-123',
      runDir,
      { has_supporting_artifacts: false },
      figmaTask,
    )
    return agents[0].prompt
  }

  it('points to the ux-evidence-preflight reference for the capture flow rather than duplicating commands inline', async () => {
    const prompt = await getFigmaPrompt()
    expect(prompt).toMatch(/ux-evidence-preflight\.md/)
  })

  it('forbids capturing an unauthenticated/login-walled page as evidence', async () => {
    const prompt = await getFigmaPrompt()
    expect(prompt).toMatch(/unauthenticated|login wall|logged in/i)
  })

  it('never instructs the agent to attach or relaunch a debug-port Chrome (ADR 0026 §1)', async () => {
    const prompt = await getFigmaPrompt()
    expect(prompt).not.toMatch(/9222|remote-debugging|attach\s+--cdp/)
  })

  it('states phase 0.5 already gates Figma access and does not instruct a capture-unavailable placeholder', async () => {
    const prompt = await getFigmaPrompt()
    expect(prompt).toMatch(/phase 0\.5/i)
    expect(prompt).not.toContain('BROWSER_CAPTURE_UNAVAILABLE')
  })

  it('surfaces seed_figma_url so the agent knows which URL to navigate to', async () => {
    const prompt = await getFigmaPrompt()
    expect(prompt).toContain('https://www.figma.com/design/abc/Spec')
  })
})

describe('buildUxAccessProbePrompt (ADR 0026)', () => {
  const base = { figmaUrl: 'https://www.figma.com/design/abc/Spec', outputPath: '/run/ux_access_probe_BCIN-1.json', profileDir: '/home/u/.qa-skills/ux-browser-profile' }

  it('uses the in-app browser first, then reuses operator Chrome via MCP capped at one call', () => {
    const p = buildUxAccessProbePrompt(base)
    expect(p.indexOf('Tier 1 — use the authenticated Codex in-app browser')).toBeLessThan(p.indexOf('Tier 2 — reuse the operator\'s already-authenticated Chrome'))
    expect(p).toContain('list_connected_browsers')
    expect(p).toMatch(/AT MOST ONCE/)
  })

  it('tier 3 opens a HEADED browser on the persistent profile so a manual login survives --resume', () => {
    const p = buildUxAccessProbePrompt(base)
    expect(p).toContain('--headed')
    expect(p).toContain('--persistent')
    expect(p).toContain("--profile='/home/u/.qa-skills/ux-browser-profile'")
  })

  it('FQPO_UX_TIER=browser disables both reuse tiers outright', () => {
    const p = buildUxAccessProbePrompt({ ...base, tier: 'browser' })
    expect(p).toMatch(/Tier 1 and Tier 2 are DISABLED/)
    expect(p).not.toContain('list_connected_browsers')
  })

  it('attaches no debug port in either tier', () => {
    expect(buildUxAccessProbePrompt(base)).not.toMatch(/9222|remote-debugging|--cdp/)
  })

  it('tells the agent to report a login wall as a reached page, not a failure', () => {
    const p = buildUxAccessProbePrompt(base)
    expect(p).toMatch(/A login wall IS a reached page/)
    expect(p).toMatch(/do not try to log in/i)
  })

  it('names the output path and forbids fabricating markers', () => {
    const p = buildUxAccessProbePrompt(base)
    expect(p).toContain(base.outputPath)
    expect(p).toMatch(/[Nn]ever invent/)
  })

  // The orchestrator loop writes a subagent's RESPONSE over its output_file (SKILL.md,
  // "Resume / re-emit handshake"). A prompt that asked for a path or prose would therefore
  // destroy the artifact it just wrote, and the gate would report "never reached" for a
  // session that was in fact authenticated — the happy path would never pass in production.
  it('requires the JSON as the RESPONSE as well as the file, so the response cannot clobber it', () => {
    const p = buildUxAccessProbePrompt(base)
    expect(p).toMatch(/make it your entire final response/i)
    expect(p).toMatch(/writes your response over/i)
    expect(p).not.toMatch(/return its path/i)
  })

  // evaluateAuthMarkers ORs three markers; body text is the backstop for a wall that neither
  // bounces the path nor renders an email input. Truncating it would let such a wall score
  // as authenticated — a plan built from a login wall.
  it('sends bodyText whole — no truncation of the third auth marker', () => {
    expect(UX_MARKER_SNIPPET).not.toMatch(/slice\(/)
    expect(buildUxAccessProbePrompt(base)).toMatch(/verbatim.*do not shorten|do not shorten or summarize/i)
  })
})
