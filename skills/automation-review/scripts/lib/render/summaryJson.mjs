// review-summary.json: the public (toPublic) qa-review/v1 RunSummary of a rendered run. Pure.
// Undecided cases are listed as NOT ASSESSED with decidedBy null.
import { API_VERSION, toPublic } from '../../../../../lib/qa-review/index.mjs'

export const REPORT_FILE = 'report.html'

const caseEntry = (card) => (kase) => ({
  caseId: kase.caseId,
  caseKey: kase.caseKey,
  tcId: kase.tcId,
  job: kase.job,
  build: kase.build.number,
  class: card.class,
  knownRef: card.knownRef ?? null,
  decidedBy: kase.decision?.decidedBy ?? null,
  card: card.id,
  handTo: kase.decision?.handTo ?? null,
})

const HANDOFF = Object.freeze({ qaTest: 'qa-test', fix: 'fix' })

const handoffOf = (entries) => ({
  qaTest: entries.filter((e) => e.handTo === HANDOFF.qaTest).map((e) => e.caseId),
  fix: entries.filter((e) => e.handTo === HANDOFF.fix).map((e) => e.caseId),
  diagnose: [],
  jira: [],
})

/** @param {{ model, quality, times: { startedAt, endedAt }, sha256 }} input */
export const buildSummary = ({ model, quality, times, sha256 }) => {
  const { profile, run } = model
  const cases = model.cards.flatMap((card) => card.cases.map(caseEntry(card)))
  return toPublic({
    apiVersion: API_VERSION,
    kind: 'RunSummary',
    runId: run.runId,
    profile: profile.id,
    adapter: profile.adapter,
    reviewDate: run.reviewDate,
    timeZone: run.timeZone,
    generatedAt: times.endedAt,
    sources: profile.sources.map((s) => ({ kind: s.kind, name: s.name, url: model.viewUrls[s.name] })),
    environment: model.environment,
    counts: model.counts,
    jobs: model.jobs,
    cases,
    patternNotes: model.patternNotes,
    quality,
    phases: [...run.phases, { name: 'render', startedAt: times.startedAt, endedAt: times.endedAt }],
    handoff: handoffOf(cases),
    rendered: { html: REPORT_FILE, sha256 },
  })
}
