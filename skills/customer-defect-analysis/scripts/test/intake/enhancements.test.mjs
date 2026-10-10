import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { ORCHESTRATOR_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { decideIntakeMode } from '../../lib/intake/mode-routing.mjs'
import { decideDiagnosis } from '../../lib/diagnosis/rca-gate.mjs'
import { assertWorkflowArtifacts } from '../../lib/publish/workflow-preflight.mjs'

const snapshot = { key: 'BI-1421', fields: { project: { key: 'BI' }, issuetype: { name: 'Story' },
  summary: 'Grouped visualizations in Google Sheets add-in', description: 'Customer requests new grouping capability' },
  scopeAssessment: { verdict: 'needs-scope-review', reason: 'Missing confirmed ownership',
    managedProject: null, evidenceRefs: [], sourceRevision: 'rev1', policyVersion: 'customer-bi-live-v1' } }

function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'bi-analysis-'))
  mkdirSync(join(root, 'ticket'))
  mkdirSync(join(root, 'analysis'))
  writeFileSync(join(root, 'ticket/jira.json'), JSON.stringify(snapshot))
  return root
}

describe('BI individual enhancement analysis', () => {
  it('routes captured customer Story identity to review rather than technical RCA', () => {
    const decision = decideIntakeMode({ signals: { web: ['ticket/jira.json'] }, issue: snapshot })
    expect(decision).toMatchObject({ mode: 'artifact-only', issueIdentity: {
      issueKey: 'BI-1421', project: 'BI', issueType: 'Story', customerIssueKind: 'enhancement',
      scopeAssessment: snapshot.scopeAssessment } })
    expect(decision.rationale).toMatch(/enhancement.*review/i)
    expect(decideDiagnosis({ ...decision, inhouseStatus: 'reproduced-confirmed' }).start).toBe(false)
    expect(decideDiagnosis({ mode: 'reproduce-and-diagnose', issue: snapshot,
      inhouseStatus: 'reproduced-confirmed' }).start).toBe(false)
  })
  it('keeps BI init fact-free and preserves an existing enhancement draft', () => {
    const root = mkdtempSync(join(tmpdir(), 'bi-init-'))
    try {
      const script = new URL('../../run.sh', import.meta.url).pathname
      const run = () => spawnSync('bash', [script, 'init', 'BI-1421'], {
        encoding: 'utf8', timeout: ORCHESTRATOR_TIMEOUT_MS,
        env: { ...process.env, CDA_OUTPUT_ROOT: root } })
      expect(run().status).toBe(0)
      const path = join(root, 'BI-1421/analysis/jira-comment.md')
      const draft = '# BI-1421 customer enhancement review'
      writeFileSync(path, draft)
      expect(run().status).toBe(0)
      expect(readFileSync(path, 'utf8')).toBe(draft)
    } finally { rmSync(root, { recursive: true, force: true }) }
  // Two whole run.sh children need 2 x 120s plus the policy's 5s setup headroom.
  }, ORCHESTRATOR_TIMEOUT_MS * 2 + 5000)
  it('rejects causal claims for a captured enhancement even from an older ledger', () => {
    const root = workspace()
    try {
      expect(() => assertWorkflowArtifacts({ analysisDir: join(root, 'analysis'),
        ledger: { schemaVersion: 1, changeStatus: 'proven-regression', causalStatus: 'established' },
        markdown: '## Investigation result\nBI-1421 is a proven regression.' }))
        .toThrow(/enhancement/i)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
})
