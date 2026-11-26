// review-summary.json: the public (toPublic) qa-review/v1 RunSummary of a rendered run. Pure.
// Undecided cases are listed as NOT ASSESSED with decidedBy null. `handoff` lists the eligible
// caseIds per target from the handoff gates (handoff/gate.mjs), the same the packets are written for.
// cases[].actions (SPEC-actions F3): the case indicators { ticket, fix } (render/model.mjs attaches them).
import { API_VERSION, toPublic } from '../../../../../lib/qa-review/index.mjs'
import { eligibleLists } from '../handoff/gate.mjs'

export const REPORT_FILE = 'report.html'

const caseEntry = (card) => (kase) => ({
  caseId: kase.caseId,
  caseKey: kase.caseKey,
  tcId: kase.tcId,
  job: kase.job,
  ...(kase.view ? { view: kase.view } : {}),
  ...(kase.pipeline ? { pipeline: kase.pipeline } : {}),
  build: kase.build.number,
  class: card.class,
  knownRef: card.knownRef ?? null,
  decidedBy: kase.decision?.decidedBy ?? null,
  card: card.id,
  handTo: kase.decision?.handTo ?? null,
  ...(kase.indicators ? { actions: { ticket: kase.indicators.ticket, fix: kase.indicators.fix } } : {}),
})

// SPEC D1 / D2: the pipeline and, for a run with a round, its version, id, pending jobs and stragglers (all optional).
const roundFields = (profile, run) => ({
  pipeline: profile.pipeline ?? profile.id,
  ...(run.round ? { platformVersion: run.round.platformVersion, roundId: run.round.roundId, pending: run.round.pending, stragglers: run.round.stragglers } : {}),
})

/** @param {{ model, quality, times: { startedAt, endedAt }, sha256 }} input */
export const buildSummary = ({ model, quality, times, sha256 }) => {
  const { profile, run } = model
  const cardCases = model.cards.flatMap((card) => card.cases)
  const cases = model.cards.flatMap((card) => card.cases.map(caseEntry(card)))
  return toPublic({
    apiVersion: API_VERSION,
    kind: 'RunSummary',
    runId: run.runId,
    profile: profile.id,
    adapter: profile.adapter,
    reviewDate: run.reviewDate,
    timeZone: run.timeZone,
    ...roundFields(profile, run),
    generatedAt: times.endedAt,
    sources: profile.sources.map((s) => ({ kind: s.kind, name: s.name, url: model.viewUrls[s.name] })),
    environment: model.environment,
    counts: model.counts,
    jobs: model.jobs,
    cases,
    patternNotes: model.patternNotes,
    quality,
    phases: [...run.phases, { name: 'render', startedAt: times.startedAt, endedAt: times.endedAt }],
    handoff: eligibleLists(cardCases, profile),
    rendered: { html: REPORT_FILE, sha256 },
  })
}
