import { describe, expect, it } from 'vitest'
import { buildRunDetail } from '../dashboard/viewModel.mjs'

const SHA = 'a15a655f0c8ced19bbd742e3f4b41b40201ed026a46c15b00e09494b9cec343f'
const RUN = '/main/output/qa-plan-orchestrator/BCVE-8232/runs/r1'

const attempt = (stage, n = 1, over = {}) => ({
  attempt: n,
  key: `${stage}::${n}`,
  outcome: 'closed',
  traced: true,
  opened_at: '2026-08-19T06:00:00.000Z',
  ended_at: '2026-08-19T06:01:00.000Z',
  duration_ms: 60000,
  steps: { ok: 1, failed: 0, skipped: 0 },
  gates: { pass: 0, fail: 0, not_yet_evaluated: 0 },
  artifacts: { declared_in: 0, declared_out: 1, missing_out: 0 },
  llm_calls: { total: 0, without_output: 0 },
  ...over,
})

const stage = (id, index) => ({
  gate: id, stage: id, index, post_completion: false, ran: true, outcome: 'closed',
  attempts: [attempt(id)],
})

const report = {
  report_schema_version: 1,
  generated_at: '2026-08-19T07:00:00.000Z',
  run: {
    skill: 'qa-plan-orchestrator',
    feature: 'BCVE-8232',
    run_id: '20260819T053939Z-744b751c',
    status: 'finalized',
    provenance: { version_at_start: '0.1.0', git_sha: 'deadbeef', flags: [] },
  },
  stages: [stage('phase1', 0), stage('phase7', 1)],
  units: [],
  artifacts: [
    {
      path: `${RUN}/context/github_diff_BCVE-8232.md`,
      rel_path: 'context/github_diff_BCVE-8232.md',
      declared: true, present: true, bytes: 8112, sha256: SHA, directions: ['out'], missing: false,
      touched_by: [{ key: 'phase1::1', direction: 'out', ts: '2026-08-19T05:40:00.000Z' }],
    },
    {
      path: `${RUN}/.staging/wiki/qa-plan-orchestrator/BCVE-8232/context/github_diff_BCVE-8232.md`,
      rel_path: '.staging/wiki/qa-plan-orchestrator/BCVE-8232/context/github_diff_BCVE-8232.md',
      declared: true, present: true, bytes: 8112, sha256: SHA, directions: ['out'], missing: false,
      touched_by: [{ key: 'phase7::1', direction: 'out', ts: '2026-08-19T06:50:00.000Z' }],
    },
    {
      path: `${RUN}/qa_plan_final.md`,
      rel_path: 'qa_plan_final.md',
      declared: true, present: true, bytes: 200, sha256: 'abc', directions: ['out'], missing: false,
      touched_by: [{ key: 'phase7::1', direction: 'out', ts: '2026-08-19T06:51:00.000Z' }],
    },
  ],
  llm_calls: [],
  errors: { failed_stages: [], gate_failures: [], steps_by_path: [] },
  metrics: {},
  completeness: { verdict: 'pass', evaluated: true, reason: null, violations: [] },
}

const phaseOf = (detail, id) => detail.phases.find((row) => row.stage === id)

describe('buildRunDetail — copy exclusion on phase outputs', () => {
  it('does not list a wiki-staging clone of github_diff as a Phase 7 output', () => {
    const detail = buildRunDetail({ report })
    const names = phaseOf(detail, 'phase7').artifacts.out.map((row) => row.name)
    expect(names).toContain('qa_plan_final.md')
    expect(names).not.toContain('github_diff_BCVE-8232.md')
  })

  it('lists that clone as a Phase 7 input instead', () => {
    const detail = buildRunDetail({ report })
    expect(phaseOf(detail, 'phase7').artifacts.in.map((row) => row.name))
      .toContain('github_diff_BCVE-8232.md')
  })

  it('still lists github_diff as the Phase 1 output that wrote it', () => {
    const detail = buildRunDetail({ report })
    expect(phaseOf(detail, 'phase1').artifacts.out.map((row) => row.name))
      .toEqual(['github_diff_BCVE-8232.md'])
  })

  it('keeps the staging clone on the artifact panel as diagnostic', () => {
    const detail = buildRunDetail({ report })
    const clone = detail.artifacts.find((row) => String(row.path).includes('.staging/wiki/'))
    expect(clone).toMatchObject({ name: 'github_diff_BCVE-8232.md' })
  })
})
