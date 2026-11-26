// Test support: an in-process stand-in for the gh runner (`run(args) → { stdout }`) and a fake clock for
// the search pacer. It answers `gh search prs "<K1> OR … in:title"` from the frozen 2026-11-24 golden hits
// (fixtures/delivery/gh-search-prs-BCIN-6386.json) and `gh pr view <n> -R <repo> --json comments` from the
// golden comments (fixtures/delivery/gh-pr-comments-BCIN-6386.json, T5); nothing reaches GitHub.
//   world.hits: gh search JSON records; world.failAt: the search number (1-based) from which every search fails;
//   world.failWith: the failure's stderr (default an HTTP 403 rate limit line);
//   world.comments: { 'owner/repo#n': gh comments value }; world.commentsFail: refs whose comment read fails.
//   world.titles: { 'owner/repo#n': title } for `gh pr view <n> -R <repo> --json title,number,url` (T6).
//   world.blame (T8): { prs: { 'owner/repo#n': { base, head, ref, mergedAt, mergeBase, files } }, ranges:
//     { 'owner/repo@<sha>:<path>': [GraphQL blame range] }, commits: { <oid>: GraphQL commit node }, fail: [ref],
//     failWith } answers the fix PR GET, compare, pulls/files and the two GraphQL queries of blameRead.mjs. A ref in
//     fail ('owner/repo#n', 'compare:owner/repo#n', 'owner/repo@<sha>:<path>' or 'commits') fails with failWith.
import { fixture } from './fakeJira.mjs'

export const goldenHits = () => fixture('gh-search-prs-BCIN-6386')
export const goldenComments = () => fixture('gh-pr-comments-BCIN-6386')

export const ghWorld = (overrides = {}) => ({
  hits: goldenHits(), comments: goldenComments(), commentsFail: [], titles: {}, failAt: null,
  failWith: 'HTTP 403: API rate limit exceeded for user (https://api.github.com/search/issues)', ...overrides,
})

export const isSearch = (args) => args[0] === 'search' && args[1] === 'prs'
const queryKeys =(query) => String(query).replace(/\s+in:title$/, '').split(' OR ').map((k) => k.trim())
const refused = (what) => Object.assign(new Error('not allowed'), { stderr: what })
const isCommentsView = (args) => args[0] === 'pr' && args[1] === 'view' && args[3] === '-R' && args[5] === '--json' && args[6] === 'comments' && args.length === 7
export const isTitleView = (args) => args[0] === 'pr' && args[1] === 'view' && args[3] === '-R' && args[5] === '--json' && args[6] === 'title,number,url' && args.length === 7

// T6: the title of a validated introducing PR (causationRead.mjs), from world.titles.
const titleAnswer = (world, args) => {
  const ref = `${args[4]}#${args[2]}`
  if (!Object.hasOwn(world.titles ?? {}, ref)) throw refused(`GraphQL: Could not resolve to a PullRequest (${ref})`)
  return { stdout: JSON.stringify({ title: world.titles[ref], number: Number(args[2]), url: `https://github.com/${args[4]}/pull/${args[2]}` }) }
}

const commentsAnswer = (world, args) => {
  const ref = `${args[4]}#${args[2]}`
  if (world.commentsFail.includes(ref)) throw Object.assign(new Error('Command failed: gh pr view'), { stderr: 'HTTP 502: Bad Gateway' })
  if (!Object.hasOwn(world.comments, ref)) throw refused(`GraphQL: Could not resolve to a PullRequest (${ref})`)
  return { stdout: JSON.stringify(world.comments[ref]) }
}

const BLAME_WORLD = Object.freeze({ prs: {}, ranges: {}, commits: {}, fail: [], failOnce: [], failWith: 'HTTP 502: Bad Gateway' })
const fieldOf = (args, name) => args.find((a) => typeof a === 'string' && a.startsWith(`${name}=`))?.slice(name.length + 1)
const ok = (value) => ({ stdout: JSON.stringify(value) })
const failing = (blame, ref, seen = 0) => {
  if (blame.fail.includes(ref) || (blame.failOnce.includes(ref) && seen === 0)) throw Object.assign(new Error('Command failed: gh api'), { stderr: blame.failWith })
}
const repoPath = (path) => /^repos\/([^/]+\/[^/]+)\/(.+)$/.exec(path ?? '')

const restAnswer = (blame, args) => {
  const [, repo, rest] = repoPath(args[1])
  const pull = /^pulls\/(\d+)(\/files)?$/.exec(rest)
  if (pull) {
    const ref = `${repo}#${pull[1]}`
    failing(blame, pull[2] ? `files:${ref}` : ref)
    const pr = blame.prs[ref]
    if (!pr) throw refused(`HTTP 404: Not Found (${ref})`)
    return pull[2] ? ok([pr.files ?? []]) : ok({ base: pr.base, head: pr.head, ref: pr.ref, mergedAt: pr.mergedAt })
  }
  const compare = /^compare\/([0-9a-f]+)\.\.\.([0-9a-f]+)$/.exec(rest)
  const pr = compare && Object.entries(blame.prs).find(([key, p]) => key.startsWith(`${repo}#`) && p.base === compare[1] && p.head === compare[2])
  if (!pr) throw refused(`HTTP 404: Not Found (${args[1]})`)
  failing(blame, `compare:${pr[0]}`)
  return ok({ mergeBase: pr[1].mergeBase })
}

const graphqlAnswer = (blame, args, calls) => {
  const repo = `${fieldOf(args, 'owner')}/${fieldOf(args, 'name')}`
  if (fieldOf(args, 'query').includes('blame(')) {
    const ref = `${repo}@${fieldOf(args, 'expr')}:${fieldOf(args, 'path')}`
    const seen = calls.slice(0, -1).filter((a) => a[1] === 'graphql' && fieldOf(a, 'path') === fieldOf(args, 'path') && fieldOf(a, 'expr') === fieldOf(args, 'expr')).length
    failing(blame, ref, seen)
    if (!Object.hasOwn(blame.ranges, ref)) throw refused(`GraphQL: Could not resolve file for path '${fieldOf(args, 'path')}'`)
    return ok({ data: { repository: { object: { blame: { ranges: blame.ranges[ref] } } } } })
  }
  failing(blame, 'commits')
  const oids = args.filter((a) => /^o\d+=/.test(a)).map((a) => a.split('=')[1])
  return ok({ data: { repository: Object.fromEntries(oids.map((oid, i) => [`c${i}`, blame.commits[oid] ?? null])) } })
}

export const isBlameCall = (args) => args[0] === 'api' && (args[1] === 'graphql' || Boolean(repoPath(args[1])))

// Like GitHub search, a title that merely contains the key text matches (so near misses come back too).
export const fakeGh = (world, calls = []) => async (args) => {
  calls.push(args)
  if (isBlameCall(args)) {
    const blame = { ...BLAME_WORLD, ...(world.blame ?? {}) }
    return args[1] === 'graphql' ? graphqlAnswer(blame, args, calls) : restAnswer(blame, args)
  }
  if (world.failAt !== null && isSearch(args) && calls.filter(isSearch).length >= world.failAt) {
    const error = new Error('Command failed: gh search prs')
    error.stderr = world.failWith
    throw error
  }
  if (isCommentsView(args)) return commentsAnswer(world, args)
  if (isTitleView(args)) return titleAnswer(world, args)
  if (args[0] !== 'search' || args[1] !== 'prs') throw refused(`unexpected gh ${args[0]}`)
  const keys = queryKeys(args[2])
  return { stdout: JSON.stringify(world.hits.filter((h) => keys.some((k) => h.title.includes(k)))) }
}

// A clock that only moves when the pacer sleeps (or the test advances it).
export const fakeClock = (start = Date.parse('2026-11-24T08:00:00.000Z')) => {
  const state = { at: start, sleeps: [] }
  return {
    now: () => state.at,
    sleep: async (ms) => { state.sleeps.push(ms); state.at += ms },
    advance: (ms) => { state.at += ms },
    sleeps: () => [...state.sleeps],
  }
}
