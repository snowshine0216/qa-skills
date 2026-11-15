// Plan cases: read case headings from plan markdown and match a frozen AI draft to the approved
// plan, by case id first, then by normalized title (METRICS-CATALOG §3 plan.coverage). Pure.
const HEADING = /^#{3,6}\s+(TC-[\w-]+|T\d+)\b\s*(?:\[P\d\])?\s*(?:[—–-]\s*)?(.*)$/
const SURFACE_SUFFIX = /\s*\([^()]*(?:\/|automate:)[^()]*\)\s*$/

const cleanTitle = (raw) => raw.replace(SURFACE_SUFFIX, '').trim()

// A heading repeating the previous heading's title (`### T01 — X` then `##### TC-941601 [P1] X`) is
// an alias of the same case: the first id is kept. Repeated ids keep their first occurrence.
const dropAliases = (cases) => cases.filter((c, i) => i === 0 || !c.title || normalizeTitle(c.title) !== normalizeTitle(cases[i - 1].title))

export const parseCaseHeadings = (text) =>
  dropAliases(text.replace(/\r\n?/g, '\n').split('\n')
    .map((line) => HEADING.exec(line))
    .filter(Boolean)
    .map((m) => ({ id: m[1], title: cleanTitle(m[2]) })))
    .filter((c, index, all) => all.findIndex((other) => other.id === c.id) === index)

// Case files a plan links to (`[…](cases/x.md)`), in order, never outside the plan folder.
export const linkedCaseFiles = (text) =>
  [...new Set([...String(text ?? '').matchAll(/\]\((cases\/[^)\s#]+\.md)(?:#[^)]*)?\)/g)].map((m) => m[1]))]
    .filter((path) => !path.split('/').includes('..'))

export const normalizeTitle = (title) =>
  String(title ?? '').toLowerCase().replace(/[*_`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

const pairById = (draft, approved) =>
  draft.flatMap((d) => {
    const hit = approved.find((a) => a.id === d.id)
    return hit ? [{ draft: d, approved: hit, by: 'id' }] : []
  })

// Title pairs are one-to-one: each approved case is used at most once, in draft order.
const pairByTitle = (draft, approved) =>
  draft.reduce((pairs, d) => {
    const key = normalizeTitle(d.title)
    const used = new Set(pairs.map((p) => p.approved.id))
    const hit = key ? approved.find((a) => !used.has(a.id) && normalizeTitle(a.title) === key) : null
    return hit ? [...pairs, { draft: d, approved: hit, by: 'title' }] : pairs
  }, [])

export const matchCases = (draft, approved) => {
  const byId = pairById(draft, approved)
  const idDraft = new Set(byId.map((p) => p.draft.id))
  const idApproved = new Set(byId.map((p) => p.approved.id))
  const byTitle = pairByTitle(draft.filter((d) => !idDraft.has(d.id)), approved.filter((a) => !idApproved.has(a.id)))
  const pairs = [...byId, ...byTitle]
  const matchedDraft = new Set(pairs.map((p) => p.draft.id))
  const matchedApproved = new Set(pairs.map((p) => p.approved.id))
  return {
    pairs,
    draftOnly: draft.filter((d) => !matchedDraft.has(d.id)),
    approvedOnly: approved.filter((a) => !matchedApproved.has(a.id)),
  }
}
