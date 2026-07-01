// skills/fix-tracker/scripts/test/resolve.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { resolveFix } from '../lib/resolve.mjs'

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const read = (f) => readFileSync(join(FIX, f), 'utf8')
const TOPO = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'config', 'topology.json'), 'utf8'),
)

const REPORT_EDITOR_PKG_AT_1584 = JSON.stringify({
  name: '@mstr/react-report-editor', version: '1.2607.22',
  dependencies: { '@mstr/react-object-browser': '^3.16.73' },
})

// Fake github adapter driven by the recorded fixtures. B2 (Option A): the aggregator
// hop (report-editor) is resolved via commitsForPath + commitDiff (version-match),
// same shape as the terminal hop — no PR-number seeding, no prView(_, 0).
function fakeGithub(overrides = {}) {
  return {
    prView: (repo, number) => {
      if (repo.endsWith('react-object-browser')) return { merged: true, mergedAt: '2026-06-30T09:00:00Z', baseRefName: 'm2021', mergeCommit: 'ob457', url: `https://github.com/${repo}/pull/${number}` }
      throw new Error(`unexpected prView ${repo}`)
    },
    fileAtRef: (repo, path, ref) => {
      if (ref === 'ob457') return read('object-browser-457-package.json')
      if (ref === 're1584') return REPORT_EDITOR_PKG_AT_1584
      throw new Error(`unexpected fileAtRef ${repo} ${ref}`)
    },
    commitsForPath: (repo) => {
      if (repo.endsWith('react-report-editor')) {
        if (overrides.reCommits) return overrides.reCommits
        if (overrides.reSeen === false) return []
        return [{ sha: 're1584', message: 'BCIN-8897; bump', date: '2026-06-30T11:00:00Z' }]
      }
      // web-dossier
      if (overrides.wdSeen === false) return []
      if (overrides.wdCommits) return overrides.wdCommits
      return [{ sha: '6be12ea0', message: 'update react-report-editor version from 1.2607.21 to 1.2607.22', date: '2026-06-30T12:00:00Z' }]
    },
    commitDiff: (repo, sha) => {
      if (repo.endsWith('react-report-editor') && sha === 're1584') return read('report-editor-1584.diff')
      return ''
    },
  }
}
function fakeJenkins(built = false) {
  return {
    findWarBuild: () => built ? { number: 842, result: 'SUCCESS', warVersion: '11.6.0700.12345' } : null,
    // image is located by the war's version (not a commit); assert the resolver forwards it
    findImageBuildByVersion: (job, version) =>
      built && version === '11.6.0700.12345' ? { number: 843, result: 'SUCCESS', dockerTag: 'm2021-11.6.0700.12345' } : null,
  }
}

const ROOT = { owner: 'mstr-modules', repo: 'react-object-browser', number: 457 }

describe('resolveFix', () => {
  it('full chain: version trail object-browser@3.16.73 -> report-editor@1.2607.22, built', () => {
    const fix = resolveFix({ rootPr: ROOT, topology: TOPO, deps: { github: fakeGithub(), jenkins: fakeJenkins(true) } })
    expect(fix.release_line).toBe('m2021')
    expect(fix.hops[0].published_version).toBe('3.16.73')
    expect(fix.hops[1].published_version).toBe('1.2607.22')
    expect(fix.hops[1].kind).toBe('human')
    expect(fix.hops[1].merged_at).toBe('2026-06-30T11:00:00Z')
    expect(fix.hops[2].repo).toBe('mstr-kiai/web-dossier')
    expect(fix.hops[2].downstream_change.ref).toBe('6be12ea0')
    expect(fix.hops[2].merged_at).toBe('2026-06-30T12:00:00Z')
    expect(fix.terminal.war).toEqual({ number: 842, result: 'SUCCESS', warVersion: '11.6.0700.12345' })
    expect(fix.terminal.image.dockerTag).toBe('m2021-11.6.0700.12345')
    // B6 regression: `since` must be the web-dossier bump's merged_at, not always
    // null, so model.mjs can detect a stuck build (bumped, no war/image result yet)
    // past autoStallHours instead of showing "Building" forever.
    expect(fix.terminal.since).toBe('2026-06-30T12:00:00Z')
  })

  it('partial: report-editor not merged -> only root hop resolved, waiting on report-editor', () => {
    const fix = resolveFix({ rootPr: ROOT, topology: TOPO, deps: { github: fakeGithub({ reSeen: false }), jenkins: fakeJenkins(false) } })
    expect(fix.hops[0].merged).toBe(true)
    expect(fix.hops[1].merged).toBe(false)
    expect(fix.hops[1].downstream_change).toBeNull()
    expect(fix.terminal.war).toBeNull()
  })

  it('partial: report-editor merged but web-dossier auto-bump not seen', () => {
    const fix = resolveFix({ rootPr: ROOT, topology: TOPO, deps: { github: fakeGithub({ wdSeen: false }), jenkins: fakeJenkins(false) } })
    expect(fix.hops[1].merged).toBe(true)
    expect(fix.hops[2].merged).toBe(false)
    expect(fix.hops[2].downstream_change).toBeNull()
  })

  // B1 regression: web-dossier bumps report-editor repeatedly; newest-first commit
  // history must not attribute the FIRST bump-shaped commit it finds — it must pick
  // the one whose `to` version equals the upstream (report-editor) published version
  // (1.2607.22 here), not an earlier/later bump to a different version.
  it('picks the web-dossier commit whose bump matches the upstream published version, not just the first bump-shaped commit', () => {
    const fix = resolveFix({
      rootPr: ROOT,
      topology: TOPO,
      deps: {
        github: fakeGithub({
          wdCommits: [
            // newest-first history: a LATER bump to a version we do not want
            { sha: 'wrongsha1', message: 'update react-report-editor version from 1.2607.22 to 1.2607.23', date: '2026-07-01T00:00:00Z' },
            // the commit that actually matches report-editor's published version (1.2607.22)
            { sha: '6be12ea0', message: 'update react-report-editor version from 1.2607.21 to 1.2607.22', date: '2026-06-30T12:00:00Z' },
          ],
        }),
        jenkins: fakeJenkins(false),
      },
    })
    expect(fix.hops[2].merged).toBe(true)
    expect(fix.hops[2].downstream_change.ref).toBe('6be12ea0')
  })

  // B2 regression (Option A): the aggregator hop must be resolved by walking
  // commitsForPath + checking each commit's diff for a version-matched dep bump —
  // never prView(repo, 0) / prDiff(repo, 0). A commit whose diff bumps the package to
  // a DIFFERENT version than upstream published must not be picked.
  describe('aggregatorHop (B2 — version-match commit-history walk, no hardcoded PR number)', () => {
    it('resolves via the version-matched commit, ignoring an earlier non-matching bump commit', () => {
      const github = fakeGithub({
        reCommits: [
          { sha: 'wrong-re-commit', message: 'unrelated bump', date: '2026-06-29T00:00:00Z' },
          { sha: 're1584', message: 'BCIN-8897; bump', date: '2026-06-30T11:00:00Z' },
        ],
      })
      // wrong-re-commit's diff does not bump @mstr/react-object-browser at all
      const originalDiff = github.commitDiff
      github.commitDiff = (repo, sha) => {
        if (sha === 'wrong-re-commit') return 'diff --git a/production/package.json b/production/package.json\n'
        return originalDiff(repo, sha)
      }
      const fix = resolveFix({ rootPr: ROOT, topology: TOPO, deps: { github, jenkins: fakeJenkins(false) } })
      expect(fix.hops[1].merged).toBe(true)
      expect(fix.hops[1].downstream_change.ref).toBe('re1584')
      expect(fix.hops[1].downstream_change.type).toBe('commit')
      expect(fix.hops[1].kind).toBe('human')
      expect(fix.hops[1].published_version).toBe('1.2607.22')
    })

    it('unmerged: no commit in history bumps to the upstream version -> merged:false, no PR-number probing', () => {
      const fix = resolveFix({ rootPr: ROOT, topology: TOPO, deps: { github: fakeGithub({ reSeen: false }), jenkins: fakeJenkins(false) } })
      expect(fix.hops[1].merged).toBe(false)
      expect(fix.hops[1].published_version).toBeNull()
      expect(fix.hops[1].downstream_change).toBeNull()
    })
  })

  // BCIN-8897 live regression: react-object-browser's root PR base branch is "next",
  // but react-report-editor and web-dossier only have a bare "m2021" branch (no
  // "next") — confirmed live via `gh api repos/.../branches/next` (404 on
  // report-editor) and a real merged bump commit on report-editor's "m2021" branch.
  // Before this fix, releaseLine was propagated verbatim from the root PR's base
  // branch, so every downstream commitsForPath call queried the wrong branch name and
  // the hop was permanently misclassified as unmerged.
  it('cross-repo release-line aliasing: root PR base branch name differs from downstream repos, hop still resolves', () => {
    const github = fakeGithub()
    const originalPrView = github.prView
    github.prView = (repo, number) => ({ ...originalPrView(repo, number), baseRefName: 'next' })
    const originalCommitsForPath = github.commitsForPath
    github.commitsForPath = (repo, manifest, branch) => {
      // Simulate the real 404-tolerant empty result when queried on the wrong branch.
      if ((repo.endsWith('react-report-editor') || repo.endsWith('web-dossier')) && branch !== 'm2021') return []
      return originalCommitsForPath(repo, manifest, branch)
    }
    const fix = resolveFix({ rootPr: ROOT, topology: TOPO, deps: { github, jenkins: fakeJenkins(true) } })
    expect(fix.release_line).toBe('m2021')
    expect(fix.hops[1].merged).toBe(true)
    expect(fix.hops[2].merged).toBe(true)
    expect(fix.terminal.war).not.toBeNull()
  })
})
