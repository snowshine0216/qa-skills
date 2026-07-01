// skills/fix-tracker/scripts/lib/github.mjs
import { execFileSync } from 'node:child_process'

// Effect boundary: the only place we actually shell out to gh
export function defaultRunner(_cmd, args) {
  return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
}

export function prView(repo, number, run = defaultRunner) {
  const out = run('gh', ['pr', 'view', String(number), '--repo', repo,
    '--json', 'merged,mergedAt,baseRefName,mergeCommit,url'])
  const p = JSON.parse(out)
  return {
    merged: Boolean(p.merged),
    mergedAt: p.mergedAt ?? null,
    baseRefName: p.baseRefName ?? null,
    mergeCommit: p.mergeCommit?.oid ?? null,
    url: p.url ?? null,
  }
}

export function prDiff(repo, number, run = defaultRunner) {
  return run('gh', ['pr', 'diff', String(number), '--repo', repo])
}

export function fileAtRef(repo, path, ref, run = defaultRunner) {
  // gh api returns raw file content with the .raw accept header
  return run('gh', ['api', `repos/${repo}/contents/${path}?ref=${ref}`,
    '-H', 'Accept: application/vnd.github.raw+json'])
}

export function commitsForPath(repo, path, sha, run = defaultRunner) {
  const out = run('gh', ['api', `repos/${repo}/commits?path=${encodeURIComponent(path)}&sha=${sha}`])
  return JSON.parse(out).map((c) => ({
    sha: c.sha,
    message: c.commit?.message ?? '',
    date: c.commit?.committer?.date ?? null,
  }))
}

// Effect (B2 — Option A): a single commit's diff, so the aggregator's dep-bump can be
// inspected without a PR number (web-dossier's hop is a plain commit, not a PR).
export function commitDiff(repo, sha, run = defaultRunner) {
  return run('gh', ['api', `repos/${repo}/commits/${sha}`,
    '-H', 'Accept: application/vnd.github.v3.diff'])
}
