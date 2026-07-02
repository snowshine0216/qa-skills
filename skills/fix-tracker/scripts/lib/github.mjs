// skills/fix-tracker/scripts/lib/github.mjs
import { execFileSync } from 'node:child_process'

// Effect boundary: the only place we actually shell out to gh
export function defaultRunner(_cmd, args) {
  return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
}

export function prView(repo, number, run = defaultRunner) {
  // `gh pr view --json` exposes `state` (OPEN/CLOSED/MERGED), not a `merged` boolean —
  // asking for `merged` makes gh exit non-zero. Derive the boolean from `state`.
  const out = run('gh', ['pr', 'view', String(number), '--repo', repo,
    '--json', 'state,mergedAt,baseRefName,mergeCommit,url'])
  const p = JSON.parse(out)
  return {
    merged: p.state === 'MERGED',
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

// A genuine 404 from gh means the ref or path is absent in this repo — a normal outcome
// when a release line only exists in some repos of the chain. Map it to "no commits" so
// the caller records an un-merged hop and stops the chain cleanly; re-throw anything else
// (auth, rate-limit) so real failures still surface.
//
// Match ONLY gh's actual 404 shapes — stderr's `(HTTP 404)` or the JSON body's
// `"status":"404"` — never a bare "Not Found" substring. GitHub deliberately returns
// `"message":"Not Found"` for private resources a token cannot see (a 403/scope failure
// in disguise); these repos are private, so a scope/SSO failure must crash loudly rather
// than be swallowed into a falsely un-merged hop. Every real gh 404 carries one of the
// two status anchors (verified: `gh: ... (HTTP 404)` on stderr and `"status":"404"` in
// the api body), so anchoring loses no legitimate not-found case.
//
// Scan only gh's own output (stderr + the api body on stdout), NEVER `err.message`:
// execFileSync echoes the whole command — including the caller-controlled branch name in
// `sha=<branch>` — into the message, so a branch literally containing `(HTTP 404)` or
// `"status":"404"` would make a genuine 401/403/rate-limit falsely match and get
// swallowed. gh never emits a status anchor only into message, so excluding it is safe.
function isNotFound(err) {
  const ghOutput = `${err?.stderr ?? ''}${err?.stdout ?? ''}`
  return /\(HTTP 404\)|"status":\s*"404"/.test(ghOutput)
}

// A commits 404 is ambiguous: gh returns the same generic `Not Found (HTTP 404)` for a
// genuinely-absent ref/path AND for a repo the token cannot see (GitHub hides private
// repos behind 404 for missing access / expired SSO / insufficient scope). Swallowing
// either as "no commits" would mask a real access failure as a false un-merged hop — the
// exact false-status this tracker must avoid. Confirm the repo itself is reachable before
// swallowing: a 200 on the bare repo endpoint proves access, so the 404 was truly about
// the ref/path; any failure probing the repo means we re-throw the original error loudly.
function repoIsAccessible(repo, run) {
  try {
    run('gh', ['api', `repos/${repo}`])
    return true
  } catch {
    return false
  }
}

export function commitsForPath(repo, path, sha, run = defaultRunner) {
  let out
  try {
    // gh api defaults to 30 results/page with no pagination. A hot terminal repo (many
    // unrelated upstream packages bumping the same manifest) can scroll an
    // older-but-still-valid bump commit past page 1 before this hop is ever checked —
    // request a larger page explicitly rather than paginate.
    out = run('gh', ['api', `repos/${repo}/commits?path=${encodeURIComponent(path)}&sha=${sha}&per_page=100`])
  } catch (err) {
    if (isNotFound(err) && repoIsAccessible(repo, run)) return []
    throw err
  }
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

// Synchronous sleep for the retry backoff below (execFileSync is sync). Default to a real
// spin-free wait; tests inject a no-op to stay instant.
function defaultSleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

// Effect: is `ancestor` contained in `descendant`'s history (i.e. an ancestor of it)?
// Powers the retention-robust terminal fallback (BCIN-8897): Jenkins discards the build that
// first carried a fix, so commit-in-changeSet correlation misses it — but the merge commit
// lives forever in the branch, so any surviving build whose built revision descends from it
// still contains the fix. The compare API's `base...head` reports `behind_by` = commits the
// base has that head lacks; behind_by === 0 means head contains everything in base, i.e.
// base is an ancestor of (or identical to) head.
//
// CRITICAL: a genuine "not contained" is a 200 with behind_by > 0, NOT a 404 — the compare
// endpoint returns 200 even for fully-diverged histories. A 404 therefore means either a
// truly-absent revision (rare for a real build SHA) OR a TRANSIENT secondary-rate-limit hit,
// which GitHub returns intermittently under rapid calls (confirmed live: the same
// `base...head` alternately 404'd and returned behind_by:0). Swallowing that transient 404 as
// "not contained" would make the ancestry correlation miss builds that DO carry the fix, so
// we RETRY a not-found with backoff before concluding false; only a persistent 404 in an
// accessible repo (revision genuinely gone) resolves to false.
export function commitContains(repo, ancestor, descendant, run = defaultRunner, sleep = defaultSleep) {
  if (ancestor === descendant) return true
  const attempts = 3
  for (let i = 0; i < attempts; i += 1) {
    try {
      return JSON.parse(run('gh', ['api', `repos/${repo}/compare/${ancestor}...${descendant}`])).behind_by === 0
    } catch (err) {
      if (!isNotFound(err)) throw err
      if (i < attempts - 1) { sleep(500 * (i + 1)); continue }
      // Retries exhausted: a persistent not-found in an accessible repo means the revision is
      // genuinely gone (unverifiable → false); an inaccessible repo is a real access failure.
      if (repoIsAccessible(repo, run)) return false
      throw err
    }
  }
  return false
}
