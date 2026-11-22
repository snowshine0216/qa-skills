import { describe, expect, it } from 'vitest'
import { blockingField, metBySetup, startLine, unresolvedInputs, unresolvedWarnings } from '../../lib/hand/unresolved.mjs'
import { prose } from '../handoff/fixtures.mjs'
import { copySetupItem, qaItem, setupItem, unresolvedAccount } from './fixtures.mjs'

const GUID = '0123456789ABCDEF0123456789ABCDEF'

describe('blockingField (owner decision B)', () => {
  it('only the account (user or password) blocks a hand check; an unresolved open URL does not', () => {
    expect(blockingField(qaItem().kase)).toBeNull()
    expect(blockingField(qaItem({ openUrl: false }).kase)).toBeNull()
    expect(blockingField(unresolvedAccount().kase)).toBe('account')
    const k = qaItem().kase
    expect(blockingField({ ...k, account: { ...k.account, password: { unresolved: 'no password', secret: true } } })).toBe('account')
  })
})

describe('unresolvedInputs', () => {
  it('is empty when the open URL and every step are resolved', () => {
    const { kase, packet } = qaItem()
    expect(unresolvedInputs(kase, packet)).toEqual([])
  })

  it('names an unresolved open URL with what is missing, and the GUID reasons it names', () => {
    const { kase, packet } = qaItem({ openUrl: false })
    expect(unresolvedInputs(kase, packet)).toEqual([{ field: 'openUrl', missing: 'need reportConstants.thresholdReport GUID' }])
    const derived = { ...kase, openUrl: { unresolved: 'need object.guid' }, object: { name: { unresolved: 'x' }, guid: { unresolved: 'need dossier.id: not a string constant' } } }
    expect(unresolvedInputs(derived, packet)).toEqual([{ field: 'openUrl', missing: 'need object.guid; object.guid: need dossier.id: not a string constant' }])
  })

  it('names a later step that holds an UNRESOLVED marker (an object GUID the script did not give)', () => {
    const { kase, packet } = qaItem({ p: prose({ steps: ['Open x as {{login}}', '1. Open the grid', '2. Open UNRESOLVED — need sourceReport GUID in the editor', '3. Expect total 42'] }) })
    expect(unresolvedInputs(kase, packet)).toEqual([{ field: 'step 2', missing: 'need sourceReport GUID in the editor' }])
  })

  it('unresolvedWarnings: one plain line per input', () => {
    expect(unresolvedWarnings([{ field: 'openUrl', missing: 'need the GUID' }])).toEqual(['unresolved openUrl: need the GUID'])
  })
})

describe('startLine', () => {
  it('the Library home (and the project when known) instead of a broken URL', () => {
    const { kase } = qaItem({ openUrl: false })
    expect(startLine(kase)).toBe('Open: start at the Library home https://lib.test/MicroStrategyLibrary/')
    const inProject = { ...kase, project: { name: { value: 'Tutorial', source: 'console:L5' }, guid: { value: GUID, source: 'console:L5' } } }
    expect(startLine(inProject)).toBe(`Open: start at the Library home https://lib.test/MicroStrategyLibrary/ (the object is in project Tutorial, ${GUID})`)
    expect(startLine({ ...kase, baseUrl: { unresolved: 'no base URL' } })).toBe('Open: start at Library home')
  })
})

describe('unresolvedInputs: an open URL the setup provides (SPEC-hand-check F1 shape (b))', () => {
  it('is not an unresolved input when the packet has setup steps and the base URL is known', () => {
    const { kase, packet } = setupItem()
    expect(unresolvedInputs(kase, packet)).toEqual([])
  })

  it('still is one when the base URL is unresolved (hand-setup has nowhere to call)', () => {
    const item = setupItem()
    const kase = { ...item.kase, baseUrl: { unresolved: 'no baseUrl on the env line' } }
    expect(unresolvedInputs(kase, item.packet).map((u) => u.field)).toEqual(['openUrl'])
  })
})

// Coordinator decision (2026-11-21): a judge step marker naming the object a REST setup step creates
// is met by that step (custom-app.create: a custom app / customAppId / app id / config id).
describe('step markers met by the setup step', () => {
  const STEPS = (marker) => ['Open x as {{login}}', `1. Create the custom app; ${marker}`, '2. Open the custom app by its id', '3. Expect total 42']
  const withSetup = (marker) => setupItem({ p: prose({ steps: STEPS(marker) }) })

  it.each([
    ['UNRESOLVED — need customAppIdLibraryHomeDisableFavorite GUID'],
    ['the app GUID is UNRESOLVED — need customAppId value'],
    ['UNRESOLVED — need dossierAsHomeAppId value'],
    ['UNRESOLVED — need the custom app id'],
    ['UNRESOLVED — need the config id'],
  ])('%s is met by custom-app.create (no unresolved input)', (marker) => {
    const { kase, packet } = withSetup(marker)
    expect(unresolvedInputs(kase, packet)).toEqual([])
    expect(metBySetup(kase, packet).map((m) => m.field)).toEqual(['step 1'])
  })

  it('a marker about anything else still warns', () => {
    const { kase, packet } = withSetup('UNRESOLVED — need sourceReport GUID')
    expect(unresolvedInputs(kase, packet)).toEqual([{ field: 'step 1', missing: 'need sourceReport GUID' }])
    expect(metBySetup(kase, packet)).toEqual([])
  })

  it('without a custom-app.create setup step the custom app marker still warns', () => {
    const { kase, packet } = qaItem({ p: prose({ steps: STEPS('UNRESOLVED — need customAppId value') }) })
    expect(unresolvedInputs(kase, packet).map((u) => u.field)).toEqual(['step 1'])
    expect(metBySetup(kase, packet)).toEqual([])
  })

  it('says what met each marker: the custom app (with its script name when the step names it)', () => {
    expect(metBySetup(...Object.values(withSetup('UNRESOLVED — need customAppId value')))[0].by).toEqual({ kind: 'custom app', name: null })
  })
})

// Clarified 2026-11-22: a marker naming a variable an object.copy step produces (`need copyB.id`) is met by
// that step; the app marker names the app step's variable.
describe('step markers met by REST copy steps', () => {
  const STEPS = (a, b) => ['Open x as {{login}}', `1. Edit the copy; ${a}`, `2. Edit from the app; ${b}`, '3. Expect total 42']
  const item = (a, b) => copySetupItem({ p: prose({ steps: STEPS(a, b) }) })

  it('copyB.id and reportModeAppId are met: the REST copy copyB and the custom app reportModeAppId', () => {
    const { kase, packet } = item('UNRESOLVED — need copyB.id', 'UNRESOLVED — need reportModeAppId GUID')
    expect(unresolvedInputs(kase, packet)).toEqual([])
    expect(metBySetup(kase, packet).map((m) => [m.field, m.by])).toEqual([
      ['step 1', { kind: 'REST copy', name: 'copyB' }],
      ['step 2', { kind: 'custom app', name: 'reportModeAppId' }],
    ])
  })

  it('a variable no copy step produces (or a name only containing one) still warns', () => {
    const { kase, packet } = item('UNRESOLVED — need copyC.id', 'UNRESOLVED — need mycopyA.id')
    expect(unresolvedInputs(kase, packet).map((u) => u.field)).toEqual(['step 1', 'step 2'])
  })
})
