// Characterization tests for the feature-context-bundle loader extracted out
// of runPhase4_5.mjs (batch-6): resolves the phase4b draft, reads the
// optional prior-audit/coverage-ledger/source-family inputs, builds the
// §6.2 feature_context_bundle, and writes the xf_feature_keyword_bag.json
// debug artifact — the exact composition runPhase4_5.mjs performed inline.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadFeatureContextBundle } from '../../lib/xfAudit/loadXfFeatureContext.mjs'

let dirs = []
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function seedRunDir(featureId, draftText) {
  const runDir = mkdtempSync(join(tmpdir(), 'xf-context-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), draftText)
  return runDir
}

describe('loadFeatureContextBundle', () => {
  it('resolves the phase4b draft as the phase4_5 baseline and returns it verbatim', async () => {
    const featureId = 'TEST-CTX-1'
    const runDir = seedRunDir(featureId, '# Plan\n\nsome content\n')
    const task = { jira_labels: [], jira_components: [] }
    const { draftMarkdown } = await loadFeatureContextBundle({ featureId, runDir, task })
    expect(draftMarkdown).toBe('# Plan\n\nsome content\n')
  })

  it('priorXfAuditRaw is null when no xf_audit.json exists yet', async () => {
    const featureId = 'TEST-CTX-2'
    const runDir = seedRunDir(featureId, '# Plan\n')
    const task = { jira_labels: [], jira_components: [] }
    const { priorXfAuditRaw } = await loadFeatureContextBundle({ featureId, runDir, task })
    expect(priorXfAuditRaw).toBeNull()
  })

  it('priorXfAuditRaw carries the raw text of an existing xf_audit.json', async () => {
    const featureId = 'TEST-CTX-3'
    const runDir = seedRunDir(featureId, '# Plan\n')
    writeFileSync(join(runDir, 'xf_audit.json'), '{"schema_version":1,"verdicts":[]}')
    const task = { jira_labels: [], jira_components: [] }
    const { priorXfAuditRaw } = await loadFeatureContextBundle({ featureId, runDir, task })
    expect(priorXfAuditRaw).toBe('{"schema_version":1,"verdicts":[]}')
  })

  it('writes xf_feature_keyword_bag.json mirroring the built feature_keyword_bag_report', async () => {
    const featureId = 'TEST-CTX-4'
    const runDir = seedRunDir(featureId, '# Plan\n\n## Core Functional Flows\n- dashboard sorting scenario\n')
    const task = { jira_labels: ['sorting'], jira_components: [], feature_summary: 'Sort the dashboard grid' }
    const { featureContextBundle } = await loadFeatureContextBundle({ featureId, runDir, task })
    const written = JSON.parse(readFileSync(join(runDir, 'xf_feature_keyword_bag.json'), 'utf8'))
    expect(written).toEqual({
      schema_version: 1,
      feature_key: featureId,
      sources_used: featureContextBundle.feature_keyword_bag_report.sources_used,
      keywords: featureContextBundle.feature_keyword_bag_report.keywords,
      keyword_count: featureContextBundle.feature_keyword_bag_report.keyword_count,
    })
    expect(written.keywords).toContain('sorting')
  })
})
