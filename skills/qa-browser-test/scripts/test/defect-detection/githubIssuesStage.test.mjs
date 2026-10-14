import { describe, it, expect } from 'vitest'
import { mkdtemp, writeFile, readFile, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { runGithubIssuesStage } from '../../lib/defect-detection/githubIssuesStage.mjs'

// ─── helpers ──────────────────────────────────────────────────────────────────

async function fileExists(p) {
  try { await access(p); return true } catch { return false }
}

function makeDefectLine(overrides = {}) {
  return JSON.stringify({
    detected_at: '2026-06-10T00:00:00.000Z',
    scenario_id: 'scenario-01',
    severity: 'high',
    title: 'Grid sort broken',
    fingerprint: 'fp-high-001',
    source: 'console',
    observed: 'Sort does nothing',
    expected: 'Grid re-sorts rows',
    evidence: { screenshot: 'screen.png' },
    triage_state: 'new',
    ...overrides,
  })
}

const oneSuggestionMd = [
  '# Improvements',
  '',
  '## 1. First',
  '<!-- suggestion-meta',
  'category: performance',
  'severity: minor',
  'suggested_issue_title: Fix first',
  '-->',
  '**Finding:** f1',
  '',
].join('\n')

const suggestions = [
  '# Improvements',
  '',
  '## 1. First',
  '<!-- suggestion-meta',
  'category: performance',
  'severity: minor',
  'suggested_issue_title: Fix first',
  '-->',
  '**Finding:** f1',
  '',
  '## 2. Second',
  '<!-- suggestion-meta',
  'category: reliability',
  'severity: significant',
  'suggested_issue_title: Fix second',
  '-->',
  '**Finding:** f2',
  '',
].join('\n')

const behavioralFinding = () => ({ schema_version: 'qbt-behavioral-finding/v1',
  fingerprint: 'a'.repeat(64), source: 'assertion',
  oracle: { description: 'Save persists', source_ref: 'spec.md#save' },
  expected_behavior: 'Save persists', observed_behavior: 'Save reset',
  reproduction_steps: ['Save', 'Reopen'], confirmation: 'candidate', occurrences: 1,
  scope: { environment_build: 'build-17', account: 'mstr1', prerequisite_ids: [] },
  claimed_scope: { environment_build: 'build-17', account: 'mstr1', prerequisite_ids: [] },
  sources: [{ candidate_source: 'assertion', result_path: 'scenarios/s1/result.json',
    evidence_refs: ['scenarios/s1/after.png'], execution: { run_id: 'R1',
      unit_kind: 'scenario', unit_id: 's1', generation: 1,
      source_fingerprint: 'b'.repeat(64) } }] })

// ─── defect pass ──────────────────────────────────────────────────────────────

describe('runGithubIssuesStage — defect pass', () => {
  it('keeps failed Stage 8 behavioral findings report-only and partial', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'defect-stage-'))
    try {
      const bytes = `${JSON.stringify(behavioralFinding())}\n`
      await writeFile(join(runDir, 'behavioral_findings.jsonl'), bytes)
      await writeFile(join(runDir, 'defect_candidates_triage.json'), JSON.stringify({
        behavioral_triage: { status: 'failed', store_sha256: sha256Bytes(bytes),
          store_cursor: 1, failures: [{ code: 'BEHAVIORAL_TRIAGE_FAILED' }] },
      }))

      await runGithubIssuesStage({ runId: 'R1', runDir, selectionInput: 'none', dryRun: true })

      const triage = JSON.parse(await readFile(join(runDir, 'product_defects_triage.json'), 'utf8'))
      expect(triage.behavioral_findings).toMatchObject({ report_only: true,
        availability: 'partial', counts: null, records: [] })
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('(a) defects present + gates OFF → writes triage with filing_decision.reason="file-defects-not-enabled", no issues filed', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'defect-stage-'))
    try {
      await writeFile(join(runDir, 'product_defects.jsonl'), makeDefectLine() + '\n', 'utf8')
      await runGithubIssuesStage({
        runId: 'R1',
        runDir,
        selectionInput: 'none',
        dryRun: true,
        fileDefects: false,
        defectsPrecisionMeasured: false,
      })
      const triage = JSON.parse(await readFile(join(runDir, 'product_defects_triage.json'), 'utf8'))
      expect(triage.filing_decision.file).toBe(false)
      expect(triage.filing_decision.reason).toBe('file-defects-not-enabled')
      const filed = JSON.parse(await readFile(join(runDir, 'product_defects_filed.json'), 'utf8'))
      expect(filed.filed).toEqual([])
      expect(filed.skipped).toBe('file-defects-not-enabled')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('(b) fileDefects ON but precisionMeasured OFF → reason="precision-gate-not-met", not filed', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'defect-stage-'))
    try {
      await writeFile(join(runDir, 'product_defects.jsonl'), makeDefectLine() + '\n', 'utf8')
      await runGithubIssuesStage({
        runId: 'R1',
        runDir,
        selectionInput: 'none',
        dryRun: true,
        fileDefects: true,
        defectsPrecisionMeasured: false,
      })
      const triage = JSON.parse(await readFile(join(runDir, 'product_defects_triage.json'), 'utf8'))
      expect(triage.filing_decision.reason).toBe('precision-gate-not-met')
      const filed = JSON.parse(await readFile(join(runDir, 'product_defects_filed.json'), 'utf8'))
      expect(filed.skipped).toBe('precision-gate-not-met')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('(c) fileDefects ON + precisionMeasured ON + dryRun → triage written, defects adapted + dry-run gh command, low-severity excluded', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'defect-stage-'))
    try {
      const highLine = makeDefectLine({ severity: 'high', fingerprint: 'fp-high', title: 'High severity defect' })
      const lowLine = makeDefectLine({ severity: 'low', fingerprint: 'fp-low', title: 'Low severity defect' })
      await writeFile(join(runDir, 'product_defects.jsonl'), highLine + '\n' + lowLine + '\n', 'utf8')
      await runGithubIssuesStage({
        runId: 'R1',
        runDir,
        selectionInput: 'none',
        dryRun: true,
        fileDefects: true,
        defectsPrecisionMeasured: true,
        defectSeverityGate: 'high',
      })
      const triage = JSON.parse(await readFile(join(runDir, 'product_defects_triage.json'), 'utf8'))
      // only high passes the gate
      expect(triage.gated).toBe(1)
      expect(triage.filing_decision.file).toBe(true)
      const filed = JSON.parse(await readFile(join(runDir, 'product_defects_filed.json'), 'utf8'))
      expect(filed.filed).toHaveLength(1)
      // dry-run produces a gh command string
      expect(filed.filed[0].dryRunCommand).toContain('gh issue create')
      expect(filed.filed[0].title).toBe('High severity defect')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('(d) no product_defects.jsonl → no triage artifact, suggestions path unaffected', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'defect-stage-'))
    try {
      // no product_defects.jsonl written
      await writeFile(join(runDir, 'improvement_suggestions.md'), oneSuggestionMd, 'utf8')
      await runGithubIssuesStage({
        runId: 'R1',
        runDir,
        selectionInput: 'all',
        dryRun: true,
        fileDefects: false,
        defectsPrecisionMeasured: false,
      })
      // triage file must NOT exist
      const triageExists = await fileExists(join(runDir, 'product_defects_triage.json'))
      expect(triageExists).toBe(false)
      // suggestions path still works
      const issued = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
      expect(issued.filed).toHaveLength(1)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('triage.total reflects total defects (pre-dedup), deduped reflects collapsed count', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'defect-stage-'))
    try {
      const line1 = makeDefectLine({ fingerprint: 'same-fp', detected_at: '2026-06-10T01:00:00.000Z' })
      const line2 = makeDefectLine({ fingerprint: 'same-fp', detected_at: '2026-06-10T02:00:00.000Z' })
      await writeFile(join(runDir, 'product_defects.jsonl'), line1 + '\n' + line2 + '\n', 'utf8')
      await runGithubIssuesStage({
        runId: 'R1', runDir, selectionInput: 'none', dryRun: true,
        fileDefects: false, defectsPrecisionMeasured: false,
      })
      const triage = JSON.parse(await readFile(join(runDir, 'product_defects_triage.json'), 'utf8'))
      expect(triage.total).toBe(2)
      expect(triage.deduped).toBe(1)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('(e) product_defects.jsonl present but all-malformed → minimal triage artifact (never silent)', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'defect-stage-'))
    try {
      // File exists but every line is corrupt → readDefects returns [] (skips malformed).
      // This must NOT be silently indistinguishable from a missing file (review finding b).
      await writeFile(join(runDir, 'product_defects.jsonl'), '{ not json\n{also bad\n', 'utf8')
      await runGithubIssuesStage({
        runId: 'R1', runDir, selectionInput: 'none', dryRun: true,
        fileDefects: false, defectsPrecisionMeasured: false,
      })
      const triage = JSON.parse(await readFile(join(runDir, 'product_defects_triage.json'), 'utf8'))
      expect(triage.total).toBe(0)
      expect(triage.filing_decision.reason).toBe('no-parseable-defects')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})

// ─── original suggestions tests ───────────────────────────────────────────────

describe('runGithubIssuesStage', () => {
  it('writes github_issues_filed.json with the selected issues (dry run)', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'github-stage-'))
    await writeFile(join(runDir, 'improvement_suggestions.md'), suggestions, 'utf8')
    await runGithubIssuesStage({
      runId: 'R1',
      runDir,
      selectionInput: 'all',
      dryRun: true,
    })
    const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
    expect(filed.filed).toHaveLength(2)
    expect(filed.failed).toEqual([])
    await rm(runDir, { recursive: true, force: true })
  })

  it('skips gracefully when improvement_suggestions.md is missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'github-stage-'))
    await runGithubIssuesStage({
      runId: 'R1',
      runDir,
      selectionInput: 'all',
      dryRun: true,
    })
    const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
    expect(filed).toEqual({ filed: [], failed: [], skipped: 'no-suggestions' })
    await rm(runDir, { recursive: true, force: true })
  })

  it('skips when selection is "none"', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'github-stage-'))
    await writeFile(join(runDir, 'improvement_suggestions.md'), suggestions, 'utf8')
    await runGithubIssuesStage({
      runId: 'R1',
      runDir,
      selectionInput: 'none',
      dryRun: true,
    })
    const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
    expect(filed).toEqual({ filed: [], failed: [], skipped: 'user-declined' })
    await rm(runDir, { recursive: true, force: true })
  })

  it('uses the default runReportRelPath when none is provided', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'github-stage-'))
    await writeFile(join(runDir, 'improvement_suggestions.md'), suggestions, 'utf8')
    await runGithubIssuesStage({ runId: 'RDEF', runDir, selectionInput: '1', dryRun: true })
    const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
    expect(filed.filed[0].dryRunCommand).toContain('output/qa-browser-test/RDEF/final_report.md')
    await rm(runDir, { recursive: true, force: true })
  })

  it('accepts a custom runReportRelPath and passes it through to the issue body', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'github-stage-'))
    await writeFile(join(runDir, 'improvement_suggestions.md'), suggestions, 'utf8')
    await runGithubIssuesStage({
      runId: 'R1',
      runDir,
      selectionInput: '1',
      dryRun: true,
      runReportRelPath: 'output/qa-plan-orchestrator/R1/plan.md',
    })
    const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
    expect(filed.filed[0].dryRunCommand).toContain('output/qa-plan-orchestrator/R1/plan.md')
    expect(filed.filed[0].dryRunCommand).not.toContain('qa-browser-test/R1/final_report.md')
    await rm(runDir, { recursive: true, force: true })
  })
})
