// #963: on simplified, XF selection runs before v5-outline and every selected
// pattern becomes an assignable outline item.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPhaseV5Outline } from '../../lib/outline/runPhaseV5Outline.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { cleanProposal } from './fixtures.mjs'

const FEATURE = 'BCIN-9963'
const dirs = []
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

const GOOD = {
  slug: 'xf_good_pattern', title: 'Good', type: 'cross_functional', tags: [], status: 'draft', score: 1, matchedTerms: [],
  body: '---\npattern_id: xf_good_pattern\ntitle: Good\ntarget_category: Core Functional Flows\napplies_when: x\nscenario_template: "tpl"\napplies_to_keywords: [bar]\n---\nbody',
}
const liveRetrieval = async () => ({ articles: [GOOD], rejectedArticles: [], warnings: [], status: 'ok' })

function seed() {
  const runDir = mkdtempSync(join(tmpdir(), 'xf-before-outline-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE, generator: 'simplified', has_ui: false, current_phase: 'phase_v5_analyze', jira_labels: [], jira_components: [] }))
  writeFileSync(join(runDir, 'run.json'), '{}')
  writeFileSync(join(runDir, 'coverage_brief.md'), '# Brief\n\nbar\n')
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ dimensions: [{ id: 'object-type', values: ['grid'] }] }))
  writeFileSync(join(runDir, 'coverage_brief.json'), JSON.stringify({ risks: [{ id: 'RISK-1', statement: 'save may drop filters' }] }))
  writeFileSync(join(runDir, 'context', `operator_checks_${FEATURE}.json`), JSON.stringify([{ id: 'OP-1', text: 'check with Library team' }]))
  // The qa-xf-auditor's materialized output for the one retrieved pattern.
  writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify({
    schema_version: 1, feature_key: FEATURE, reservoir_size: 1, reservoir_status: 'ok',
    verdicts: [{ pattern_id: 'xf_good_pattern', verdict: 'APPLIED', target_category: 'Core Functional Flows', scenarios: [] }],
  }))
  return runDir
}

const env = { FQPO_XF_AUDIT_ENABLED: 'true' }
const call = (runDir) => runPhaseV5Outline(FEATURE, runDir, env, { xf: { liveRetrieval } })

describe('XF selection before the outline (simplified)', () => {
  it('selects patterns first, writes xf_audit.json + summary, and makes each an outline item', async () => {
    const runDir = seed()
    await expect(call(runDir)).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    const selection = JSON.parse(readFileSync(join(runDir, 'context', `xf_selection_${FEATURE}.json`), 'utf8'))
    expect(selection.selected.map((p) => p.id)).toEqual(['xf_good_pattern'])
    expect(JSON.parse(readFileSync(join(runDir, 'xf_audit_summary.json'), 'utf8'))).toMatchObject({ schema_version: 1, applied: 1 })
    expect(existsSync(join(runDir, 'invariants.json'))).toBe(true)
    const manifestPrompt = readFileSync(join(runDir, 'context', `.orch-phase_v5_outline-plan-outline-${FEATURE}-manifest.json`), 'utf8')
    expect(manifestPrompt).toContain('XF:xf_good_pattern [xf_pattern]')
  })

  it('trips the outline gate when a selected pattern is assigned to no subcategory', async () => {
    const runDir = seed()
    await expect(call(runDir)).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    writeFileSync(join(runDir, 'context', 'plan_outline_proposal.json'), JSON.stringify(cleanProposal()))
    await expect(call(runDir)).rejects.toThrow(/HALT_OUTLINE_GATE[\s\S]*unassigned_evidence_item: Evidence item "XF:xf_good_pattern"/)
    const outline = readFileSync(join(runDir, 'plan_outline.md'), 'utf8')
    writeFileSync(join(runDir, 'plan_outline.md'), outline.replace('- Evidence: OP-1', '- Evidence: OP-1, XF:xf_good_pattern'))
    await expect(call(runDir)).resolves.toBeUndefined()
  })
})
