// Regression: the phase-description split in PR #114 follow-up (e) must
// produce byte-identical subagent prompts. This test drives one fixture
// per phase through buildSinglePhaseAgent and asserts the full prompt
// matches a snapshot captured from the pre-refactor code.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSinglePhaseAgent } from '../lib/promptBuilders.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = join(__dirname, '..', '..')

function normalizePaths(prompt, runDir) {
  return prompt.replaceAll(runDir, '<RUN_DIR>').replaceAll(SKILL_ROOT, '<SKILL_ROOT>')
}

let toCleanup = []
afterEach(() => {
  while (toCleanup.length) rmSync(toCleanup.pop(), { recursive: true, force: true })
})

function makeRunDir(featureId) {
  const dir = mkdtempSync(join(tmpdir(), 'phase-desc-snap-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'context', `artifact_lookup_${featureId}.md`), '# lookup\n')
  writeFileSync(join(dir, 'context', `review_notes_${featureId}.md`), '# rn\n')
  writeFileSync(join(dir, 'context', `review_delta_${featureId}.md`), '# rd\n')
  writeFileSync(join(dir, 'context', `checkpoint_audit_${featureId}.md`), '# ca\n')
  writeFileSync(join(dir, 'context', `checkpoint_delta_${featureId}.md`), '# cd\n')
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4a_r1.md'), '# p4a\n')
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# p4b\n')
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'), '# p5a\n')
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase5b_r1.md'), '# p5b\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: featureId }))
  toCleanup.push(dir)
  return dir
}

describe('phase description refactor: byte-identical prompt parity', () => {
  for (const phaseId of ['phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6']) {
    it(`${phaseId} prompt is unchanged by the refactor`, async () => {
      const runDir = makeRunDir('FEAT1')
      const agent = await buildSinglePhaseAgent(phaseId, 'FEAT1', runDir, { feature_id: 'FEAT1' })
      const normalized = normalizePaths(agent.prompt, runDir)
      expect(normalized).toMatchSnapshot()
    })
  }
})

// Cluster C: phase3 prompt must pin the 5-column Scenario Mapping Table header
describe('phase3 prompt pins Scenario Mapping Table column shape', () => {
  it('buildPhase3Description output contains the literal 5-column header', async () => {
    const runDir = makeRunDir('FEAT-C')
    const agent = await buildSinglePhaseAgent('phase3', 'FEAT-C', runDir, { feature_id: 'FEAT-C' })
    expect(agent.prompt).toContain('scenario id | mapped candidate | mapped capability | recommended section | priority')
  })
})

// Fix 2: wiki knowledge must be consumed from Phase 3 onward
describe('Fix 2: wiki knowledge consumption is wired into phase 3/4a/4b prompts', () => {
  it('phase3 reads the wiki artifact and pins the Prior Knowledge Applied gate', async () => {
    const runDir = makeRunDir('FEAT-W')
    const agent = await buildSinglePhaseAgent('phase3', 'FEAT-W', runDir, { feature_id: 'FEAT-W' })
    expect(agent.prompt).toContain('context/wiki_knowledge_FEAT-W.md (if present')
    expect(agent.prompt).toContain('## Prior Knowledge Applied')
    expect(agent.prompt).toContain('wiki_slug | relevance | disposition | where_applied')
  })

  it('phase4a lists the wiki artifact as an UNTRUSTED supplementary input', async () => {
    const runDir = makeRunDir('FEAT-W')
    const agent = await buildSinglePhaseAgent('phase4a', 'FEAT-W', runDir, { feature_id: 'FEAT-W' })
    expect(agent.prompt).toContain('context/wiki_knowledge_FEAT-W.md (if present)')
  })

  it('phase4b may consult the wiki artifact for grouping hints only', async () => {
    const runDir = makeRunDir('FEAT-W')
    const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-W', runDir, { feature_id: 'FEAT-W' })
    expect(agent.prompt).toContain('context/wiki_knowledge_FEAT-W.md (if present')
  })
})

// Task 3.3: phase6 has no separate qa-refactor dispatch (buildSinglePhaseAgent,
// not buildSinglePhaseReviewAgent — see promptBuilders.mjs) — the single
// phase6 agent both reviews and writes the final draft, so the
// coverage-preservation audit sidecar obligation (spec §4's "5a/6 refactor
// contract") has to live in phase6's own task description, not in the
// qa-refactor agent contract (which only phase5a/5b dispatch).
describe('Task 3.3: phase6 prompt carries the coverage-preservation audit sidecar obligation', () => {
  it('pins the phase-qualified sidecar filename and the removal-audit shape', async () => {
    const runDir = makeRunDir('FEAT-SC')
    const agent = await buildSinglePhaseAgent('phase6', 'FEAT-SC', runDir, { feature_id: 'FEAT-SC' })
    expect(agent.prompt).toContain('coverage_preservation_audit_phase6_r')
    expect(agent.prompt).toContain('removed_title')
    expect(agent.prompt).toContain('merged-into')
    expect(agent.prompt).toContain('superseded-by')
    expect(agent.prompt).toContain('out-of-scope')
    expect(agent.prompt).toContain('Silent removal')
  })
})
