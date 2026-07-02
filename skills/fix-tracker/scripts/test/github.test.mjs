// skills/fix-tracker/scripts/test/github.test.mjs
import { describe, it, expect, vi } from 'vitest'
import { prView, prDiff, fileAtRef, commitsForPath, commitDiff, commitContains } from '../lib/github.mjs'

// A fake runner records the args and returns canned stdout per gh sub-invocation.
function fakeRunner(responses) {
  const calls = []
  const run = (cmd, args) => {
    calls.push({ cmd, args })
    const key = args.join(' ')
    const match = Object.keys(responses).find((k) => key.includes(k))
    if (!match) throw new Error(`no canned response for: ${key}`)
    return responses[match]
  }
  run.calls = calls
  return run
}

describe('prView', () => {
  // `gh pr view --json` has NO `merged` field — it exposes `state` (OPEN/CLOSED/MERGED).
  // Requesting `merged` makes gh exit non-zero, so the runner must ask for `state`
  // and derive the boolean. These fixtures use the REAL gh shape.
  it('maps gh pr view --json output, deriving merged from state === MERGED', () => {
    const run = fakeRunner({
      'pr view 457': JSON.stringify({
        state: 'MERGED', mergedAt: '2026-06-30T10:00:00Z', baseRefName: 'm2021',
        mergeCommit: { oid: 'abc123' }, url: 'https://github.com/mstr-modules/react-object-browser/pull/457',
      }),
    })
    const r = prView('mstr-modules/react-object-browser', 457, run)
    expect(r).toEqual({
      merged: true, mergedAt: '2026-06-30T10:00:00Z', baseRefName: 'm2021',
      mergeCommit: 'abc123', url: 'https://github.com/mstr-modules/react-object-browser/pull/457',
    })
    expect(run.calls[0].args).toContain('--repo')
    expect(run.calls[0].args).toContain('mstr-modules/react-object-browser')
    // Lock the regression: request `state`, never the non-existent `merged` field.
    const jsonArg = run.calls[0].args[run.calls[0].args.indexOf('--json') + 1]
    expect(jsonArg.split(',')).toContain('state')
    expect(jsonArg.split(',')).not.toContain('merged')
  })

  it('reports merged=false for an open PR', () => {
    const run = fakeRunner({
      'pr view 458': JSON.stringify({
        state: 'OPEN', mergedAt: null, baseRefName: 'm2021',
        mergeCommit: null, url: 'https://github.com/mstr-modules/react-object-browser/pull/458',
      }),
    })
    const r = prView('mstr-modules/react-object-browser', 458, run)
    expect(r.merged).toBe(false)
    expect(r.mergeCommit).toBe(null)
  })

  it('reports merged=false for a closed-but-unmerged PR', () => {
    const run = fakeRunner({
      'pr view 459': JSON.stringify({
        state: 'CLOSED', mergedAt: null, baseRefName: 'm2021',
        mergeCommit: null, url: 'https://github.com/mstr-modules/react-object-browser/pull/459',
      }),
    })
    expect(prView('mstr-modules/react-object-browser', 459, run).merged).toBe(false)
  })
})

describe('prDiff', () => {
  it('returns raw diff text', () => {
    const run = fakeRunner({ 'pr diff 1584': 'diff --git a/production/package.json b/production/package.json' })
    expect(prDiff('mstr-modules/react-report-editor', 1584, run)).toContain('diff --git')
  })
})

describe('fileAtRef', () => {
  it('reads a file at a ref via gh api', () => {
    const run = fakeRunner({ 'contents/production/package.json': '{"version":"3.16.73"}' })
    expect(fileAtRef('mstr-modules/react-object-browser', 'production/package.json', 'abc123', run)).toContain('3.16.73')
  })
})

describe('commitsForPath', () => {
  // A runner where the `commits?path` call throws `commitsError()` and the bare
  // `gh api repos/<owner>/<repo>` accessibility probe either succeeds (repo reachable) or
  // 404s (repo hidden from the token). Lets us exercise the ambiguous-404 disambiguation.
  const commits404Runner = ({ commitsError, repoAccessible = true }) => (cmd, args) => {
    const key = args.join(' ')
    if (key.includes('commits?path')) throw commitsError()
    if (/api repos\/[^/]+\/[^/]+$/.test(key)) {
      if (repoAccessible) return '{"full_name":"repo"}'
      const e = new Error('Command failed: gh api repos/...')
      e.stderr = 'gh: Not Found (HTTP 404)\n'
      throw e
    }
    throw new Error(`unexpected gh call: ${key}`)
  }

  it('maps the commits API to {sha, message, date} (B2: date needed for merged_at)', () => {
    const run = fakeRunner({
      'commits?path': JSON.stringify([
        { sha: 'c1', commit: { message: 'update react-report-editor version from 1.2607.21 to 1.2607.22', committer: { date: '2026-06-30T11:30:00Z' } } },
      ]),
    })
    const r = commitsForPath('mstr-kiai/web-dossier', 'production/src/react/package.json', 'm2021', run)
    expect(r).toEqual([{ sha: 'c1', message: 'update react-report-editor version from 1.2607.21 to 1.2607.22', date: '2026-06-30T11:30:00Z' }])
  })

  it('tolerates a missing committer date', () => {
    const run = fakeRunner({
      'commits?path': JSON.stringify([{ sha: 'c1', commit: { message: 'msg' } }]),
    })
    const r = commitsForPath('mstr-kiai/web-dossier', 'production/src/react/package.json', 'm2021', run)
    expect(r).toEqual([{ sha: 'c1', message: 'msg', date: null }])
  })

  // A release line that only some repos in the chain carry (e.g. react-object-browser
  // has `next` but react-report-editor does not) makes gh return 404. That is a normal
  // "not propagated to this hop" state, not a failure — the resolver must see an empty
  // commit list and record an un-merged hop, not crash the whole fix into an error card.
  it('returns [] on a 404 (ref/path absent in an ACCESSIBLE repo) instead of throwing', () => {
    const run = commits404Runner({
      commitsError: () => {
        const e = new Error('Command failed: gh api repos/x/commits?path=production%2Fpackage.json&sha=next')
        e.stderr = 'gh: Not Found (HTTP 404)\n'
        return e
      },
      repoAccessible: true,
    })
    expect(commitsForPath('mstr-modules/react-report-editor', 'production/package.json', 'next', run)).toEqual([])
  })

  // GitHub hides private repos behind a generic 404. If the repo probe ALSO 404s, the
  // original commits 404 is an access/scope failure, not an absent ref — it must re-throw
  // loudly rather than be swallowed into a false "not-propagated" hop.
  it('re-throws a 404 when the repo itself is inaccessible (access masked as 404)', () => {
    const run = commits404Runner({
      commitsError: () => {
        const e = new Error('Command failed: gh api repos/x/commits?path=production%2Fpackage.json&sha=next')
        e.stderr = 'gh: Not Found (HTTP 404)\n'
        return e
      },
      repoAccessible: false,
    })
    expect(() => commitsForPath('mstr-modules/react-report-editor', 'production/package.json', 'next', run)).toThrow('Command failed')
  })

  it('re-throws non-404 errors (auth, rate limit) so genuine failures still surface', () => {
    const run = () => {
      const e = new Error('Command failed: gh api ...')
      e.stderr = 'gh: Bad credentials (HTTP 401)\n'
      throw e
    }
    expect(() => commitsForPath('mstr-modules/react-report-editor', 'production/package.json', 'next', run)).toThrow('Command failed')
  })

  // GitHub returns `"message":"Not Found"` for a private resource a token cannot see —
  // a scope/SSO failure in disguise, carrying a NON-404 status. It must re-throw, not be
  // swallowed as an empty (falsely un-merged) hop. Anchoring isNotFound to the 404 status
  // (not the bare "Not Found" phrase) is what makes this re-throw.
  it('re-throws a 403 whose body contains "Not Found" (private-repo scope disguise)', () => {
    const run = () => {
      const e = new Error('Command failed: gh api ...')
      e.stdout = '{"message":"Not Found","documentation_url":"...","status":"403"}'
      e.stderr = 'gh: HTTP 403\n'
      throw e
    }
    expect(() => commitsForPath('mstr-modules/react-report-editor', 'production/package.json', 'next', run)).toThrow('Command failed')
  })

  it('returns [] when gh prints the 404 body to stdout ("status":"404"), repo accessible', () => {
    const run = commits404Runner({
      commitsError: () => {
        const e = new Error('Command failed: gh api ...')
        e.stdout = '{"message":"No commit found for the ref next","status":"404"}'
        return e
      },
      repoAccessible: true,
    })
    expect(commitsForPath('mstr-modules/react-report-editor', 'production/package.json', 'next', run)).toEqual([])
  })

  // execFileSync echoes the command (with the branch name in `sha=<branch>`) into
  // err.message. A branch literally containing a 404 anchor must NOT make a real auth
  // failure (401 in stderr) look like a not-found and get swallowed.
  it('re-throws a real auth failure even when the echoed branch name contains "(HTTP 404)"', () => {
    const run = () => {
      const e = new Error('Command failed: gh api repos/x/commits?path=production%2Fpackage.json&sha=fix-(HTTP 404)-x')
      e.stderr = 'gh: Bad credentials (HTTP 401)\n'
      throw e
    }
    expect(() => commitsForPath('mstr-modules/react-report-editor', 'production/package.json', 'fix-(HTTP 404)-x', run)).toThrow('Command failed')
  })

  // Live regression: `gh api` defaults to 30 results/page with no pagination. web-dossier's
  // production/src/react/package.json is bumped by many unrelated upstream packages, so an
  // older-but-still-valid bump commit can scroll past page 1 before this hop is ever
  // checked, misclassifying a genuinely-merged hop as unmerged (confirmed live: BCIN-8897's
  // report-editor->web-dossier bump commit was absent from the default 30-result page but
  // present at per_page=100). Request a larger page explicitly.
  it('requests a page larger than gh\'s 30-result default (per_page=100)', () => {
    const run = fakeRunner({ 'commits?path': '[]' })
    commitsForPath('mstr-kiai/web-dossier', 'production/src/react/package.json', 'm2021', run)
    expect(run.calls[0].args.join(' ')).toContain('per_page=100')
  })
})

// Retention-robust war correlation (BCIN-8897): a war build carrying a fix can be
// discarded by Jenkins' build-discarder before a sweep correlates it, so
// commit-in-changeSet correlation permanently misses it. Because the merge commit lives
// forever in the branch, ANY surviving successful build whose built revision descends
// from the merge commit still contains the fix. commitContains answers "is `ancestor`
// contained in `descendant`?" via the compare API's `behind_by === 0`.
describe('commitContains (git ancestry via the compare API)', () => {
  it('true when the ancestor commit is contained in the descendant (behind_by 0, status ahead)', () => {
    const run = fakeRunner({ 'compare/mergeSha...buildSha': JSON.stringify({ status: 'ahead', ahead_by: 67, behind_by: 0 }) })
    expect(commitContains('mstr-kiai/web-dossier', 'mergeSha', 'buildSha', run)).toBe(true)
    // base...head order: the merge commit is base, the build revision is head.
    expect(run.calls[0].args.join(' ')).toContain('repos/mstr-kiai/web-dossier/compare/mergeSha...buildSha')
  })

  it('true when the two commits are identical (status identical, behind_by 0)', () => {
    const run = fakeRunner({ 'compare/x...x': JSON.stringify({ status: 'identical', ahead_by: 0, behind_by: 0 }) })
    expect(commitContains('mstr-kiai/web-dossier', 'x', 'x', run)).toBe(true)
  })

  it('false when the descendant does NOT contain the ancestor (behind_by > 0)', () => {
    const run = fakeRunner({ 'compare/newer...older': JSON.stringify({ status: 'behind', ahead_by: 0, behind_by: 5 }) })
    expect(commitContains('mstr-kiai/web-dossier', 'newer', 'older', run)).toBe(false)
  })

  it('false when a diverged history leaves the ancestor uncontained (behind_by > 0)', () => {
    const run = fakeRunner({ 'compare/a...b': JSON.stringify({ status: 'diverged', ahead_by: 3, behind_by: 2 }) })
    expect(commitContains('mstr-kiai/web-dossier', 'a', 'b', run)).toBe(false)
  })

  // A build's revision can be force-pushed away / GC'd from the repo, so compare 404s.
  // In an accessible repo that means "cannot confirm containment" -> false, never a crash.
  it('false on a 404 when the repo is accessible (a build revision absent from the repo)', () => {
    const run = (cmd, args) => {
      const key = args.join(' ')
      if (key.includes('compare/')) {
        const e = new Error('Command failed: gh api repos/x/compare/a...b')
        e.stderr = 'gh: Not Found (HTTP 404)\n'
        throw e
      }
      if (/api repos\/[^/]+\/[^/]+$/.test(key)) return '{"full_name":"repo"}'
      throw new Error(`unexpected gh call: ${key}`)
    }
    expect(commitContains('mstr-kiai/web-dossier', 'a', 'b', run)).toBe(false)
  })

  it('re-throws non-404 errors (auth) so real failures still surface', () => {
    const run = () => {
      const e = new Error('Command failed: gh api ...')
      e.stderr = 'gh: Bad credentials (HTTP 401)\n'
      throw e
    }
    expect(() => commitContains('mstr-kiai/web-dossier', 'a', 'b', run)).toThrow('Command failed')
  })

  // Live regression: GitHub's compare endpoint intermittently 404s under rapid/secondary
  // rate limiting even though BOTH commits exist and the base IS an ancestor (retrying the
  // exact call returns behind_by:0). Swallowing that transient 404 as "not contained" gives
  // a FALSE NEGATIVE — the whole ancestry correlation would miss builds that do carry the
  // fix. commitContains must RETRY a not-found before concluding false.
  it('retries a transient 404 and returns the real answer on retry (not a false negative)', () => {
    let n = 0
    const run = (cmd, args) => {
      if (args.join(' ').includes('compare/')) {
        n += 1
        if (n === 1) { const e = new Error('gh: Not Found (HTTP 404)'); e.stderr = 'gh: Not Found (HTTP 404)\n'; throw e }
        return JSON.stringify({ status: 'ahead', ahead_by: 192, behind_by: 0 })
      }
      throw new Error(`unexpected: ${args.join(' ')}`)
    }
    // sleep injected as a no-op so the test is instant
    expect(commitContains('mstr-kiai/web-dossier', 'merge', 'buildSha', run, () => {})).toBe(true)
    expect(n).toBeGreaterThanOrEqual(2)
  })

  it('concludes false only after retries are exhausted on a persistent 404 (repo accessible)', () => {
    let compares = 0
    const run = (cmd, args) => {
      const key = args.join(' ')
      if (key.includes('compare/')) { compares += 1; const e = new Error('404'); e.stderr = 'gh: Not Found (HTTP 404)\n'; throw e }
      if (/api repos\/[^/]+\/[^/]+$/.test(key)) return '{"full_name":"repo"}'
      throw new Error(`unexpected: ${key}`)
    }
    expect(commitContains('mstr-kiai/web-dossier', 'a', 'b', run, () => {})).toBe(false)
    expect(compares).toBeGreaterThan(1) // retried before giving up
  })
})

describe('commitDiff (B2 — Option A: version-match commit-history walk, no hardcoded PR number)', () => {
  it('fetches a single commit diff via gh api repos/<repo>/commits/<sha>', () => {
    const run = fakeRunner({
      'commits/abc123': 'diff --git a/production/package.json b/production/package.json',
    })
    const out = commitDiff('mstr-modules/react-report-editor', 'abc123', run)
    expect(out).toContain('diff --git')
    expect(run.calls[0].args).toContain('repos/mstr-modules/react-report-editor/commits/abc123')
  })
})
