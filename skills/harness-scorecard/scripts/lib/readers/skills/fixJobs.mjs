// qa-wdio-fix-jobs run files → `fix` rows (origin 'fixjobs'), one per TC fix episode. Pure.
// Records come from fixJobsIndex: { ref, hash, kind, folder, pathDate, mtimeDate, folderJob, data }.
// The collector's settle step makes each task a direct fix and decides the outcome, so `outcome` stays
// 'open' here (fixBotSignal is kept as read; the Grok Fix Bot is retired, D6). `bounced`: a plan diagnosed
// the failure as product (the only product disposition the skill records; task-end has none).
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { isIsoDate } from '../../ledger/schema.mjs'
import { episodesOf } from './episodes.mjs'

export const DEFAULT_CUTOFF = '2026-10-01'
const STEPS = ['handed', 'planned', 'approved', 'implemented', 'pr']
const IMPLEMENTED_KINDS = new Set(['candidate', 'commit', 'safety-scan', 'rerun-batch', 'local-execution', 'ci-rerun'])
const ASSERTION_FLAGS = new Set(['assertion_removed', 'assertion_loosened', 'test_skipped'])
const FIX_BOT_ACTOR = 'qa-automation-fix-bot'
const PLAN_VERSION = 'qa-wdio-fix-plan/v1'
const TC_ID = /(?:TC\d+(?:_\d+)*|[A-Z]{2,6}-\d+(?:_\d+)*)/g

const uniqueSorted = (values) => [...new Set(values.filter((v) => v !== null && v !== undefined))].sort()
const dayOf = (value) => (typeof value === 'string' && isIsoDate(value.slice(0, 10)) ? value.slice(0, 10) : null)
const flagList = (flags) => (Array.isArray(flags) ? flags.filter((f) => typeof f === 'string' && f !== 'none') : [])
const pathsOf = (list) => (Array.isArray(list) ? list.map((c) => c?.path).filter((p) => typeof p === 'string') : [])
const isObject = (d) => d !== null && typeof d === 'object' && !Array.isArray(d)
const isEventShaped = (d) => isObject(d) && typeof d.kind === 'string' && (typeof d.taskKey === 'string' || isObject(d.obligation))
const runOf = (ref) => ref.replace(/\/(work|events)\/.*$/, '')

// ---- events -------------------------------------------------------------------------------
// Task keys: `<job>:<TC>:<yyyymmdd>[-suffix]` or `<job>-<build>-<TC>[-<TC>]`.
const parseTaskKey = (key) => {
  const colon = /^([^:]+):([^:]+):\d{8}/.exec(key)
  if (colon) return { job: colon[1], tcs: [colon[2]] }
  const dash = /^(.+?)-\d+-(.+)$/.exec(key)
  return { job: dash ? dash[1] : null, tcs: (dash ? dash[2] : key).match(TC_ID) ?? [] }
}

const obligationOf = (data) => {
  const o = isObject(data.obligation) ? data.obligation : {}
  return { job: typeof o.job === 'string' ? o.job : null, tcs: uniqueSorted([o.failedTc, ...(Array.isArray(o.failedTcs) ? o.failedTcs : [])]) }
}

// taskKey → TCs/job named by any event of that task that carries an obligation.
const taskIndexOf = (events) =>
  events.reduce((index, r) => {
    const own = obligationOf(r.data)
    return typeof r.data.taskKey === 'string' && own.tcs.length ? { ...index, [r.data.taskKey]: own } : index
  }, {})

const resolveTask = (data, index) => {
  const own = obligationOf(data)
  const known = index[data.taskKey] ?? { job: null, tcs: [] }
  const parsed = typeof data.taskKey === 'string' ? parseTaskKey(data.taskKey) : { job: null, tcs: [] }
  return { tcs: [own, known, parsed].find((t) => t.tcs.length)?.tcs ?? [], job: own.job ?? known.job ?? parsed.job }
}

const eventStep = (data) => {
  if (data.kind === 'pr-link') return 'pr'
  if (IMPLEMENTED_KINDS.has(data.kind)) return 'implemented'
  return data.kind === 'task-end' && data.disposition === 'candidate-produced' ? 'implemented' : 'handed'
}

const prOf = (data) => (data.kind === 'pr-link' && typeof data.repository === 'string' && data.number != null ? `${data.repository}#${data.number}` : null)

const eventEvidence = (r, index) => {
  const at = r.data.now ?? r.data.at
  const { tcs, job } = resolveTask(r.data, index)
  if (!tcs.length) return { quarantine: [{ ref: r.ref, reason: 'EVENT_WITHOUT_TC', detail: r.data.taskKey ?? null }] }
  if (!dayOf(at)) return { quarantine: [{ ref: r.ref, reason: 'EVENT_WITHOUT_DATE', detail: r.data.kind }] }
  const base = {
    ref: r.ref, hash: r.hash, folder: r.folder, date: dayOf(at), at, job, step: eventStep(r.data),
    actor: r.data.actor ?? null, taskKey: r.data.taskKey ?? null, pr: prOf(r.data),
    disposition: r.data.kind === 'task-end' ? (r.data.disposition ?? null) : null, flags: flagList(r.data.flags),
  }
  return { evidence: tcs.map((tc) => ({ ...base, tc })) }
}

// ---- plans --------------------------------------------------------------------------------
const isPlan = (d) => isObject(d) && d.version === PLAN_VERSION && Array.isArray(d.authorization?.selected_cases)
// The plan diagnosed the failure as product (a "product hold"): the fix run bounced (SPEC-verify-areview-cost §4.2).
const isProductDiagnosis = (d) => String(d.diagnosis?.classification ?? '').trim().toLowerCase() === 'product'
// The run's spec files: authorization.spec_paths plus declared spec-file changes (settle/fixPrs.mjs matches PRs by them).
const specsOf = (auth) => [...(Array.isArray(auth.spec_paths) ? auth.spec_paths : []).filter((p) => typeof p === 'string' && p !== ''),
  ...pathsOf(auth.declared_changes).filter((p) => /\.spec\.[cm]?[jt]s$/.test(p))]

// The approved plan's authorization_digest (the PR body's ai-qa approval names the same one), else null.
const SHA256 = /^sha256:[0-9a-f]{64}$/
const approvedDigestOf = (approval, approved) => (approved === true && SHA256.test(approval.authorization_digest ?? '') ? approval.authorization_digest : null)

const planEvidence = (r) => {
  if (!isPlan(r.data)) return { quarantine: [{ ref: r.ref, reason: 'UNKNOWN_PLAN_SHAPE', detail: String(r.data?.version ?? null) }] }
  const { authorization: auth } = r.data
  const approval = isObject(r.data.approval) ? r.data.approval : {}
  const approved = typeof approval.approved === 'boolean' ? approval.approved : null
  const date = dayOf(approval.approved_at) ?? r.pathDate ?? r.mtimeDate
  if (!date) return { quarantine: [{ ref: r.ref, reason: 'PLAN_WITHOUT_DATE', detail: null }] }
  const base = {
    ref: r.ref, hash: r.hash, folder: r.folder, date, at: approval.approved_at ?? date,
    job: typeof r.data.job === 'string' ? r.data.job : (r.folderJob ?? null), step: approved ? 'approved' : 'planned',
    datedByMtime: !dayOf(approval.approved_at) && !r.pathDate, product: isProductDiagnosis(r.data),
    plan: { approved, specs: specsOf(auth), declared: pathsOf(auth.declared_changes), assertions: pathsOf(auth.assertion_changes ?? r.data.assertion_changes), digest: approvedDigestOf(approval, approved) },
  }
  return { evidence: uniqueSorted(auth.selected_cases.map((c) => (typeof c === 'string' ? c : c?.id))).map((tc) => ({ ...base, tc })) }
}

// ---- run-folder context (approval source, routing receipt, scan findings, assertion table) ----
const routingModel = (d) => {
  const model = d?.observed?.coordinator?.turns?.find((t) => typeof t?.model === 'string')?.model ?? d?.model
  return typeof model === 'string' && model !== 'unavailable' ? model : null
}
const findingsOf = (d) =>
  (Array.isArray(d?.findings) ? d.findings : []).filter((f) => typeof f?.flag === 'string' && typeof f?.path === 'string' && f.flag !== 'none').map(({ flag, path }) => ({ flag, path }))

const CONTEXT = {
  'approval-source': (r) => ({ fixBot: /fix\s*bot/i.test(String(r.data)) }),
  routing: (r) => ({ model: routingModel(r.data) }),
  scan: (r) => (isEventShaped(r.data) ? {} : { findings: findingsOf(r.data), flags: flagList(r.data?.safetyScan?.flags ?? r.data?.flags) }),
  'assertion-table': (r) => ({ assertionPaths: pathsOf(r.data?.assertion_changes_requiring_approval ?? r.data?.assertion_changes) }),
}
const EMPTY_CONTEXT = Object.freeze({ fixBot: false, model: null, findings: [], flags: [], assertionPaths: [] })
const mergeContext = (a, b) => ({
  fixBot: a.fixBot || Boolean(b.fixBot), model: a.model ?? b.model ?? null, findings: [...a.findings, ...(b.findings ?? [])],
  flags: [...a.flags, ...(b.flags ?? [])], assertionPaths: [...a.assertionPaths, ...(b.assertionPaths ?? [])],
})
const contextsOf = (records) =>
  records.filter((r) => CONTEXT[r.kind]).reduce((acc, r) => ({ ...acc, [r.folder]: mergeContext(acc[r.folder] ?? EMPTY_CONTEXT, CONTEXT[r.kind](r)) }), {})

// ---- episode → row ------------------------------------------------------------------------
const instant = (e) => Date.parse(e.at) || Date.parse(`${e.date}T00:00:00Z`)
const byInstant = (a, b) => instant(a) - instant(b) || a.ref.localeCompare(b.ref)
const latest = (evidence, key) => [...evidence].sort(byInstant).map((e) => e[key]).filter((v) => v !== null && v !== undefined).pop() ?? null
const furthestStep = (evidence) => evidence.reduce((best, e) => (STEPS.indexOf(e.step) > STEPS.indexOf(best) ? e.step : best), 'handed')

const approvalOf = (plans) => {
  const values = plans.map((p) => p.plan.approved).filter((v) => typeof v === 'boolean')
  return values.includes(true) ? true : values.includes(false) ? false : null
}

// true: every changed path for the flag is listed in an approved plan (assertion flags need the
// assertion table); false: plan approved but not listed, or plan not approved; null: no approval
// info, or no path evidence for the flag.
const flagApproval = (flag, paths, plans, contexts) => {
  const state = approvalOf(plans)
  if (state !== true) return state
  if (paths.length === 0) return null
  const approved = plans.filter((p) => p.plan.approved === true)
  const listed = new Set(approved.flatMap((p) => (ASSERTION_FLAGS.has(flag) ? [...p.plan.assertions, ...(contexts[p.folder]?.assertionPaths ?? [])] : p.plan.declared)))
  return paths.every((path) => listed.has(path))
}

const riskyOf = (episode, contexts) => {
  const ctx = uniqueSorted(episode.map((e) => e.folder)).map((f) => contexts[f] ?? EMPTY_CONTEXT)
  const findings = ctx.flatMap((c) => c.findings)
  const flags = uniqueSorted([...episode.flatMap((e) => e.flags ?? []), ...ctx.flatMap((c) => c.flags), ...findings.map((f) => f.flag)])
  const plans = episode.filter((e) => e.plan)
  return flags.map((flag) => ({ flag, approved: flagApproval(flag, uniqueSorted(findings.filter((f) => f.flag === flag).map((f) => f.path)), plans, contexts) }))
}

// Dates of distinct fix-jobs tasks and distinct PRs (first sighting of each).
const attemptsOf = (episode) => {
  const firstDates = (key) => Object.values(Object.groupBy(episode.filter((e) => e[key]), (e) => e[key])).map((items) => items.map((e) => e.date).sort()[0])
  return uniqueSorted([...firstDates('taskKey'), ...firstDates('pr')])
}

const toRow = (tc, episode, contexts, readAt) => {
  const last = [...episode].sort(byInstant).at(-1)
  const actors = uniqueSorted(episode.map((e) => e.actor))
  const folders = uniqueSorted(episode.map((e) => e.folder))
  const job = latest(episode.filter((e) => !e.plan), 'job') ?? latest(episode, 'job')
  const bounce = [...episode].sort(byInstant).find((e) => e.product)
  return {
    id: rowId('fix', 'fixjobs', tc, episode[0].date), lane: 'fix', date: episode[0].date,
    project: null, view: null, job, model: latest(episode.map((e) => ({ ...e, model: contexts[e.folder]?.model ?? null })), 'model'),
    facts: {
      origin: 'fixjobs', tc, job, step: furthestStep(episode), approved: approvalOf(episode.filter((e) => e.plan)),
      pr: latest(episode, 'pr'), prs: uniqueSorted(episode.map((e) => e.pr)), specPaths: uniqueSorted(episode.flatMap((e) => e.plan?.specs ?? [])),
      planDigests: uniqueSorted(episode.map((e) => e.plan?.digest).filter(Boolean)), risky: riskyOf(episode, contexts),
      disposition: latest(episode, 'disposition'), fixBotSignal: actors.includes(FIX_BOT_ACTOR) || folders.some((f) => contexts[f]?.fixBot),
      attempts: attemptsOf(episode), actors, bounced: Boolean(bounce), bouncedAt: bounce?.date ?? null, outcome: 'open',
    },
    source: { kind: 'fixjobs-run', ref: last.ref, hash: last.hash ?? null, readAt },
  }
}

const cutoffNotes = (skipped) => ({ runs: new Set(skipped.map((e) => runOf(e.ref))).size, items: new Set(skipped.map((e) => e.ref)).size })

export const buildFixJobRows = (records, { readAt, cutoff = DEFAULT_CUTOFF }) => {
  const events = records.filter((r) => (r.kind === 'event' || r.kind === 'scan') && isEventShaped(r.data))
  const index = taskIndexOf(events)
  const results = [...events.map((r) => eventEvidence(r, index)), ...records.filter((r) => r.kind === 'plan').map(planEvidence)]
  const evidence = results.flatMap((r) => r.evidence ?? [])
  const kept = evidence.filter((e) => e.date >= cutoff)
  const contexts = contextsOf(records)
  const byTc = Object.groupBy(kept, (e) => e.tc)
  return {
    rows: Object.keys(byTc).sort().flatMap((tc) => episodesOf(byTc[tc]).map((episode) => toRow(tc, episode, contexts, readAt))),
    quarantine: results.flatMap((r) => r.quarantine ?? []),
    notes: {
      beforeCutoff: cutoffNotes(evidence.filter((e) => e.date < cutoff)),
      events: events.length, plans: records.filter((r) => r.kind === 'plan').length,
      nonEventJson: records.filter((r) => r.kind === 'event' && !isEventShaped(r.data)).length,
      plansDatedByMtime: new Set(kept.filter((e) => e.datedByMtime).map((e) => e.ref)).size,
    },
  }
}
