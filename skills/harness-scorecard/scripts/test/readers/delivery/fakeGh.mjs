// Test support: an in-process stand-in for the gh runner (`run(args) → { stdout }`) and a fake clock for
// the search pacer. It answers `gh search prs "<K1> OR … in:title"` from the frozen 2026-11-24 golden hits
// (fixtures/delivery/gh-search-prs-BCIN-6386.json) and `gh pr view <n> -R <repo> --json comments` from the
// golden comments (fixtures/delivery/gh-pr-comments-BCIN-6386.json, T5); nothing reaches GitHub.
//   world.hits: gh search JSON records; world.failAt: the search number (1-based) from which every search fails;
//   world.failWith: the failure's stderr (default an HTTP 403 rate limit line);
//   world.comments: { 'owner/repo#n': gh comments value }; world.commentsFail: refs whose comment read fails.
//   world.titles: { 'owner/repo#n': title } for `gh pr view <n> -R <repo> --json title,number,url` (T6).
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

// Like GitHub search, a title that merely contains the key text matches (so near misses come back too).
export const fakeGh = (world, calls = []) => async (args) => {
  calls.push(args)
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
