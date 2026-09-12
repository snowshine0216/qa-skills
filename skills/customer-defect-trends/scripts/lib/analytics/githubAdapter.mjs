import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileP = promisify(execFile)
const SEARCH_RESULT_LIMIT = 1000

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const diffKey = ({ owner, repo, number }) => `${owner}/${repo}#${number}`

function createSerializedThrottler({ minIntervalMs, sleep, now }) {
  let nextAllowedAt = 0
  let tail = Promise.resolve()
  const wait = sleep ?? sleepMs
  const clock = now ?? Date.now
  return (fn) => {
    const run = tail.then(async () => {
      const waitMs = nextAllowedAt - clock()
      if (waitMs > 0) await wait(waitMs)
      nextAllowedAt = clock() + minIntervalMs
      return fn()
    })
    tail = run.then(() => undefined, () => undefined)
    return run
  }
}

export function createFixtureGithubAdapter(fixture) {
  const pullRequests = Array.isArray(fixture?.pullRequests) ? fixture.pullRequests : []
  const diffs = fixture?.diffs ?? {}
  return {
    searchPullRequests: async () => [...pullRequests],
    fetchPullRequestDiff: async (pr) => diffs[diffKey(pr)] ?? null,
  }
}

async function searchGhPullRequests(exec, { query, owner }) {
  const { stdout } = await exec('gh', [
    'search', 'prs', query,
    '--owner', owner,
    '--limit', String(SEARCH_RESULT_LIMIT),
    '--json', 'url,title,number,repository',
  ], { timeout: 30_000, encoding: 'utf8' })
  const parsed = JSON.parse(stdout)
  if (!Array.isArray(parsed)) {
    throw new Error('GitHub PR search returned a non-array result')
  }
  if (parsed.length === SEARCH_RESULT_LIMIT) {
    throw new Error(`GitHub PR search reached the ${SEARCH_RESULT_LIMIT}-result ceiling; narrow the query before certifying inventory`)
  }
  return parsed
}

const asSourceFile = (file) => ({
  path: file.filename ?? file.path,
  previousPath: file.previous_filename ?? file.previousPath ?? null,
  status: file.status ?? null,
  sha: file.sha ?? null,
  kind: 'source',
  additions: file.additions,
  deletions: file.deletions,
  changes: file.changes ?? null,
})

function filesFromView(parsed) {
  const files = Array.isArray(parsed?.files) ? parsed.files.map(asSourceFile) : []
  if (files.length > 0) return files
  return [{
    path: 'pr',
    kind: 'source',
    additions: parsed?.additions ?? 0,
    deletions: parsed?.deletions ?? 0,
  }]
}

async function viewGhPullRequestDiff(exec, { owner, repo, number }) {
  const { stdout } = await exec('gh', [
    'pr', 'view', String(number),
    '--repo', `${owner}/${repo}`,
    '--json', 'baseRefOid,headRefOid,mergeCommit,mergedAt,state,url,files,additions,deletions',
  ], { timeout: 30_000, encoding: 'utf8' })
  const parsed = JSON.parse(stdout)
  if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('GitHub PR view returned a non-object result')
  }
  let apiFiles = null
  let completeness = { status: 'complete', reason: null, pagination: 'gh-api-paginate' }
  try {
    const fileResponse = await exec('gh', [
      'api', '--paginate', '--slurp', `repos/${owner}/${repo}/pulls/${number}/files?per_page=100`,
    ], { timeout: 30_000, encoding: 'utf8' })
    const pages = JSON.parse(fileResponse.stdout)
    if (!Array.isArray(pages) || !pages.every(Array.isArray)) {
      completeness = { status: 'failed', reason: 'file-pagination-malformed', pagination: 'gh-api-paginate' }
    } else {
      apiFiles = pages.flat()
    }
  } catch {
    completeness = { status: 'failed', reason: 'file-pagination-failed', pagination: 'gh-api-paginate' }
  }
  return {
    additions: parsed?.additions,
    deletions: parsed?.deletions,
    url: parsed?.url ?? null,
    files: Array.isArray(apiFiles) && apiFiles.length > 0 ? apiFiles.map(asSourceFile) : filesFromView(parsed),
    revisions: {
      base: parsed?.baseRefOid ?? null,
      head: parsed?.headRefOid ?? null,
      merge: parsed?.mergeCommit?.oid ?? null,
      mergedAt: parsed?.mergedAt ?? null,
      state: parsed?.state ?? null,
    },
    completeness,
  }
}

export function createLiveGithubAdapter({
  execFile: exec = execFileP,
  minIntervalMs = 2100,
  sleep,
  now,
} = {}) {
  const schedule = createSerializedThrottler({ minIntervalMs, sleep, now })
  return {
    searchPullRequests: ({ query, owner }) => (
      schedule(() => searchGhPullRequests(exec, { query, owner }))
    ),
    fetchPullRequestDiff: ({ owner, repo, number }) => (
      schedule(() => viewGhPullRequestDiff(exec, { owner, repo, number }))
    ),
  }
}
