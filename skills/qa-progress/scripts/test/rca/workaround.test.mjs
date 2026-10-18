import { afterEach, expect, test } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace } from '../collection/fixtures/workspace.mjs'
import { ACTOR, NOW, firstCapture, proposedWorkaround, saveFailed, uncertainSave, verifiedWorkaround } from './fixtures/cases.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))

function rcaSpace() {
  const space = workspace()
  const ownerHome = join(space.root, 'rca-home'); mkdirSync(ownerHome)
  spaces.push(space)
  const write = value => { const path = join(space.root, `in-${Date.now()}-${Math.random()}.json`); writeFileSync(path, JSON.stringify(value)); return path }
  const draft = request => runQaProgressCli(['draft-rca', '--input', write(request), '--fixture-root', space.store,
    '--rca-owner-root', ownerHome])
  return { ...space, ownerHome, draft }
}

test('AC26 first capture of unresolved eligible issue awaits resolution with no RCA draft', async () => {
  const space = rcaSpace()
  const result = await space.draft(firstCapture)
  expect(result).toMatchObject({ exitCode: 0, disposition: 'awaiting-resolution', draft: null, effects: { jira: 0, publication: 0 } })
  expect(existsSync(join(space.ownerHome, 'BCIN-101'))).toBe(false)
})

test('AC27 proposed unverified workaround stays pending verification with no product-fixed or recovery claim', async () => {
  const space = rcaSpace()
  const result = await space.draft(proposedWorkaround)
  expect(result).toMatchObject({ exitCode: 0, disposition: 'pending-verification', draft: null,
    claims: { productFixed: false, customerRecovery: false } })
})

test('AC28/AC30 verified effective workaround drafts one unreviewed short RCA without code/PR or Jira/publication', async () => {
  const space = rcaSpace()
  const result = await space.draft(verifiedWorkaround)
  expect(result).toMatchObject({ exitCode: 0, disposition: 'drafted', draft: { review: 'unreviewed', path: 'workaround' },
    effects: { jira: 0, publication: 0 } })
  expect(result.draft.canonical).toMatchObject({ readback: true, digest: expect.any(String) })
  const artifact = readFileSync(result.draft.canonical.path, 'utf8')
  expect(artifact).toContain('provisional/unknown')
  expect(artifact).toContain('Export still fails')
  expect(artifact).toContain('affected Library Home case only')
  const replay = await space.draft(verifiedWorkaround)
  expect(replay).toMatchObject({ exitCode: 0, disposition: 'drafted', draft: { replay: true } })
  expect(replay.draft.canonical.digest).toBe(result.draft.canonical.digest)
})

test('AC29 failed or uncertain verification save yields pending export and never a drafted success; readback recovers once', async () => {
  const space = rcaSpace()
  expect(await space.draft(saveFailed)).toMatchObject({ exitCode: 3, disposition: 'pending-export', draft: null,
    pendingExport: { retryKey: 'verify:BCIN-104' } })
  expect(await space.draft(uncertainSave)).toMatchObject({ exitCode: 3, disposition: 'pending-export', draft: null })
  const recovered = await space.draft(verifiedWorkaround)
  expect(recovered).toMatchObject({ exitCode: 0, disposition: 'drafted', draft: { review: 'unreviewed' } })
  expect(recovered.gates).toMatchObject({ fcHumanAcceptance: 'not-required' })
})
