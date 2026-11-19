// Fix Bot evidence → one `fix` row per TC (Grok origin). Pure. A TC counts as handed only with
// evidence: summary `handTo: Fix` or a mention in a Fix Bot artifact. Merge state and the
// outcome come from GitHub in Milestone 2, so outcome stays 'open' here.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'

const STEP_ORDER = ['handed', 'plan', 'approved', 'implemented', 'local-green', 'pr']
const rank = (step) => STEP_ORDER.indexOf(step)

const fromSummaries = (pipelineRows) =>
  pipelineRows.filter((r) => r.facts.handTo === 'Fix').map((r) => ({ tc: r.facts.tc, date: r.date, step: 'handed', job: r.job, view: r.view, ref: r.source.ref, hash: r.source.hash }))

const EVIDENCE = {
  handoff: (f) => f.parsed.items.map((i) => ({ tc: i.tc, step: i.step ?? 'handed', localReruns: i.localReruns, bounced: i.bounced })),
  implement: (f) => f.parsed.tcs.map((tc) => ({
    tc, step: f.parsed.localReruns === '3/3' ? 'local-green' : 'implemented', approved: f.parsed.approved,
    localReruns: f.parsed.localReruns, branch: f.parsed.branch, job: f.parsed.job, flags: f.parsed.safetyFlags,
  })),
  push: (f) => f.parsed.tcs.map((tc) => ({ tc, step: f.parsed.pr ? 'pr' : 'implemented', pr: f.parsed.pr, branch: f.parsed.branch })),
  'owner-summary': (f) => f.parsed.tcs.map((tc) => ({ tc, step: f.parsed.approved ? 'approved' : 'plan', approved: f.parsed.approved })),
}

const fromArtifacts = (files) =>
  files.filter((f) => EVIDENCE[f.kind] && f.date).flatMap((f) => EVIDENCE[f.kind](f).map((e) => ({ ...e, date: f.date, ref: f.ref, hash: f.hash ?? null })))

const latestDefined = (evidence, key) => [...evidence].sort((a, b) => a.date.localeCompare(b.date)).map((e) => e[key]).filter((v) => v !== undefined && v !== null).pop() ?? null

const approvalOf = (evidence) => {
  const values = evidence.map((e) => e.approved).filter((v) => v === true || v === false)
  return values.includes(true) ? true : values.includes(false) ? false : null
}

const EPISODE_GAP_DAYS = 14
const daysBetween = (a, b) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000
const byDateThenRef = (a, b) => a.date.localeCompare(b.date) || a.ref.localeCompare(b.ref)

// Evidence for one TC → episodes: a new episode starts after a gap of more than 14 days.
const episodesOf = (evidence) =>
  [...evidence].sort(byDateThenRef).reduce((episodes, e) => {
    const current = episodes.at(-1)
    return current && daysBetween(current.at(-1).date, e.date) <= EPISODE_GAP_DAYS
      ? [...episodes.slice(0, -1), [...current, e]]
      : [...episodes, [e]]
  }, [])

const mergeEpisode = (tc, evidence, readAt) => {
  const byDate = [...evidence].sort(byDateThenRef)
  const last = byDate.at(-1)
  const bounce = byDate.find((e) => e.bounced === true)
  return {
    id: rowId('fix', 'grok', tc, byDate[0].date), lane: 'fix', date: byDate[0].date,
    project: null, view: latestDefined(evidence, 'view'), job: latestDefined(evidence, 'job'), model: null,
    facts: {
      origin: 'grok', tc,
      step: byDate.reduce((best, e) => (rank(e.step) > rank(best) ? e.step : best), 'handed'),
      localReruns: latestDefined(evidence, 'localReruns'), approved: approvalOf(evidence),
      pr: latestDefined(evidence, 'pr'), branch: latestDefined(evidence, 'branch'),
      bounced: Boolean(bounce), bouncedAt: bounce?.date ?? null, outcome: 'open',
      risky: [...new Set(evidence.flatMap((e) => e.flags ?? []))].map((flag) => ({ flag, approved: null })),
    },
    source: { kind: 'grok-fix-artifacts', ref: last.ref, hash: last.hash ?? null, readAt },
  }
}

export const buildFixRows = (files, pipelineRows, readAt) => {
  const evidence = [...fromSummaries(pipelineRows), ...fromArtifacts(files)]
  const byTc = evidence.reduce((acc, e) => ({ ...acc, [e.tc]: [...(acc[e.tc] ?? []), e] }), {})
  return Object.keys(byTc).sort().flatMap((tc) => episodesOf(byTc[tc]).map((episode) => mergeEpisode(tc, episode, readAt)))
}
