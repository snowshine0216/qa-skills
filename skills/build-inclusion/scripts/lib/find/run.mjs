import { parsePrUrl, routeFor } from '../routes.mjs'
import { evaluatePr } from '../evaluate.mjs'
import { containerTarget } from '../targets.mjs'
import { isCommitSha } from '../refs.mjs'
import { DEFAULT_BRANCH } from '../branch.mjs'
import { evaluateServerStages } from './server.mjs'

export const FIND_SCHEMA = 'build-inclusion/find/v1'
const SUPPORTED = new Set(['mstr-kiai/server', 'mstr-modules/react-report-editor'])

const unknown = (reason, error) => ({
  method: 'sha', verdict: 'unknown', evidence: {}, ...(reason ? { reason } : {}), ...(error ? { error } : {}),
})

function readMerge(pr, github) {
  try { return github.pull(pr.repoFull, pr.number) } catch (error) { return { error: String(error.message ?? error) } }
}

async function publishedContainer(pr, route, merge, branch, deps) {
  try {
    const latest = await deps.devops.latest(branch)
    const version = latest?.latest_container_version
    if (!version) return unknown(`devops has no latest container for ${branch}`)
    const target = containerTarget(version, deps.devops)
    return await evaluatePr({ pr, route, merge, target, deps })
  } catch (error) {
    return unknown(null, String(error.message ?? error))
  }
}

function invalidRecord(pr, merge, branch, reason, error) {
  return {
    url: pr.url, repo: pr.repoFull, number: pr.number, merged: merge.merged ?? null,
    mergeSha: merge.mergeSha ?? null, baseRef: merge.baseRef ?? null, branch,
    verdict: 'unknown', ...(reason ? { reason } : {}), ...(error ? { error } : {}),
  }
}

async function findOne(url, opts, deps) {
  const pr = parsePrUrl(url)
  const merge = readMerge(pr, deps.github)
  const branch = opts.branch ?? merge.baseRef ?? DEFAULT_BRANCH
  if (merge.error) return invalidRecord(pr, merge, branch, null, merge.error)
  if (!merge.merged) return invalidRecord(pr, merge, branch, 'PR not merged')
  if (!isCommitSha(merge.mergeSha)) return invalidRecord(pr, merge, branch, `merge SHA "${merge.mergeSha}" is not a commit SHA`)
  if (!SUPPORTED.has(pr.repoFull)) return invalidRecord(pr, merge, branch, `find has no build route for ${pr.repoFull}`)

  const route = routeFor(pr.repoFull)
  const [published, stages] = await Promise.all([
    publishedContainer(pr, route, merge, branch, deps),
    pr.repoFull === 'mstr-kiai/server'
      ? evaluateServerStages({ merge, branch, github: deps.github, jenkins: deps.jenkins })
      : Promise.resolve({}),
  ])
  return {
    url: pr.url, repo: pr.repoFull, number: pr.number, merged: true,
    mergeSha: merge.mergeSha, baseRef: merge.baseRef ?? null, branch,
    verdict: published.verdict, publishedContainer: published, ...stages,
  }
}

const recordFailed = (pr) => pr.error || pr.publishedContainer?.error
  || pr.serverBuild?.error || pr.iserverImage?.error

export async function runFind(opts, deps) {
  const prs = await Promise.all(opts.prs.map((url) => findOne(url, opts, deps)))
  const result = { schema: FIND_SCHEMA, checkedAt: deps.now().toISOString(), prs }
  return { result, exitCode: prs.some(recordFailed) ? 3 : 0 }
}
