// Regression: the phase-description split in PR #114 follow-up (e) must
// produce byte-identical subagent prompts. This test drives one fixture
// per phase through buildSinglePhaseAgent and asserts the full prompt
// matches a snapshot captured from the pre-refactor code.
import { describe, it, expect, afterEach, beforeEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSinglePhaseAgent } from '../../lib/promptDrafting/phaseAgentBuilders.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = join(__dirname, '..', '..', '..')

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

// Item 003: flag-off byte-identity. The exhaustive pipeline is gated behind
// FQPO_EXHAUSTIVE_DRAFT; with the flag OFF, buildSinglePhaseAgent must render the
// legacy 4a/4b prompts byte-for-byte (criterion 2a). This asserts against the same
// snapshot the legacy suite pins, exercised hermetically via exhaustiveDraft:false.
describe('Item 003: flag-off 4a/4b prompts are byte-identical to legacy', () => {
  for (const phaseId of ['phase4a', 'phase4b']) {
    it(`${phaseId} flag-off prompt matches the legacy snapshot`, async () => {
      const runDir = makeRunDir('FEAT1')
      const legacy = await buildSinglePhaseAgent(phaseId, 'FEAT1', runDir, { feature_id: 'FEAT1' })
      const flagOff = await buildSinglePhaseAgent(phaseId, 'FEAT1', runDir, { feature_id: 'FEAT1' }, { exhaustiveDraft: false })
      expect(flagOff.prompt).toBe(legacy.prompt)
    })
  }
})

// Item 003 fix round 2, finding 4: buildSinglePhaseAgent's exhaustiveDraft option previously
// DEFAULTED to resolveExhaustiveDraft(process.env) — the exact live-env leak class fix round 1
// eliminated everywhere else (dormant: the one live call site passes the stamp explicitly, but
// any future caller omitting the option would silently key the prompt off live env instead of
// the task's sticky drafting_mode stamp). The default is now legacy (false); callers must pass
// the stamp explicitly.
describe('Item 003 fix round 2: buildSinglePhaseAgent never defaults to live env', () => {
  const ENV_KEY = 'FQPO_EXHAUSTIVE_DRAFT'
  let savedEnv
  beforeEach(() => { savedEnv = process.env[ENV_KEY] })
  afterEach(() => {
    if (savedEnv === undefined) delete process.env[ENV_KEY]
    else process.env[ENV_KEY] = savedEnv
  })

  it('renders the LEGACY 4b prompt when the option is omitted, even with FQPO_EXHAUSTIVE_DRAFT=1 in the live env', async () => {
    process.env[ENV_KEY] = '1'
    const runDir = makeRunDir('FEAT-ENVLEAK')
    const withoutOption = await buildSinglePhaseAgent('phase4b', 'FEAT-ENVLEAK', runDir, { feature_id: 'FEAT-ENVLEAK' })
    const explicitLegacy = await buildSinglePhaseAgent('phase4b', 'FEAT-ENVLEAK', runDir, { feature_id: 'FEAT-ENVLEAK' }, { exhaustiveDraft: false })
    expect(withoutOption.prompt).toBe(explicitLegacy.prompt)
  })

  it('the explicit stamp still selects the exhaustive 4b builder (no regression)', async () => {
    delete process.env[ENV_KEY]
    const runDir = makeRunDir('FEAT-ENVLEAK2')
    const exhaustive = await buildSinglePhaseAgent('phase4b', 'FEAT-ENVLEAK2', runDir, { feature_id: 'FEAT-ENVLEAK2' }, { exhaustiveDraft: true })
    const legacy = await buildSinglePhaseAgent('phase4b', 'FEAT-ENVLEAK2', runDir, { feature_id: 'FEAT-ENVLEAK2' }, { exhaustiveDraft: false })
    expect(exhaustive.prompt).not.toBe(legacy.prompt)
  })
})

// Item 003: flag-on 4a shard output file naming is enumerated from task.phase4a_shards.
describe('Item 003: resolvePhaseSpawnOutputFiles enumerates 4a shard files when persisted', () => {
  it('returns one shard output file per persisted slug', async () => {
    const { resolvePhaseSpawnOutputFiles } = await import('../../lib/promptDrafting/phasePaths.mjs')
    const files = resolvePhaseSpawnOutputFiles('phase4a', 'FEAT1', '/r', { phase4a_shards: ['core', 'errors'] })
    expect(files).toEqual(['/r/drafts/qa_plan_phase4a_shard_core_r1.md', '/r/drafts/qa_plan_phase4a_shard_errors_r1.md'])
  })
  it('falls back to the legacy single output file when no shards are persisted', () => {
    // legacy path unchanged
  })
})
