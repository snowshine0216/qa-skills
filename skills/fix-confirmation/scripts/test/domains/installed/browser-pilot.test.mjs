import { beforeAll, afterAll, test, expect } from 'vitest'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { installation, sha } from './fixtures/installation.mjs'
import { browserCase } from './fixtures/browser-chain.mjs'
import { retain } from './fixtures/retain.mjs'

let fixture
beforeAll(() => { fixture = installation() })
afterAll(() => fixture.cleanup())
const cases = ['pass', 'fail-block', 'blocked', 'interrupted'].flatMap(mode => [1440, 390].map(width => [mode, width]))
//Eachcase at most two20s public processes plus realbrowser interaction/setup10s headroom.
test.each(cases)('installed real controlled %s at width%s binds browser evidence and durable recovery', async (mode, width) => {
  const captures = process.env.T17_CAPTURE_ROOT ?? join(fixture.root, 'captures')
  const chain = await browserCase(fixture, mode, width, captures)
  expect(chain.command.exit, chain.command.stderr + chain.command.stdout).toBe(0)
  expect(chain.result.verdict).toBe(mode === 'pass' || mode === 'interrupted' ? 'confirmed' : mode === 'fail-block' ? 'failed' : 'blocked')
  expect(chain.result.save.verified).toBe(true)
  expect(chain.result.review.state).toBe('pending')
  if (mode === 'interrupted') {
    expect(chain.interrupted).toMatchObject({ lifecycle: 'interrupted', verdict: null, exitCode: 3, save: { verified: true } })
    expect(chain.result.attemptCount).toBe(2)
    expect(chain.saved.snapshot.observations[0].carriedFrom).toBeDefined()
  }
  const observations = chain.saved.snapshot.observations
  expect(observations).toHaveLength(3)
  for (const observation of observations) {
    const reference = observation.evidence[0], manifest = JSON.parse(reference.content)
    const image = readFileSync(join(captures, mode+'-'+width, manifest.image.path))
    expect(sha(image)).toBe(manifest.image.sha256)
    expect(image.readUInt32BE(16)).toBe(width)
    expect(image.readUInt32BE(20)).toBe(width === 1440 ? 900 : 844)
    expect(manifest.target).toEqual(chain.bundle.input.target)
  }
  retain('browser-'+mode+'-'+width, fixture, chain)
}, 50000)
//Two20s process bounds plus10s realbrowser/setup headroom.
test('actual installed process dies after durable repro and fresh public process repeats no invented unsaved check', async () => {
  const { startFixture } = await fixture.module('skills/fix-confirmation/scripts/test/domains/library/fixtures/server.mjs')
  const { fixtureBundle } = await fixture.module('skills/fix-confirmation/scripts/test/domains/library/fixtures/bundle.mjs')
  const { createEvidenceStore } = await fixture.module('lib/q4-workflow/evidence/store.mjs')
  const { crashProcess, browserDispatch } = await import('./fixtures/browser-chain.mjs')
  const server = await startFixture(), f = { ...fixture, state: join(fixture.state, 'actual-crash') }
  const captures = join(process.env.T17_CAPTURE_ROOT ?? join(f.root, 'captures'), 'actual-crash')
  try {
    const bundle = fixtureBundle(server, { sourceKey: 'installed:actual-crash' })
    bundle.input.workId = 'installed-crash'
    const killed = await crashProcess(f, bundle, captures)
    expect(killed.signal, killed.stderr).toBe('SIGKILL')
    const store = createEvidenceStore({ fixtureRoot: join(f.state, 'records') }), before = await store.read('installed-crash')
    expect(before.snapshot.observations).toHaveLength(1)
    expect(before.snapshot.lifecycle).toBe('running')
    const resumed = await browserDispatch(f, { library: bundle.library, input: { apiVersion: 'q4-workflow/v1',
      actor: 'synthetic-operator', permitted: true, sourceKey: 'installed:crash-resume', resume: {
        workId: before.id, revisionId: before.revisionId, digest: before.digest } } }, captures)
    expect(resumed.exit, resumed.stderr).toBe(0)
    expect(resumed.result).toMatchObject({ workId: before.id, verdict: 'confirmed', attemptCount: 2 })
    const after = await store.read(before.id)
    expect(after.snapshot.attempts[0].lifecycle).toBe('interrupted')
    retain('browser-actual-process-crash', fixture, { killed, before, resumed, after, bundle })
  } finally { await server.close() }
}, 50000)
