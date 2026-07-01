// skills/fix-tracker/scripts/test/github.test.mjs
import { describe, it, expect, vi } from 'vitest'
import { prView, prDiff, fileAtRef, commitsForPath, commitDiff } from '../lib/github.mjs'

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
  it('maps gh pr view --json output', () => {
    const run = fakeRunner({
      'pr view 457': JSON.stringify({
        merged: true, mergedAt: '2026-06-30T10:00:00Z', baseRefName: 'm2021',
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
