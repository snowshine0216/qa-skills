import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileP = promisify(execFile)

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
  try {
    const { stdout } = await exec('gh', [
      'search', 'prs', query,
      '--owner', owner,
      '--limit', '50',
      '--json', 'url,title,number,repository',
    ], { timeout: 30_000, encoding: 'utf8' })
    const parsed = JSON.parse(stdout)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

const asSourceFile = (file) => ({
  path: file.path,
  kind: 'source',
  additions: file.additions,
  deletions: file.deletions,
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
    '--json', 'files,additions,deletions',
  ], { timeout: 30_000, encoding: 'utf8' })
  const parsed = JSON.parse(stdout)
  return {
    additions: parsed?.additions,
    deletions: parsed?.deletions,
    files: filesFromView(parsed),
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
