// Before a release is tracked, Jira must return at least one population feature for it
// (SPEC-feature-delivery §3.1). Jira is the in-process fake behind the invoker's run seam.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createInvoker } from '../../../lib/readers/jira/client.mjs'
import { createReleaseCheck, releaseHasFeatures } from '../../../lib/readers/delivery/featureCheck.mjs'
import { baseWorld, fakeRun, population } from './fakeJira.mjs'

const OWNERS = ['557058:f1aadaf6-0464-4c4b-918e-d2527198eb40']
const check = (world, calls = []) => releaseHasFeatures(createInvoker({ run: fakeRun(world, calls) }).invoke, { release: '26.12', owners: OWNERS })

describe('releaseHasFeatures', () => {
  it('one Feature is enough: a single search asking for at most one issue', async () => {
    const calls = []
    expect(await check(baseWorld(), calls)).toEqual({ ok: true, found: true })
    expect(calls).toHaveLength(1)
    expect(calls[0][0]).toBe('search')
    expect(calls[0][1]).toMatch(/^issuetype = Feature .*= "26\.12"/)
    expect(calls[0][3]).toBe('1')
  })

  it('no Feature but an ER story counts too', async () => {
    const calls = []
    const world = baseWorld({ populations: { '26.12': { features: [], stories: population().stories } } })
    expect(await check(world, calls)).toEqual({ ok: true, found: true })
    expect(calls.map((c) => c[1].split(' AND ')[0])).toEqual(['issuetype = Feature', 'issuetype = Story'])
  })

  it('neither → found false', async () => {
    expect(await check(baseWorld({ populations: {} }))).toEqual({ ok: true, found: false })
  })

  it('a failed search is the Jira code, never a guess', async () => {
    expect(await check(baseWorld({ fail: { 'features:26.12': 'NETWORK' } }))).toEqual({ ok: false, code: 'NETWORK' })
    const storyFails = baseWorld({ populations: {}, fail: { 'stories:26.12': 'AUTH' } })
    expect(await check(storyFails)).toEqual({ ok: false, code: 'AUTH' })
  })

  it('a malformed answer is MALFORMED', async () => {
    const run = async () => ({ exitCode: 0, stdout: '{"nope":1}', timedOut: false })
    expect(await releaseHasFeatures(createInvoker({ run }).invoke, { release: '26.12', owners: OWNERS })).toEqual({ ok: false, code: 'MALFORMED' })
  })
})

describe('createReleaseCheck', () => {
  it('reads the owners from the config; an unreadable config is CONFIG_INVALID', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fd-check-'))
    try {
      const bad = join(dir, 'bad.json')
      writeFileSync(bad, '{}')
      expect(await createReleaseCheck({ configPath: bad, run: fakeRun(baseWorld()) })('26.12')).toEqual({ ok: false, code: 'CONFIG_INVALID' })
      expect(await createReleaseCheck({ run: fakeRun(baseWorld()) })('26.12')).toEqual({ ok: true, found: true })
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
