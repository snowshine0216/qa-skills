// Render input built from the qa-review/v1 golden example run (lib/qa-review/tests/fixtures).
import { loadCases, loadSummary } from '../../../../../../lib/qa-review/tests/fixtures/exampleRun.mjs'

export const exampleProfile = Object.freeze({
  id: 'afternoon',
  title: 'Afternoon',
  adapter: 'wdio-jenkins',
  timeZone: 'Asia/Shanghai',
  sources: [{ kind: 'jenkins-view', name: 'LibraryHome' }, { kind: 'jenkins-view', name: 'ReportEditor' }],
  testRepo: { branch: 'm2021' },
  spectre: { baseUrl: 'http://spectre.example.test:3000' },
})

export const exampleInput = (extra = {}) => {
  const s = loadSummary()
  return {
    profile: exampleProfile,
    run: {
      runId: s.runId,
      reviewDate: s.reviewDate,
      timeZone: s.timeZone,
      phases: s.phases.filter((p) => p.name !== 'render'),
      gather: { children: [], childBuilds: [] },
    },
    snapshots: s.jobs,
    cases: loadCases().map((x) => x.kase),
    qe: 'Example QE',
    times: { startedAt: '2026-11-20T02:07:00Z', endedAt: '2026-11-20T02:10:00Z' },
    ...extra,
  }
}
