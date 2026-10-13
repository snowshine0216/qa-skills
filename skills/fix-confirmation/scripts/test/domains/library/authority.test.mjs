import { expect, test } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { runLibraryConfirmation } from '../../../lib/domains/library/workflow.mjs'
import { fixtureBundle } from './fixtures/bundle.mjs'

const target = { artifact: 'fixture-build', environment: 'controlled-library', configuration: 'config-1' }
const fixture = { url: 'http://127.0.0.1:43210/', target }

test('changed data without matching explicit authority saves blocked input before any browser action', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-authority-'))
  try {
    const bundle = fixtureBundle(fixture)
    bundle.library.authority.data = { ...bundle.library.data }
    bundle.library.data.filter = 'South'
    bundle.input.checks[1].oracle = 'Rows: South'
    let opened = false
    const store = createEvidenceStore({ fixtureRoot: join(root, 'records') })
    const result = await runLibraryConfirmation(bundle, { store, root, openBrowser: async () => { opened = true; throw new Error('No browser allowed') } })
    expect(opened).toBe(false)
    expect(result).toMatchObject({ verdict: 'blocked', review: { state: 'pending' }, save: { verified: true } })
    expect((await store.read(result.workId)).snapshot.observations[0].blocker.reason).toContain('data')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test.each([
  ['missing authority', bundle => { bundle.library.authority.permitted = false }],
  ['remote origin', bundle => { bundle.library.url = 'https://example.invalid/' }],
  ['other surface', bundle => { bundle.library.adapter = 'Webstation' }],
  ['inherited check name', bundle => { bundle.input.checks[0].id = 'constructor' }],
  ['inherited action name', bundle => { bundle.input.checks[0].action = 'toString' }],
  ['wrong build', bundle => { bundle.library.authority.target = { ...target, artifact: 'wrong' } }],
  ['missing action', bundle => { delete bundle.input.checks[0].action }],
  ['missing oracle', bundle => { bundle.input.checks[0].oracle = 'Wrong expected value' }],
])('%s retains pending blocked scope and executes no browser actions', async (_name, change) => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-guard-'))
  try {
    const bundle = fixtureBundle(fixture)
    change(bundle)
    const store = createEvidenceStore({ fixtureRoot: join(root, 'records') })
    const result = await runLibraryConfirmation(bundle, { store, root,
      openBrowser: async () => { throw new Error('Forbidden browser action') } })
    expect(result).toMatchObject({ verdict: 'blocked', save: { verified: true }, review: { state: 'pending' } })
    const saved = await store.read(result.workId)
    expect(saved.snapshot.observations.every(observation => observation.observed === 'Browser actions not executed')).toBe(true)
    expect(saved.snapshot.attempts).toHaveLength(1)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('missing browser dependency retains blocked input with typed dependency exit and no fallback', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-dependency-'))
  try {
    const bundle = fixtureBundle(fixture)
    const store = createEvidenceStore({ fixtureRoot: join(root, 'records') })
    const result = await runLibraryConfirmation(bundle, { store, root,
      openBrowser: async () => { throw Object.assign(new Error('Browser dependency unavailable'), { code: 'ERR_MODULE_NOT_FOUND' }) } })
    expect(result).toMatchObject({ exitCode: 2, verdict: 'blocked', review: { state: 'pending' }, save: { verified: true } })
    expect((await store.read(result.workId)).snapshot.observations.every(item => item.status === 'blocked')).toBe(true)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('unavailable saved-work read uses existing FC recovery export before browser actions', async () => {
  const bundle = fixtureBundle(fixture)
  bundle.input = { apiVersion: 'q4-workflow/v1', permitted: true, actor: 'synthetic-operator', sourceKey: 'controlled:unavailable-resume',
    resume: { workId: 'saved-fixture-work', revisionId: 'saved-revision', digest: 'saved-digest' } }
  const store = { read: async () => { throw new Error('Fixture persistence unavailable') }, append: async () => { throw new Error('No append possible') } }
  const result = await runLibraryConfirmation(bundle, { store, root: '/unused-controlled-capture',
    openBrowser: async () => { throw new Error('No browser action authorized') } })
  expect(result).toMatchObject({ exitCode: 3, verdict: null, review: { state: 'pending' } })
  expect(result.export).toBeDefined()
  expect(result.export.disposition).toBe('pending-import')
})
