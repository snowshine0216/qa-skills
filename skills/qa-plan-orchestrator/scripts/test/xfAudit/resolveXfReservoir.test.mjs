// Characterization tests for the reservoir-resolution leaf extracted out of
// runPhase4_5.mjs (batch-6): retrieves + projects + partitions the XF
// reservoir, and short-circuits with a written empty-audit + draft +
// invariants.json when the reservoir is empty or the retrieval failed —
// exactly the behavior the pre-existing
// scripts/test/cliMatrix.runPhase4_5.test.mjs subprocess suite and
// scripts/test/runPhase4_5.emptyReservoirInvariants.test.mjs already pin at
// the runPhase4_5 entrypoint. Real KNOWLEDGE_DIR fixtures (minimum mocks) —
// mirrors cliMatrix.runPhase4_5.test.mjs's seedUniversalKnowledgeDir.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'
import { resolveProjectedReservoir } from '../../lib/xfAudit/resolveXfReservoir.mjs'

const PHASE_GATE = 'phase_4_5_xf_audit'

let dirs = []
let savedEnv
beforeEach(() => { savedEnv = { ...process.env } })
afterEach(() => {
  process.env = savedEnv
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

function tempDir(prefix) {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}

function seedUniversalKnowledgeDir() {
  const kdir = tempDir('resxfres-kdir-')
  mkdirSync(join(kdir, 'cross_functional'), { recursive: true })
  writeFileSync(join(kdir, 'cross_functional', 'xf_universal_test_pattern.md'), [
    '---',
    'pattern_id: xf_universal_test_pattern',
    'title: Universal test pattern',
    'applies_when: always for this fixture',
    'scenario_template: "Do the thing. Expectation: it works."',
    'target_category: Core Functional Flows',
    'applies_to_feature_keywords: []',
    'type: cross_functional',
    'status: reviewed',
    '---',
    '',
    '## What this pattern is',
    '',
  ].join('\n'))
  return kdir
}

function seedGovernedKnowledgeDir() {
  const kdir = tempDir('resxfres-governed-kdir-')
  mkdirSync(join(kdir, 'cross_functional'), { recursive: true })
  const article = ({ slug, status, availableAt, sourceFeature }) => [
    '---',
    `pattern_id: ${slug}`,
    `title: ${slug}`,
    'applies_when: always for this fixture',
    'scenario_template: "Do the thing. Expectation: it works."',
    'target_category: Core Functional Flows',
    'applies_to_feature_keywords: []',
    'type: cross_functional',
    `status: ${status}`,
    `available_at: ${availableAt}`,
    `source_feature: ${sourceFeature}`,
    '---', '', '## Pattern', '',
  ].join('\n')
  writeFileSync(join(kdir, 'cross_functional', 'xf_approved.md'), article({ slug: 'xf_approved', status: 'reviewed', availableAt: '2026-08-01T00:00:00Z', sourceFeature: 'OTHER-1' }))
  writeFileSync(join(kdir, 'cross_functional', 'xf_future.md'), article({ slug: 'xf_future', status: 'reviewed', availableAt: '2026-08-05T00:00:00Z', sourceFeature: 'OTHER-2' }))
  writeFileSync(join(kdir, 'cross_functional', 'xf_draft.md'), article({ slug: 'xf_draft', status: 'draft', availableAt: '2026-08-01T00:00:00Z', sourceFeature: 'OTHER-3' }))
  writeFileSync(join(kdir, 'cross_functional', 'xf_same_feature.md'), article({ slug: 'xf_same_feature', status: 'reviewed', availableAt: '2026-08-01T00:00:00Z', sourceFeature: 'TEST-RES-5' }))
  return kdir
}

async function makeState(featureId, runDir) {
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId, jira_labels: [], jira_components: [] }, null, 2))
  writeFileSync(join(runDir, 'run.json'), '{}')
  return loadState(featureId, runDir)
}

function featureContextBundle(overrides = {}) {
  return { feature_keyword_bag: new Set(['sorting']), ...overrides }
}

describe('resolveProjectedReservoir', () => {
  it('uses the frozen reservoir provider and leaves the live retrieval sentinel untouched', async () => {
    const featureId = 'TEST-RES-FROZEN'
    const runDir = tempDir('resxfres-frozen-run-')
    const state = await makeState(featureId, runDir)
    const result = await resolveProjectedReservoir({
      featureContextBundle: featureContextBundle(), featureId, runDir, draftMarkdown: '# Plan\n', state,
      startedAt: Date.now(), PHASE_GATE, liveRetrieval: () => { throw new Error('LIVE_RETRIEVAL_TOUCHED') },
      readRuntime: async () => ({ families: { xf_knowledge: { status: 'frozen', files: [{ target_path: 'context/xf.json' }] } } }),
      frozenProvider: async () => ({ status: 'ok', articles: [] }), log: () => {},
    })
    expect(result.handled).toBe(true)
  })

  it('selects the valid feature projection when the frozen family also contains a raw capture envelope', async () => {
    const featureId = 'TEST-RES-FROZEN-PROJECTION'
    const runDir = tempDir('resxfres-frozen-projection-run-')
    const state = await makeState(featureId, runDir)
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'xf_knowledge.json'), JSON.stringify({
      family: 'xf_knowledge',
      provider: { terminal_status: 'complete', articles: [] },
    }))
    writeFileSync(join(runDir, 'context', `xf_knowledge_${featureId}.json`), JSON.stringify({ articles: [] }))

    const result = await resolveProjectedReservoir({
      featureContextBundle: featureContextBundle(), featureId, runDir, draftMarkdown: '# Plan\n', state,
      startedAt: Date.now(), PHASE_GATE, liveRetrieval: () => { throw new Error('LIVE_RETRIEVAL_TOUCHED') },
      readRuntime: async () => ({ families: { xf_knowledge: { status: 'frozen', files: [
        { target_path: 'context/xf_knowledge.json' },
        { target_path: `context/xf_knowledge_${featureId}.json` },
      ] } } }),
      log: () => {},
    })

    expect(result.handled).toBe(true)
    expect(JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8')).reservoir_status).toBe('empty')
  })

  it('fails closed rather than calling live retrieval when frozen XF selection is absent', async () => {
    const featureId = 'TEST-RES-FROZEN-GAP'
    const runDir = tempDir('resxfres-frozen-gap-')
    const state = await makeState(featureId, runDir)
    await expect(resolveProjectedReservoir({
      featureContextBundle: featureContextBundle(), featureId, runDir, draftMarkdown: '# Plan\n', state,
      startedAt: Date.now(), PHASE_GATE, liveRetrieval: () => { throw new Error('LIVE_RETRIEVAL_TOUCHED') },
      readRuntime: async () => ({ families: { xf_knowledge: { status: 'not_applicable', reason: 'missing' } } }),
    })).rejects.toThrow('FROZEN_EVIDENCE_GAP')
  })

  it('fails closed on a malformed truthy frozen XF provider result', async () => {
    const featureId = 'TEST-RES-FROZEN-MALFORMED'
    const runDir = tempDir('resxfres-frozen-malformed-')
    const state = await makeState(featureId, runDir)
    await expect(resolveProjectedReservoir({
      featureContextBundle: featureContextBundle(), featureId, runDir, draftMarkdown: '# Plan\n', state,
      startedAt: Date.now(), PHASE_GATE, liveRetrieval: () => { throw new Error('LIVE_RETRIEVAL_TOUCHED') },
      readRuntime: async () => ({ families: { xf_knowledge: { status: 'frozen', files: [{ target_path: 'context/xf.json' }] } } }),
      frozenProvider: async () => ({}),
    })).rejects.toThrow('FROZEN_EVIDENCE_GAP')
  })

  it('a non-empty (universal) reservoir returns handled:false with one projected entry, no state save', async () => {
    const featureId = 'TEST-RES-1'
    const runDir = tempDir('resxfres-run-')
    const state = await makeState(featureId, runDir)
    process.env.KNOWLEDGE_DIR = seedUniversalKnowledgeDir()
    const result = await resolveProjectedReservoir({
      featureContextBundle: featureContextBundle(), featureId, runDir,
      draftMarkdown: '# Plan\n', state, startedAt: Date.now(), PHASE_GATE,
    })
    expect(result.handled).toBe(false)
    expect(result.projectedReservoir).toHaveLength(1)
    expect(existsSync(join(runDir, 'xf_audit.json'))).toBe(false)
  })

  it('an empty catalog (0 articles) short-circuits: writes reservoir_status "empty", advances state, PHASE_4_5_COMPLETE logged', async () => {
    const featureId = 'TEST-RES-2'
    const runDir = tempDir('resxfres-run-')
    const state = await makeState(featureId, runDir)
    const kdir = tempDir('resxfres-empty-kdir-')
    writeFileSync(join(kdir, '_catalog.json'), JSON.stringify({ schema_version: 1, entries: [] }))
    process.env.KNOWLEDGE_DIR = kdir
    const logs = []
    const result = await resolveProjectedReservoir({
      featureContextBundle: featureContextBundle(), featureId, runDir,
      draftMarkdown: '# Plan\n', state, startedAt: Date.now(), PHASE_GATE, log: (m) => logs.push(m),
    })
    expect(result.handled).toBe(true)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('empty')
    expect(audit.verdicts).toEqual([])
    expect(existsSync(join(runDir, 'invariants.json'))).toBe(true)
    expect(logs.at(-1)).toBe('PHASE_4_5_COMPLETE')
    const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(savedTask.current_phase).toBe(PHASE_GATE)
  })

  it('a genuinely unavailable KNOWLEDGE_DIR short-circuits with reservoir_status "failed" and a reservoir_failure', async () => {
    const featureId = 'TEST-RES-3'
    const runDir = tempDir('resxfres-run-')
    const state = await makeState(featureId, runDir)
    process.env.KNOWLEDGE_DIR = join(runDir, 'no-such-knowledge-dir')
    const logs = []
    const result = await resolveProjectedReservoir({
      featureContextBundle: featureContextBundle(), featureId, runDir,
      draftMarkdown: '# Plan\n', state, startedAt: Date.now(), PHASE_GATE, log: (m) => logs.push(m),
    })
    expect(result.handled).toBe(true)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure).toBeTruthy()
    expect(logs.some((l) => l.includes('[phase4.5] reservoir failed:'))).toBe(true)
    expect(logs.at(-1)).toBe('PHASE_4_5_COMPLETE')
  })

  it('FQPO_XF_RESERVOIR_OPTIONAL=1 downgrades a failed retrieval to "empty" with no reservoir_failure key', async () => {
    const featureId = 'TEST-RES-4'
    const runDir = tempDir('resxfres-run-')
    const state = await makeState(featureId, runDir)
    process.env.KNOWLEDGE_DIR = join(runDir, 'no-such-knowledge-dir')
    process.env.FQPO_XF_RESERVOIR_OPTIONAL = '1'
    const result = await resolveProjectedReservoir({
      featureContextBundle: featureContextBundle(), featureId, runDir,
      draftMarkdown: '# Plan\n', state, startedAt: Date.now(), PHASE_GATE, log: () => {},
    })
    expect(result.handled).toBe(true)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('empty')
    expect(audit.reservoir_failure).toBeUndefined()
  })

  it('filters draft, future, and same-feature lineage before Phase 4.5 projection', async () => {
    const featureId = 'TEST-RES-5'
    const runDir = tempDir('resxfres-run-')
    const state = await makeState(featureId, runDir)
    state.task.knowledge_as_of = '2026-08-03T00:00:00Z'
    process.env.KNOWLEDGE_DIR = seedGovernedKnowledgeDir()

    const result = await resolveProjectedReservoir({
      featureContextBundle: featureContextBundle(), featureId, runDir,
      draftMarkdown: '# Plan\n', state, startedAt: Date.now(), PHASE_GATE,
    })

    expect(result.handled).toBe(false)
    expect(result.projectedReservoir.map(entry => entry.pattern_id)).toEqual(['xf_approved'])
  })
})
