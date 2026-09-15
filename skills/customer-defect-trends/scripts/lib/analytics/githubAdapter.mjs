import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import {
  asPullRequestDiff as asDiff, asSourceFile, fileInventory as inventory, searchGhPullRequests,
} from './prDiffs.mjs'

const execFileP = promisify(execFile)
const GH = { timeout: 30_000, encoding: 'utf8' }
const sha256Hex = (bytes) => createHash('sha256').update(bytes).digest('hex')
const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const diffKey = ({ owner, repo, number }) => `${owner}/${repo}#${number}`
const prUrl = (host, owner, repo, number) => `https://${host}/${owner}/${repo}/pull/${number}`
const hostOf = (manifest) => manifest?.host ?? 'github.com'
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
export function captureGithubResponse(stdout) {
  const text = stdout == null ? '' : String(stdout)
  return Object.freeze({ representation: 'gh-api-json/v1', stdout: text, byteLength: Buffer.byteLength(text, 'utf8'), contentDigest: sha256Hex(text), wireBytesDigest: null })
}
export function filesFromView(parsed) {
  return Array.isArray(parsed?.files) ? parsed.files.map(asSourceFile) : []
}
async function chargeExec({ exec, requestBudget, sourceCapture, kind, page, args }) {
  const decision = requestBudget?.charge?.({ kind, page, isRetry: false }) ?? { allowed: true }
  if (!decision.allowed) return { blocked: true, decision, capture: null, stdout: null }
  const { stdout } = await exec('gh', args, GH)
  const capture = captureGithubResponse(stdout)
  sourceCapture?.record?.({ kind, page, capture })
  return { blocked: false, decision, capture, stdout: capture.stdout }
}
export async function searchGhPullRequestsPage({
  exec, query, page = 1, requestBudget, sourceCapture, sourceManifest,
} = {}) {
  const owner = sourceManifest?.owner
  const repo = sourceManifest?.repo
  const host = hostOf(sourceManifest)
  const charged = await chargeExec({
    exec, requestBudget, sourceCapture, kind: 'search', page,
    args: [
      'api', '--method', 'GET', 'search/issues', '-f', `q=${query} is:pr repo:${owner}/${repo}`,
      '-F', 'per_page=100', '-F', `page=${page}`,
    ],
  })
  if (charged.blocked) {
    return {
      items: [], total_count: null, incomplete_results: null, page, host, capture: null, limit: true,
      continuation: { reason: charged.decision.reason, nextPage: page },
    }
  }
  const parsed = JSON.parse(charged.stdout)
  const items = (Array.isArray(parsed?.items) ? parsed.items : []).map((item) => ({
    title: item.title, number: item.number, url: prUrl(host, owner, repo, item.number),
    repository: { nameWithOwner: `${owner}/${repo}` },
  }))
  const totalCount = parsed?.total_count ?? items.length
  return {
    items, total_count: parsed?.total_count ?? null, incomplete_results: parsed?.incomplete_results ?? null,
    page, itemCount: items.length, host, capture: charged.capture, limit: false,
    serverHasMore: parsed?.incomplete_results === true || page * 100 < totalCount,
    continuation: page * 100 < totalCount ? { reason: 'search-has-more', nextPage: page + 1 } : null,
  }
}
export async function viewGhPullRequestPage({
  exec, owner, repo, number, requestBudget, sourceCapture, sourceManifest,
} = {}) {
  const host = hostOf(sourceManifest)
  const charged = await chargeExec({
    exec, requestBudget, sourceCapture, kind: 'metadata', page: 1,
    args: ['api', `repos/${owner}/${repo}/pulls/${number}`],
  })
  if (charged.blocked) {
    return { limit: true, continuation: { reason: charged.decision.reason, nextPage: 1 }, capture: null }
  }
  const parsed = JSON.parse(charged.stdout)
  if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('GitHub PR view returned a non-object result')
  }
  const { files: _ignored, ...meta } = asDiff({
    parsed, files: [], url: prUrl(host, owner, repo, number), changedFiles: parsed.changed_files ?? null,
    completeness: { status: 'unknown', reason: 'files-not-requested', pagination: 'bounded-gh-api' },
    fileInventoryStatus: inventory('unknown', 'files-not-requested'),
  })
  return { ...meta, capture: charged.capture, limit: false }
}
export async function readGhPullRequestFilesPage({
  exec, owner, repo, number, page = 1, requestBudget, sourceCapture, changedFiles,
} = {}) {
  const charged = await chargeExec({
    exec, requestBudget, sourceCapture, kind: 'files', page,
    args: ['api', `repos/${owner}/${repo}/pulls/${number}/files?per_page=100&page=${page}`],
  })
  if (charged.blocked) {
    return {
      files: [], page, limit: true, serverHasMore: true, capture: null,
      continuation: { reason: charged.decision.reason, nextPage: page },
    }
  }
  const parsed = JSON.parse(charged.stdout)
  const files = Array.isArray(parsed) ? parsed.map(asSourceFile) : []
  const serverHasMore = files.length === 100 && (changedFiles == null || page * 100 < changedFiles)
  return {
    files, page, limit: false, itemCount: files.length, serverHasMore, capture: charged.capture,
    continuation: serverHasMore ? { nextPage: page + 1 } : null,
  }
}
async function fetchBoundedDiff(exec, pr, deps) {
  const meta = await viewGhPullRequestPage({ exec, ...pr, ...deps })
  if (meta.limit) return meta
  const walk = async (page, files) => {
    const filePage = await readGhPullRequestFilesPage({
      exec, ...pr, page, changedFiles: meta.changed_files, ...deps,
    })
    if (filePage.limit) return { page, last: filePage, stopped: true, files }
    return filePage.serverHasMore
      ? walk(page + 1, [...files, ...filePage.files])
      : { page, last: filePage, stopped: false, files: [...files, ...filePage.files] }
  }
  const walked = await walk(1, [])
  const pageCount = walked.stopped ? walked.page - 1 : walked.page
  const more = walked.stopped || walked.last?.serverHasMore === true
  const fileInventoryStatus = more
    ? inventory('partial', walked.last?.continuation?.reason ?? 'file-page-incomplete', {
      pageCount, itemCount: walked.files.length, serverHasMore: true,
      continuation: walked.last?.continuation ?? { reason: 'file-page-ceiling', nextPage: pageCount + 1 },
    })
    : inventory('complete', null, { pageCount, itemCount: walked.files.length, serverHasMore: false })
  return asDiff({
    parsed: meta, files: walked.files, url: meta.url, changedFiles: meta.changed_files, revisions: meta.revisions,
    fileInventoryStatus, completeness: { status: fileInventoryStatus.status, reason: fileInventoryStatus.reason, pagination: 'bounded-gh-api' },
  })
}
export async function viewGhPullRequestDiff(exec, { owner, repo, number }) {
  const { stdout } = await exec('gh', [
    'pr', 'view', String(number), '--repo', `${owner}/${repo}`,
    '--json', 'baseRefOid,headRefOid,mergeCommit,mergedAt,state,url,files,additions,deletions',
  ], GH)
  const parsed = JSON.parse(stdout)
  if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('GitHub PR view returned a non-object result')
  }
  let apiFiles = null
  let completeness = { status: 'complete', reason: null, pagination: 'gh-api-paginate' }
  try {
    const fileResponse = await exec('gh', [
      'api', '--paginate', '--slurp', `repos/${owner}/${repo}/pulls/${number}/files?per_page=100`,
    ], GH)
    const pages = JSON.parse(fileResponse.stdout)
    if (!Array.isArray(pages) || !pages.every(Array.isArray)) {
      completeness = { status: 'failed', reason: 'file-pagination-malformed', pagination: 'gh-api-paginate' }
    } else apiFiles = pages.flat()
  } catch {
    completeness = { status: 'failed', reason: 'file-pagination-failed', pagination: 'gh-api-paginate' }
  }
  const files = Array.isArray(apiFiles) ? apiFiles.map(asSourceFile) : filesFromView(parsed)
  const fileInventoryStatus = completeness.status === 'complete'
    ? inventory('complete', null, { pageCount: null, itemCount: files.length, serverHasMore: false })
    : inventory('unknown', completeness.reason, { itemCount: files.length })
  return asDiff({ parsed, files, completeness, fileInventoryStatus })
}
export function createLiveGithubAdapter({
  execFile: exec = execFileP, minIntervalMs = 2100, sleep, now,
  requestBudget, sourceCapture, sourceManifest,
} = {}) {
  const schedule = createSerializedThrottler({ minIntervalMs, sleep, now })
  const bounded = requestBudget != null
  const deps = { requestBudget, sourceCapture, sourceManifest }
  return {
    searchPullRequests: ({ query, owner }) => schedule(() => (bounded
      ? searchGhPullRequestsPage({ exec, query, page: 1, ...deps, sourceManifest: sourceManifest ?? { host: 'github.com', owner } }).then((page) => page.items)
      : searchGhPullRequests(exec, { query, owner }))),
    fetchPullRequestDiff: (pr) => schedule(() => (
      bounded ? fetchBoundedDiff(exec, pr, deps) : viewGhPullRequestDiff(exec, pr)
    )),
  }
}
