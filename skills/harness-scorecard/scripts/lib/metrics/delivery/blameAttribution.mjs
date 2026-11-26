// Attribution method 3, blame (SPEC-feature-delivery § 15.6, § 15.7). Pure. A defect's delivery-blame row lists the
// changes that last touched the lines its fix PRs changed. A change counts only when it was committed before the
// defect was created; its Jira keys reach a feature through the family (ctx.familyOf) or a family defect
// (ctx.defectFeature). The feature with the most blamed lines wins; ties go to the lower key.
const shortRepo = (repo) => String(repo).split('/').pop()
const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

export const changeRef = (c) => (c.number ? `${shortRepo(c.repo)}#${c.number}` : `${shortRepo(c.repo)}@${String(c.commit).slice(0, 7)}`)
const fixRefs = (fixPrs) => fixPrs.map((f) => `${shortRepo(f.repo)}#${f.number}`).join(', ')
const blamedLines = (fixPrs) => fixPrs.reduce((sum, f) => sum + (f.lines ?? 0), 0)

const committedBefore = (change, created) => Boolean(change.committedAt) && Number.isFinite(Date.parse(created))
  && Date.parse(change.committedAt) <= Date.parse(created)

// key → { featureKey, how } through the family, else a family defect, else null.
const reach = (key, ctx) => {
  if (ctx.familyOf.has(key)) {
    const f = ctx.familyOf.get(key)
    return { featureKey: f, how: key === f ? '' : `, in ${f}'s family` }
  }
  const f = ctx.defectFeature?.get(key)
  return f && ctx.features?.has(f) ? { featureKey: f, how: `, a defect of ${f}` } : null
}

// change → [{ featureKey, key, how, change }], one per feature it reaches (its first key for that feature).
const reachesOf = (change, ctx) => {
  const hits = change.keys.map((key) => ({ key, ...reach(key, ctx) })).filter((h) => h.featureKey)
  return [...new Map(hits.map((h) => [h.featureKey, { ...h, change }])).values()]
}

const featureReason = (facts, list) => {
  const [top] = list
  const more = list.length > 1 ? ` and ${plural(list.length - 1, 'more change')}` : ''
  const lines = list.reduce((sum, h) => sum + h.change.lines, 0)
  return { lines, text: `fix ${fixRefs(facts.fixPrs)} changed ${plural(blamedLines(facts.fixPrs), 'line')}; ${top.change.lines} last touched by ${changeRef(top.change)} (${top.key}${top.how})${more}` }
}

// → [{ featureKey, method: 'blame', reason }], most blamed lines first.
export const blameCandidates = (defect, ctx) => {
  const facts = ctx.blames?.get(defect.key)
  if (facts?.status !== 'blamed') return []
  const reaches = facts.blamed.filter((c) => committedBefore(c, defect.created)).flatMap((c) => reachesOf(c, ctx))
  return [...Map.groupBy(reaches, (h) => h.featureKey)]
    .map(([featureKey, list]) => ({ featureKey, ...featureReason(facts, list.sort((a, b) => b.change.lines - a.change.lines)) }))
    .sort((a, b) => b.lines - a.lines || byKey(a.featureKey, b.featureKey))
    .map(({ featureKey, text }) => ({ featureKey, method: 'blame', reason: text }))
}

const skippedText = (fixPrs) => {
  const totals = fixPrs.reduce((acc, f) => Object.entries(f.skipped ?? {}).reduce((m, [k, n]) => ({ ...m, [k]: (m[k] ?? 0) + n }), acc), {})
  return Object.keys(totals).sort().map((k) => `${k} ${totals[k]}`).join(', ') || 'nothing left to blame'
}

const changeText = (c) => `${changeRef(c)} (${c.keys.length ? c.keys.join(', ') : 'no key'})`

const whyNone = (defect, facts, release) => {
  if (!Number.isFinite(Date.parse(defect.created))) return 'none counts: the defect has no created date'
  const after = facts.blamed.filter((c) => c.committedAt && !committedBefore(c, defect.created)).length
  return after ? `none counts: ${after} committed after the defect was created` : `none carries a key of a feature family in ${release}`
}

const noneCounts = (defect, facts, release) => {
  const why = whyNone(defect, facts, release)
  const shown = facts.blamed.slice(0, 3).map(changeText).join(', ')
  return `fix ${fixRefs(facts.fixPrs)} changed ${plural(blamedLines(facts.fixPrs), 'line')}, last touched by ${shown}; ${why}`
}

// The blame outcome of a customer defect that no method mapped → 'blame: …'.
export const blameNote = (defect, ctx) => {
  const facts = ctx.blames?.get(defect.key)
  if (!facts) return `blame: ${defect.row?.facts?.resolution ? 'not read yet' : 'not fixed yet'}`
  if (facts.status === 'no-fix-pr') return 'blame: no merged fix PR carries the key'
  if (facts.status === 'no-lines') return `blame: fix ${fixRefs(facts.fixPrs)} changed no line that can be blamed (${skippedText(facts.fixPrs)})`
  return `blame: ${noneCounts(defect, facts, ctx.release)}`
}
