import { expect, test } from 'vitest'
import { liveSearchPage, packageSearchPage } from '../../lib/sources/github-adapters.mjs'

// T13-01: the pull-detail read is a read-only `gh api -X GET repos/mstr-kiai/web-dossier/pulls/{n}`.
test('T13-01 the live pull-detail read is one GET of repos/mstr-kiai/web-dossier/pulls/{n}', async () => {
  const calls = []
  const reader = liveSearchPage(args => { calls.push(args); return JSON.stringify({ number: 25170, additions: 230 }) })
  expect(await reader.pullDetail(25170)).toEqual({ number: 25170, additions: 230 })
  expect(calls).toEqual([['api', '-X', 'GET', 'repos/mstr-kiai/web-dossier/pulls/25170']])
})

test('T13-01 a failed live pull-detail read carries the HTTP status, or null when none is printed', async () => {
  const failing = stderr => liveSearchPage(() => { throw Object.assign(new Error('gh failed'), { stderr }) })
  await expect(failing('gh: Not Found (HTTP 404)').pullDetail(1)).rejects.toMatchObject({ type: 'GITHUB_API_ERROR', status: 404 })
  await expect(failing('connection reset').pullDetail(1)).rejects.toMatchObject({ type: 'GITHUB_API_ERROR', status: null })
})

test('T13-01 a retained package replays pull details by number; a missing page is refused, never invented', async () => {
  const reader = packageSearchPage({ github: [], githubPulls: [{ number: 7, response: { number: 7, body: 'b' } },
    { number: 8, error: { status: 404 } }] })
  const detail = await reader.pullDetail(7)
  expect(detail).toEqual({ number: 7, body: 'b' })
  detail.body = 'changed'
  expect(await reader.pullDetail(7)).toEqual({ number: 7, body: 'b' })
  await expect(reader.pullDetail(8)).rejects.toMatchObject({ status: 404 })
  await expect(reader.pullDetail(9)).rejects.toMatchObject({ status: 400 })
})

test('T13-01 a package without pull-detail pages has no detail reader', () => {
  expect(packageSearchPage({ github: [] }).pullDetail).toBeNull()
  expect(packageSearchPage({})).toBeNull()
})
