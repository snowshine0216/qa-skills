import { expect, test } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { runLibraryConfirmation } from '../../../lib/domains/library/workflow.mjs'
import { openControlledBrowser } from '../../../lib/domains/library/driver.mjs'
import { startFixture } from './fixtures/server.mjs'
import { fixtureBundle } from './fixtures/bundle.mjs'

test('owned real browser closes after durable repro and saves interrupted lifecycle with outstanding checks', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-interrupt-'))
  const fixture = await startFixture()
  let session
  try {
    const store = createEvidenceStore({ fixtureRoot: join(root, 'records') })
    const observingStore = { ...store, append: async request => {
      const saved = await store.append(request)
      if (request.sourceKey.endsWith(':check/repro')) await session.close()
      return saved
    } }
    const result = await runLibraryConfirmation(fixtureBundle(fixture), { store: observingStore, root,
      openBrowser: async library => { session = await openControlledBrowser(library); return session } })
    expect(result).toMatchObject({ lifecycle: 'interrupted', verdict: null, save: { verified: true }, exitCode: 3 })
    expect((await store.read(result.workId)).snapshot.observations.map(item => item.checkId)).toEqual(['repro'])
    expect(result.outstandingChecks).toEqual(['regression-1', 'regression-2'])
  } finally { if (session) await session.close(); await fixture.close(); rmSync(root, { recursive: true, force: true }) }
}, 25000)
