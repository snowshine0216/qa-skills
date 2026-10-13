import { expect, test } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { runLibraryConfirmation } from '../../../lib/domains/library/workflow.mjs'
import { startFixture } from './fixtures/server.mjs'
import { fixtureBundle } from './fixtures/bundle.mjs'

test.each([
  ['pass', 'confirmed', ['pass', 'pass', 'pass']],
  ['fail-block', 'failed', ['fail', 'blocked', 'pass']],
  ['blocked', 'blocked', ['pass', 'blocked', 'pass']],
])('real controlled %s retains granular outcomes and pending closeout', async (mode, verdict, statuses) => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-matrix-'))
  const fixture = await startFixture({ mode })
  try {
    const store = createEvidenceStore({ fixtureRoot: join(root, 'records') })
    const result = await runLibraryConfirmation(fixtureBundle(fixture), { store, root: join(root, 'captures') })
    expect(result).toMatchObject({ verdict, review: { state: 'pending' }, save: { verified: true } })
    const saved = await store.read(result.workId)
    expect(saved.snapshot.observations.map(item => item.status)).toEqual(statuses)
    expect(saved.snapshot.observations.every(item => item.matchingTarget && item.evidence[0].integrity)).toBe(true)
    expect(result.limitations.join(' ')).toContain('no actual customer fix confirmation')
  } finally { await fixture.close(); rmSync(root, { recursive: true, force: true }) }
}, 25000)

test('declared authorized build cannot replace different actual page target', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-target-'))
  const fixture = await startFixture()
  try {
    const bundle = fixtureBundle(fixture)
    bundle.input.target = { ...fixture.target, artifact: 'declared-other-build' }
    bundle.library.authority.target = bundle.input.target
    const store = createEvidenceStore({ fixtureRoot: join(root, 'records') })
    const result = await runLibraryConfirmation(bundle, { store, root: join(root, 'captures') })
    expect(result.verdict).toBe('blocked')
    const saved = await store.read(result.workId)
    expect(saved.snapshot.observations.every(item => !item.matchingTarget && item.status === 'blocked')).toBe(true)
    expect(saved.snapshot.observations[0].observed).toContain('Actual fixture target')
  } finally { await fixture.close(); rmSync(root, { recursive: true, force: true }) }
}, 25000)

test('caller changes after admission cannot change authorized data used by real browser actions', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-immutable-'))
  const fixture = await startFixture()
  try {
    const bundle = fixtureBundle(fixture)
    const store = createEvidenceStore({ fixtureRoot: join(root, 'records') })
    const { openControlledBrowser } = await import('../../../lib/domains/library/driver.mjs')
    const result = await runLibraryConfirmation(bundle, { store, root: join(root, 'captures'), openBrowser: async library => {
      bundle.library.data.prompt = 'South'
      return openControlledBrowser(library)
    } })
    expect(result.verdict).toBe('confirmed')
    expect((await store.read(result.workId)).snapshot.observations[0].observed).toBe('Prompt accepted: North')
  } finally { await fixture.close(); rmSync(root, { recursive: true, force: true }) }
}, 25000)
