// "Why was MOSS's PR closed?" cards (SPEC-feature-delivery §5.2 rule 4, §6, T5). Pure. Every closed MOSS
// PR that moss.close-reason still has pending (rules 1 and 2 do not settle it and no answer yet) asks the
// owner, in every release: one card per PR × defect key, covering that pair's row in each release. It
// shows the PR, the defect (key, summary, resolution), the feature and the last reviewer comment; the
// answers are the five codes, and the owner's free text is the correction's reason. The answer is
// facts.mossCloseReason on each row (corrections.jsonl); metrics/delivery/closeReason.mjs reads it back.
// Nothing is written to Jira or GitHub. L2: with a tracked list, only tracked releases ask (a removed
// release keeps its rows but asks nothing).
import { CLOSE_REASON_FIELD, CLOSE_REASONS, closeReasonUnits } from '../metrics/delivery/closeReason.mjs'
import { DEFECT_LANE } from '../metrics/delivery/defectUnits.mjs'
import { PR_LANE } from '../metrics/delivery/prUnits.mjs'
import { prUrlOf } from '../ui/tcRows.mjs'

export const MOSS_CLOSE_KIND = 'moss-close'

const shortRepo = (repo) => String(repo).split('/').pop()
const byId = (a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })
const releasesOf = (rows, tracked) => [...new Set(rows.filter((r) => r.lane === PR_LANE).map((r) => r.facts?.release))]
  .filter((release) => !Array.isArray(tracked) || tracked.includes(release))
const defectsOf = (rows, release) => rows.filter((r) => r.lane === DEFECT_LANE && r.facts?.release === release)

// Pending units of every release, each with its defect's facts.
const pending = (rows, tracked) => releasesOf(rows, tracked).flatMap((release) => {
  const defects = defectsOf(rows, release)
  const byKey = new Map(defects.map((r) => [r.facts.key, r.facts]))
  return closeReasonUnits(rows, release, defects).filter((u) => u.hit === null).map((u) => ({ row: u.row, defect: byKey.get(u.row.facts.key) }))
})

const standing = (d) => (d.resolution ? `resolved ${d.resolution}` : `unresolved (${d.status ?? 'status unknown'})`)

const card = (group) => {
  const [first] = group
  const f = first.row.facts
  const d = first.defect
  return {
    kind: MOSS_CLOSE_KIND, rowId: first.row.id, rowIds: group.map((g) => g.row.id), title: `${shortRepo(f.repo)}#${f.number} · ${f.key}`,
    question: "Why was MOSS's PR closed?",
    detail: [`${f.key} ${d.summary ?? ''}`.trim(), standing(d), `feature ${d.featureKey ?? 'unknown'}`, `closed ${String(f.closedAt ?? '').slice(0, 10) || 'date unknown'}`].join(' · '),
    pr: { ref: `${shortRepo(f.repo)}#${f.number}`, url: prUrlOf(`${f.repo}#${f.number}`) },
    defect: { key: f.key, summary: d.summary ?? null, resolution: d.resolution ?? null, status: d.status ?? null, featureKey: d.featureKey ?? null },
    closeComment: f.closeComment ?? null,
    answers: CLOSE_REASONS.map((c) => ({ id: c.code, label: c.label })),
  }
}

const pairOf = (u) => `${u.row.facts.repo}#${u.row.facts.number}:${u.row.facts.key}`

// tracked: the tracked releases, or null (every release).
export const mossCloseItems = (rows, tracked = null) => [...Map.groupBy(pending(rows, tracked), pairOf).values()]
  .map((group) => card([...group].sort((a, b) => byId(a.row, b.row))))
  .sort((a, b) => a.title.localeCompare(b.title, 'en', { numeric: true }))

export const MOSS_CLOSE_ANSWERS = Object.freeze({
  [MOSS_CLOSE_KIND]: Object.fromEntries(CLOSE_REASONS.map((c) => [c.code, () => [{ field: CLOSE_REASON_FIELD, to: c.code }]])),
})
