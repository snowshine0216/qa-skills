// A PR's first CI run (catalog `author.first-ci-green`): the oldest commit that has any checks. CI runs
// on the head of each push, so the oldest commit of a multi-commit push may have none. I/O: one
// read-only GET for the PR's commits, then up to two per scanned commit. A one-commit PR reuses the
// listing's rollup (its head is its first commit). A settled result in the cache is reused with no
// calls. Limitation: after a force-push the commit list, and so the first commit, is the rewritten one.
import { firstCiGreen } from './checks.mjs'
import { commitChecks, prCommits } from './fetch.mjs'

// The whole first page: a branch pushed at once has checks only on its last commit (web-dossier
// #25357: 27 commits). Costly once per PR; a settled result is cached.
export const MAX_COMMITS_SCANNED = 100
const FROM = 'first-run'

// [{ repo, number, firstCommit, firstCiGreen }] → lookup by 'repo#number'.
export const knownIndex = (known = []) => new Map(known.map((k) => [`${k.repo}#${k.number}`, k]))

const facts = (value, firstCommit, from = FROM) => ({ firstCiGreen: value, firstCommit, firstCiFrom: from })

const scan = async (run, repo, shas) => {
  for (const sha of shas.slice(0, MAX_COMMITS_SCANNED)) {
    const result = await commitChecks(run, { repo, sha })
    if (!result.ok) return { value: null, warning: result.issue }
    if (result.value.length) return { value: firstCiGreen(result.value) }
  }
  return { value: null }
}

// → { facts: { firstCiGreen, firstCommit, firstCiFrom }, warning? }
export const firstCiOf = async (run, { repo, record }, known) => {
  const cached = known.get(`${repo}#${record.number}`)
  if (cached && typeof cached.firstCiGreen === 'boolean') return { facts: facts(cached.firstCiGreen, cached.firstCommit) }
  const commits = await prCommits(run, { repo, number: record.number })
  // Commits unreadable or empty: the rollup is only the head's verdict, labelled so it is never cached.
  if (!commits.ok) return { facts: facts(firstCiGreen(record.statusCheckRollup), null, 'head'), warning: commits.issue }
  const shas = commits.value
  if (shas.length === 0) return { facts: facts(firstCiGreen(record.statusCheckRollup), null, 'head') }
  if (shas.length === 1) return { facts: facts(firstCiGreen(record.statusCheckRollup), shas[0]) }
  const { value, warning } = await scan(run, repo, shas)
  return warning ? { facts: facts(value, shas[0]), warning } : { facts: facts(value, shas[0]) }
}
