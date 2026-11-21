// I/O edge: GitHub reads through the `gh` CLI (injected runner).
import { firstLine } from './runner.mjs'
import { refProblem } from '../refs.mjs'

const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/')
const VERSION_PREFIX = /^\d+(?:\.\d+)*\.?$/
const jsonLines = (out) => out.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line))

function ghApi(run, ghBin, endpoint, extra = []) {
  const result = run({ cmd: ghBin, args: ['api', endpoint, ...extra] })
  if (result.status !== 0) {
    throw new Error(`gh api ${endpoint.split('?')[0]} failed: ${firstLine(result.stderr || result.error)}`)
  }
  return result.stdout
}

export function githubClient(run, ghBin = 'gh') {
  const api = (endpoint, extra) => ghApi(run, ghBin, endpoint, extra)
  return {
    pull(repoFull, number) {
      const jq = '{merged, merge_commit_sha, base_ref: .base.ref, merged_at}'
      const pr = JSON.parse(api(`repos/${repoFull}/pulls/${number}`, ['--jq', jq]))
      return { merged: Boolean(pr.merged), mergeSha: pr.merge_commit_sha ?? null, baseRef: pr.base_ref ?? null, mergedAt: pr.merged_at ?? null }
    },
    compare(repoFull, base, head) {
      const problem = refProblem(base, head)
      if (problem) throw new Error(problem)
      const jq = '{status, ahead_by, behind_by}'
      const c = JSON.parse(api(`repos/${repoFull}/compare/${base}...${head}?per_page=1`, ['--jq', jq]))
      return { status: c.status, aheadBy: c.ahead_by, behindBy: c.behind_by }
    },
    fileAtRef(repoFull, path, ref) {
      const endpoint = `repos/${repoFull}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`
      return api(endpoint, ['-H', 'Accept: application/vnd.github.raw'])
    },
    prFiles(repoFull, number) {
      const jq = '.[] | {filename, status, patch}'
      return jsonLines(api(`repos/${repoFull}/pulls/${number}/files`, ['--paginate', '--jq', jq]))
    },
    tagRefs(repoFull, prefix) {
      if (!VERSION_PREFIX.test(prefix)) throw new Error(`tag prefix "${prefix}" is not a version prefix`)
      const out = api(`repos/${repoFull}/git/matching-refs/tags/${prefix}`, ['--paginate', '--jq', '.[].ref'])
      return out.split('\n').filter((line) => line.trim())
    },
    // One page (100) of the commits reachable from `ref` that touched `path`, newest first.
    fileCommits(repoFull, path, ref, page) {
      const query = `path=${encodeURIComponent(path)}&sha=${encodeURIComponent(ref)}&per_page=100&page=${Number(page)}`
      const jq = '.[] | {sha, date: .commit.committer.date, message: .commit.message}'
      return jsonLines(api(`repos/${repoFull}/commits?${query}`, ['--jq', jq]))
    },
  }
}
