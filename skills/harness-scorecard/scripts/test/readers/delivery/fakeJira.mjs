// Test support: an in-process stand-in for `bash jira-read.sh …` (the invoker's `run` seam). It answers
// the delivery reader's calls from the fixtures under test/fixtures/delivery; nothing reaches Jira.
//   world.populations: { <release>: { features: [issue], stories: [issue] } }
//   world.family: [issue] — answered for `parent in (…)` by each issue's fields.parent.key
//   world.defects: [issue] — Defects (search-defects-26.12); also children for the family searches.
//     `issuetype = Defect AND parent in (…)` by fields.parent.key, `… issue in linkedIssues(KEY)` by issuelinks
//   world.customers: [issue] — answered (unfiltered) for the customer search (T6, search-customers-26.12)
//   world.changelogs: { <KEY>: { <startAt>: body } }
//   world.fail: { 'features:<release>' | 'stories:<release>' | 'family' | 'defects' | 'customers' | 'changelog:<KEY>': <code> }
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'delivery')
export const fixture = (name) => JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8'))

const EXIT = { AUTH: 3, NOT_FOUND: 4, HTTP: 5, NETWORK: 6 }

// Issues of the 26.12 fixture, re-keyed for another release (same shapes, other keys and version).
const rekey = (issue, release, offset) => {
  const number = Number(issue.key.split('-')[1]) + offset
  const version = issue.fields.customfield_10422 && { ...issue.fields.customfield_10422, name: release }
  return { ...issue, key: `BCIN-${number}`, fields: { ...issue.fields, customfield_10422: version } }
}

export const population = (release = '26.12', offset = 0) => ({
  features: fixture('search-features-26.12').issues.map((i) => (offset ? rekey(i, release, offset) : i)),
  stories: fixture('search-er-stories-26.12').issues.map((i) => (offset ? rekey(i, release, offset) : i)),
})

export const baseWorld = (overrides = {}) => ({
  populations: { '26.12': population() },
  family: fixture('search-family').issues,
  defects: [],
  changelogs: {
    'BCIN-6000': { 0: fixture('changelog-BCIN-6000-0'), 2: fixture('changelog-BCIN-6000-2') },
    'BCIN-6001': { 0: fixture('changelog-BCIN-6001-0') },
    'BCIN-6386': { 0: fixture('changelog-BCIN-6386-0') },
  },
  fail: {},
  ...overrides,
})

// The defect golden case (frozen 2026-11-24): BCIN-6386 Done that day (changelog-BCIN-6386-golden) with
// its 14 linked defects, plus the family defects of BCIN-6000 / BCIN-6001 (search-defects-26.12).
export const defectWorld = (overrides = {}) => {
  const world = baseWorld()
  const changelogs = { ...world.changelogs, 'BCIN-6386': { 0: fixture('changelog-BCIN-6386-golden-0') } }
  return { ...world, defects: fixture('search-defects-26.12').issues, changelogs, ...overrides }
}

const ok = (body) => ({ exitCode: 0, stdout: JSON.stringify(body), timedOut: false })
const failed = (code) => ({ exitCode: EXIT[code] ?? 7, stdout: '', timedOut: false })
const page = (issues) => ({ isLast: true, issues })
const EMPTY_CHANGELOG = { startAt: 0, maxResults: 100, total: 0, isLast: true, values: [] }

const searchName = (jql) => {
  if (jql.includes('"Affected Customers" is not EMPTY')) return 'customers'
  if (jql.startsWith('issuetype = Defect')) return 'defects'
  if (jql.startsWith('issuetype = Feature')) return 'features'
  if (jql.startsWith('issuetype = Story')) return 'stories'
  return jql.startsWith('parent in') ? 'family' : null
}

const releaseOf = (jql) => /= "([^"]+)" ORDER BY/.exec(jql)?.[1] ?? null
const parentsOf = (jql) => new Set((/parent in \(([^)]*)\)/.exec(jql)?.[1] ?? '').split(',').map((s) => s.trim()))

const linkedTo = (jql) => /linkedIssues\(([^)]*)\)/.exec(jql)?.[1]?.trim() ?? null
const linkKeys = (issue) => (issue.fields.issuelinks ?? []).map((l) => (l.inwardIssue ?? l.outwardIssue)?.key)
const childrenOf = (issues, jql) => issues.filter((i) => parentsOf(jql).has(i.fields.parent?.key))

// Defect searches: by parent, or by a link to one key.
const searchDefects = (world, jql) => {
  if (world.fail.defects) return failed(world.fail.defects)
  const key = linkedTo(jql)
  return ok(page(key ? world.defects.filter((i) => linkKeys(i).includes(key)) : childrenOf(world.defects, jql)))
}

// Family searches see every issue with a parent: the family fixture plus the defects not in it.
const familyIssues = (world) => {
  const known = new Set(world.family.map((i) => i.key))
  return [...world.family, ...(world.defects ?? []).filter((i) => !known.has(i.key))]
}

const search = (world, jql) => {
  const name = searchName(jql)
  if (name === 'customers') return world.fail.customers ? failed(world.fail.customers) : ok(page(world.customers ?? []))
  if (name === 'defects') return searchDefects(world, jql)
  if (name === 'family') return world.fail.family ? failed(world.fail.family) : ok(page(childrenOf(familyIssues(world), jql)))
  const release = releaseOf(jql)
  if (world.fail[`${name}:${release}`]) return failed(world.fail[`${name}:${release}`])
  return ok(page(world.populations[release]?.[name] ?? []))
}

const changelog = (world, key, startAt) => {
  if (world.fail[`changelog:${key}`]) return failed(world.fail[`changelog:${key}`])
  return ok(world.changelogs[key]?.[startAt] ?? EMPTY_CHANGELOG)
}

export const respond = (world, args) => {
  if (args[0] === 'search') return search(world, args[1])
  if (args[0] === 'changelog') return changelog(world, args[1], Number(args[2]))
  return failed('NOT_FOUND')
}

// The invoker's run seam: (scriptPath, args, options) → process outcome. Records every call.
export const fakeRun = (world, calls = []) => async (_scriptPath, args) => {
  calls.push(args)
  return respond(world, args)
}
