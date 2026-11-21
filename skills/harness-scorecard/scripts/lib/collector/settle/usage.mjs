// attachUsage: join `session-usage` rows to the run rows their stamps name (SPEC-stage-2-receipts
// §4.3 who pays, §4.4 Grok bot receipts, §4.5 the model field). Pure; inputs are never mutated.
// A run row belongs to a stamped local run when one of its refs lies under that run's folder.
// A Grok bot run (skill `grok-<bot>-bot`, run dir = the receipt's report folder) pays for its
// bot's units instead: see GROK_UNITS.

import { NO_FEATURE, featuresOf } from '../../metrics/dims.mjs'
import { AREVIEW_ORIGIN, GROK_ORIGIN, originOf } from '../../ledger/origin.mjs'
import { currentSkill } from '../../readers/usage/stamps.mjs'

const COVERED = 'reported'
const TOKEN_STATUSES = ['reported', 'tokens-only']

const refsOf = (row) => [row.source?.ref, ...(Array.isArray(row.facts?.fixJobsRefs) ? row.facts.fixJobsRefs : [])].filter((r) => typeof r === 'string')

// Only skill-run rows can be paid for by a stamped session.
const isRunRow = (row) => {
  if (row.lane === 'fix') return refsOf(row).some((ref) => ref.startsWith('qa-wdio-fix-jobs/'))
  if (row.lane === 'run-finding') return row.source?.kind === 'qa-test-run' && row.facts?.kind !== 'run'
  return row.lane === 'author-pr' || row.lane === 'plan-scenario'
}

const underAny = (row, runDirs) => refsOf(row).some((ref) => runDirs.some((dir) => ref.startsWith(`${dir}/`)))

// ── Grok bot runs (§4.4) ─────────────────────────────────────────────────────
// Review pages and summaries often sit outside the day's folder (review-html/, aft1027/), and a
// hand verdict lands on the review row, so review and test units match by the report day and
// family (afternoon / reporteditor), or by lying in the folder itself. Grok fix rows carry the
// path of their last Fix Bot artifact, so fix units match by folder only.
const GROK_SKILL = /^grok-(review|test|fix)-bot$/
const isGrokRun = (run) => GROK_SKILL.test(run.skill)
const familyOf = (text) => {
  if (/reporteditor/i.test(text)) return 'reporteditor'
  return /afternoon|(^|[^a-z])aft\d{4}/i.test(text) ? 'afternoon' : null
}
const familiesAgree = (a, b) => a === null || b === null || a === b
const inFolder = (row, folder) => typeof row.source?.ref === 'string' && row.source.ref.startsWith(`${folder}/`)
const inReportRun = (row, run, reportDay) =>
  inFolder(row, run.runDir) || (reportDay !== null && row.date === reportDay && familiesAgree(familyOf(row.source?.ref ?? ''), familyOf(run.runDir)))

// bot skill → is this row one of its units: review.coverage, hand.conclusive and fix units. A
// pipeline row of another origin (automation-review) is never a Grok bot's unit.
const grokTc = (row) => row.lane === 'pipeline-tc' && originOf(row) === GROK_ORIGIN
const GROK_UNITS = Object.freeze({
  'grok-review-bot': (row, run, day) => grokTc(row) && row.facts?.inSummary !== false && inReportRun(row, run, day),
  'grok-test-bot': (row, run, day) => grokTc(row) && row.facts?.hand != null && inReportRun(row, run, day),
  'grok-fix-bot': (row, run) => row.lane === 'fix' && row.source?.kind === 'grok-fix-artifacts' && inFolder(row, run.runDir),
})

// ── RTT verify runs (owner 2026-11-17) ────────────────────────────────────────
// A run folder defect-verify/<KEY>/<run> pays for verify:<KEY>; the key is matched exactly. A migrated
// stamp that still says skill rtt-verify reaches here as defect-verify (readers/usage/stamps.mjs); a
// session row stored before the rename still names rtt-verify, so runsOf maps it too.
const VERIFY_SKILL = 'defect-verify'
const verifyKeysOf = (runs) => new Set(runs.filter((r) => r.skill === VERIFY_SKILL).map((r) => r.runDir.split('/')[1]).filter(Boolean))
const verifyUnits = (rows, runs) => {
  const keys = verifyKeysOf(runs)
  return keys.size ? rows.filter((row) => row.lane === 'verify' && keys.has(row.id.slice('verify:'.length))) : []
}

// ── automation-review runs (SPEC-scorecard-areview §4, T21) ─────────────────────
// A run folder automation-review/<profile>/<folder> is run `<profile>:<folder>`. The review stage pays
// for every summary call of its run; the hand stage for the rows its run's hand check decided (the
// executor verdict's run, siblings of earlier runs included). A person-recorded verdict has no session.
const AREVIEW_DIR = /^automation-review\/([^/]+)\/([^/]+)$/
const areviewRunIdOf = (runDir) => {
  const m = AREVIEW_DIR.exec(runDir ?? '')
  return m ? `${m[1]}:${m[2]}` : null
}
const areviewTc = (row) => row.lane === 'pipeline-tc' && originOf(row) === AREVIEW_ORIGIN
const AREVIEW_UNITS = Object.freeze({
  'automation-review': (row, runId) => areviewTc(row) && row.facts?.inSummary !== false && row.facts?.runId === runId,
  'automation-review-hand': (row, runId) => areviewTc(row) && row.facts?.executorHand?.runId === runId,
})
const areviewUnits = (rows, runs) => runs.filter((r) => Object.hasOwn(AREVIEW_UNITS, r.skill) && areviewRunIdOf(r.runDir))
  .flatMap((run) => rows.filter((row) => AREVIEW_UNITS[run.skill](row, areviewRunIdOf(run.runDir))))

// A session's stamped runs with each skill under its current name.
const runsOf = (session) => (session.facts.runs ?? []).map((r) => ({ ...r, skill: currentSkill(r.skill) }))

const matchedRowIds = (session, runRows, rows) => {
  const runs = runsOf(session)
  const localDirs = runs.filter((r) => !isGrokRun(r) && r.skill !== VERIFY_SKILL && !Object.hasOwn(AREVIEW_UNITS, r.skill)).map((r) => r.runDir)
  const grokRuns = runs.filter(isGrokRun)
  const day = session.facts.reportDay ?? null
  const local = runRows.filter((row) => underAny(row, localDirs))
  const grok = grokRuns.length ? rows.filter((row) => grokRuns.some((run) => GROK_UNITS[run.skill](row, run, day))) : []
  return [...new Set([...local, ...grok, ...verifyUnits(rows, runs), ...areviewUnits(rows, runs)].map((row) => row.id))].sort()
}

// §4.3 counts runs (stamped run folders), not rows: one plan folder with many scenarios is one run.
const classOf = (runs, matched) => {
  if (new Set(runs.map((r) => r.skill)).size > 1) return 'shared-cross-skill'
  if (matched.length === 0) return 'unmatched'
  return new Set(runs.map((r) => r.runDir)).size === 1 ? 'single' : 'shared-skill'
}

// The feature keys of the rows a session paid for (SPEC-by-function §6), resolved from the rows.
const featuresPaid = (rowIds, byId) => [...new Set(rowIds.flatMap((id) => (byId.has(id) ? featuresOf(byId.get(id)) : [])))]
  .filter((key) => key !== NO_FEATURE).sort()

// → the session rows, each with facts.attribution = { class, rowIds, features }
const attributeSessions = (sessions, runRows, rows, byId = new Map(rows.map((r) => [r.id, r]))) => sessions.map((session) => {
  const rowIds = matchedRowIds(session, runRows, rows)
  const attribution = { class: classOf(runsOf(session), rowIds), rowIds, features: featuresPaid(rowIds, byId) }
  return { ...session, facts: { ...session.facts, attribution } }
})

// A row gets its own cost only when every session paid for this one row alone.
const paysOnlyFor = (session, rowId) => session.facts.attribution.class === 'single' && session.facts.attribution.rowIds.length === 1 && session.facts.attribution.rowIds[0] === rowId

const usageOf = (rowId, sessions) => {
  const covered = sessions.every((s) => s.facts.status === COVERED && s.facts.attribution.class !== 'shared-cross-skill')
  const allSingle = sessions.every((s) => paysOnlyFor(s, rowId))
  return {
    sessions: sessions.map((s) => s.id).sort(),
    covered,
    costUsd: covered && allSingle ? sessions.reduce((sum, s) => sum + s.facts.costUsd, 0) : null,
    tokensOnly: !covered && sessions.every((s) => TOKEN_STATUSES.includes(s.facts.status)),
  }
}

// The model from usage: one primary model, `mixed` for several, else the declared hint.
const modelFill = (row, sessions) => {
  const models = [...new Set(sessions.map((s) => s.facts.primaryModel).filter((m) => typeof m === 'string' && m))].sort()
  if (models.length === 1) return { model: models[0], facts: { modelSource: 'usage' } }
  if (models.length > 1) return { model: 'mixed', facts: { models, modelSource: 'usage' } }
  return row.model ? { model: row.model, facts: { modelSource: 'declared' } } : { model: row.model, facts: {} }
}

const withUsage = (row, sessions) => {
  const fill = modelFill(row, sessions)
  return { ...row, model: fill.model, facts: { ...row.facts, usage: usageOf(row.id, sessions), ...fill.facts } }
}

// §4.5: a run row with a model hint and no usage keeps the hint, marked declared.
const withDeclared = (row) => (isRunRow(row) && row.model ? { ...row, facts: { ...row.facts, modelSource: 'declared' } } : row)

export const attachUsage = (rows) => {
  const sessions = attributeSessions(rows.filter((r) => r.lane === 'session-usage'), rows.filter(isRunRow), rows)
  const sessionById = new Map(sessions.map((s) => [s.id, s]))
  const sessionsOfRow = (id) => sessions.filter((s) => s.facts.attribution.rowIds.includes(id))
  return rows.map((row) => {
    if (sessionById.has(row.id)) return sessionById.get(row.id)
    const mine = sessionsOfRow(row.id)
    return mine.length ? withUsage(row, mine) : withDeclared(row)
  })
}
