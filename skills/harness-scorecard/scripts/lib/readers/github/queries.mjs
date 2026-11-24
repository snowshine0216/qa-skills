// gh argument lists. Pure. Read-only commands only: `pr list`, `pr view`, `search prs`, `api` GET.
// Scope (SPEC-jira-github-reader owner decision 3): fix PRs in mstr-kiai/web-dossier, authoring PRs
// in mstr-kiai/visualization-googlemaps and mstr-modules/types-mojo (names verified 2026-11-14).
export const AUTHOR = 'xuyin_mstr'
export const REPOS = Object.freeze([
  Object.freeze({ repo: 'mstr-kiai/web-dossier', role: 'fix' }),
  Object.freeze({ repo: 'mstr-kiai/visualization-googlemaps', role: 'author' }),
  Object.freeze({ repo: 'mstr-modules/types-mojo', role: 'author' }),
])
export const PRIMARY_REPO = REPOS[0].repo

// No `commits` here: with --limit 1000 it exceeds GitHub's GraphQL node limit (prCommitsArgs instead).
const PR_FIELDS = 'number,title,state,createdAt,updatedAt,mergedAt,closedAt,body,headRefName,statusCheckRollup'
const REVERT_FIELDS = 'number,title,body,state,createdAt'
const LIST_LIMIT = '1000'
const REVERT_LIMIT = '300'
const SEARCH_LIMIT = '100'

const scopeSearch = (cutoff, since) => [`created:>=${cutoff}`, ...(since ? [`updated:>=${since}`] : [])].join(' ')

export const listArgs = ({ repo, author, cutoff, since }) =>
  ['pr', 'list', '-R', repo, '--author', author, '--state', 'all', '--limit', LIST_LIMIT,
    '--search', scopeSearch(cutoff, since), '--json', PR_FIELDS]

export const viewArgs = ({ repo, number }) => ['pr', 'view', String(number), '-R', repo, '--json', PR_FIELDS]

// A PR's comments (Feature delivery: the close comment of a closed MOSS PR). Core API, not search.
export const commentsArgs = ({ repo, number }) => ['pr', 'view', String(number), '-R', repo, '--json', 'comments']

// A PR's title (Feature delivery T6: the Jira keys of a validated introducing PR). Core API, not search.
export const titleArgs = ({ repo, number }) => ['pr', 'view', String(number), '-R', repo, '--json', 'title,number,url']

// Any author: the GitHub revert button opens the revert under whoever pressed it.
export const revertArgs = ({ repo, cutoff }) =>
  ['pr', 'list', '-R', repo, '--state', 'all', '--limit', REVERT_LIMIT,
    '--search', `revert in:title,body created:>=${cutoff}`, '--json', REVERT_FIELDS]

export const filesArgs = ({ repo, number }) =>
  ['api', `repos/${repo}/pulls/${number}/files`, '--method', 'GET', '--paginate', '--slurp']

// A PR's commits, oldest first (the first page holds the oldest 100).
export const prCommitsArgs = ({ repo, number }) => ['api', `repos/${repo}/pulls/${number}/commits?per_page=100`, '--method', 'GET']

// One commit's check runs and commit statuses (the latest status per context).
export const checkRunsArgs = ({ repo, sha }) => ['api', `repos/${repo}/commits/${sha}/check-runs?per_page=100`, '--method', 'GET']
export const statusArgs = ({ repo, sha }) => ['api', `repos/${repo}/commits/${sha}/status?per_page=100`, '--method', 'GET']

export const searchArgs = (key) =>
  ['search', 'prs', key, 'in:title', '--owner', 'mstr-kiai', '--merged', '--limit', SEARCH_LIMIT, '--json', 'repository,number,title']
