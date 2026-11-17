import { describe, it, expect } from 'vitest'
import { githubClient } from '../../lib/io/github.mjs'

function fakeRun(responses) {
  const calls = []
  const run = (command) => {
    calls.push(command)
    const key = command.args.find((a) => a.startsWith('repos/'))
    const hit = Object.entries(responses).find(([prefix]) => key.startsWith(prefix))
    return hit ? { status: 0, stdout: hit[1], stderr: '' } : { status: 1, stdout: '', stderr: 'HTTP 404: Not Found' }
  }
  return { run, calls }
}

describe('githubClient', () => {
  it('pull returns merge info', () => {
    const { run, calls } = fakeRun({
      'repos/mstr-kiai/server/pulls/15127': '{"merged":true,"merge_commit_sha":"7b7a","base_ref":"m2021"}',
    })
    expect(githubClient(run, '/gh').pull('mstr-kiai/server', 15127)).toEqual({ merged: true, mergeSha: '7b7a', baseRef: 'm2021' })
    expect(calls[0].cmd).toBe('/gh')
    expect(calls[0].args).toContain('--jq')
  })
  it('compare returns status counts', () => {
    const { run, calls } = fakeRun({ 'repos/o/r/compare/1111111...v1.2.3': '{"status":"ahead","ahead_by":19,"behind_by":0}' })
    expect(githubClient(run).compare('o/r', '1111111', 'v1.2.3')).toEqual({ status: 'ahead', aheadBy: 19, behindBy: 0 })
    expect(calls[0].args[1]).toBe('repos/o/r/compare/1111111...v1.2.3?per_page=1')
  })
  it('compare refuses a ref that is not a SHA or v-tag, without calling gh', () => {
    const { run, calls } = fakeRun({})
    expect(() => githubClient(run).compare('o/r', '1111111', 'main?x=1')).toThrow('deployed ref "main?x=1" is neither a commit SHA nor a v<version> tag')
    expect(calls).toEqual([])
  })
  it('fileAtRef asks for the raw media type and encodes the path', () => {
    const { run, calls } = fakeRun({ 'repos/o/r/contents/': 'RAW' })
    expect(githubClient(run).fileAtRef('o/r', 'a b/c.js', 'v1.2')).toBe('RAW')
    expect(calls[0].args).toEqual(['api', 'repos/o/r/contents/a%20b/c.js?ref=v1.2', '-H', 'Accept: application/vnd.github.raw'])
  })
  it('prFiles paginates and parses JSON lines', () => {
    const { run, calls } = fakeRun({
      'repos/o/r/pulls/5/files': '{"filename":"a.js","status":"modified","patch":"+x"}\n{"filename":"b.js","status":"added","patch":null}\n',
    })
    expect(githubClient(run).prFiles('o/r', 5)).toEqual([
      { filename: 'a.js', status: 'modified', patch: '+x' },
      { filename: 'b.js', status: 'added', patch: null },
    ])
    expect(calls[0].args).toContain('--paginate')
  })
  it('throws with gh stderr on failure', () => {
    const { run } = fakeRun({})
    expect(() => githubClient(run).pull('o/r', 1)).toThrow(/gh api repos\/o\/r\/pulls\/1 failed: HTTP 404/)
  })
})
