// Plan cases: read cases from plan markdown and match a frozen AI draft to the approved plan, by
// case id first, then (legacy drafts and T-numbered cases only) by normalized title
// (METRICS-CATALOG §3 plan.coverage; SPEC-nft-authentic decision 1). Pure.
// A case is a heading (`##### TC-01 [P0] ★ Title (surface…)`) or a bullet whose first token is a TC id
// (`- TC-01 [P0] ★ Title (surface…)`); a bullet or table cell that only mentions an id is not a case.
const HEADING = /^#{3,6}\s+(TC-[\w-]+|T\d+)\b\s*(?:\[P\d\])?\s*(?:[—–-]\s*)?(.*)$/
const BULLET = /^\s*[-*]\s+(TC-[\w-]+)(?=[\s:]|$):?\s*(?:\[P\d\])?\s*(?:[—–-]\s*)?(.*)$/
const SURFACE_SUFFIX = /\s*\([^()]*(?:\/|automate:)[^()]*\)\s*$/
const STAR = /^[★☆]\s*/

const cleanTitle = (raw) => raw.replace(STAR, '').replace(SURFACE_SUFFIX, '').trim()
const caseLine = (line) => HEADING.exec(line) ?? BULLET.exec(line)

// A TC- case right after a T-numbered case with the same title (`### T01 — X` then
// `##### TC-941601 [P1] X`) is an alias of that case: the T id is kept. Two TC ids are always two
// cases, whatever their titles (TC ids are never reused). Repeated ids keep their first occurrence.
const TASK_ID = /^T\d+$/
const isAlias = (c, prev) =>
  Boolean(prev && c.title) && TASK_ID.test(prev.id) && c.id.startsWith('TC-') && normalizeTitle(c.title) === normalizeTitle(prev.title)
const dropAliases = (cases) => cases.filter((c, i) => !isAlias(c, cases[i - 1]))

export const parseCaseHeadings = (text) =>
  dropAliases(text.replace(/\r\n?/g, '\n').split('\n')
    .map(caseLine)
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

// `idOnly(draftCase)` marks draft cases that match by id alone (a frozen draft's TC ids: TC ids are
// never reused, so nothing compares content). Every other draft case may fall back to its title.
export const matchCases = (draft, approved, { idOnly = () => false } = {}) => {
  const byId = pairById(draft, approved)
  const idDraft = new Set(byId.map((p) => p.draft.id))
  const idApproved = new Set(byId.map((p) => p.approved.id))
  const byTitle = pairByTitle(draft.filter((d) => !idDraft.has(d.id) && !idOnly(d)), approved.filter((a) => !idApproved.has(a.id)))
  const pairs = [...byId, ...byTitle]
  const matchedDraft = new Set(pairs.map((p) => p.draft.id))
  const matchedApproved = new Set(pairs.map((p) => p.approved.id))
  return {
    pairs,
    draftOnly: draft.filter((d) => !matchedDraft.has(d.id)),
    approvedOnly: approved.filter((a) => !matchedApproved.has(a.id)),
  }
}
