import { describe, expect, it } from 'vitest'
import { validatePacket } from '../../../../../lib/qa-review/index.mjs'
import { gateFor } from '../../lib/handoff/gate.mjs'
import { buildPacket, buildPackets, openLine, packetBody } from '../../lib/handoff/packets.mjs'
import { AT, PARAMS, PASSWORD, PROFILE, WEB_PASSWORD, approval, decidedCase, handResult, prose } from './fixtures.mjs'

const PATTERNS = ['save', 'share']
const RUN_ID = 'synth:2026-11-18'
const ctx = (over = {}) => ({ runId: RUN_ID, profile: PROFILE, patterns: PATTERNS, params: PARAMS, approvals: [], createdAt: AT, ...over })
const gateOf = (kase, target, approvals = []) => gateFor(kase, kase.hand, approvals, PROFILE, PARAMS).find((g) => g.target === target)

describe('openLine / packetBody', () => {
  it('opens the exact URL with the login token', () => {
    expect(openLine(decidedCase())).toMatch(/^Open https:\/\/lib\.test\/MicroStrategyLibrary\/app\/0123456789ABCDEF0123456789ABCDEF\/FEDCBA9876543210FEDCBA9876543210 as \{\{login\}\}$/)
  })

  it('makes the UNRESOLVED marker the first step when the open URL is unresolved', () => {
    const body = packetBody(decidedCase({ openUrl: false }))
    expect(body.steps[0]).toBe('UNRESOLVED — need reportConstants.thresholdReport GUID')
    expect(body.steps.slice(1)).toEqual(['1. Expect total 42'])
  })

  it('keeps the judge steps after the open line', () => {
    expect(packetBody(decidedCase()).steps.slice(1)).toEqual(['1. Open the grid', '2. Expect total 42'])
  })

  it('builds the steps from the spec actions when the case has no prose', () => {
    const body = packetBody(decidedCase({ cls: 'SCRIPT', p: null }))
    expect(body.steps).toEqual([
      expect.stringMatching(/^Open https:/), '1. loginPage.login(***)', "2. libraryPage.openDossier('Sales')", "3. toolbar.clickButton('Save')", '4. Expect total 42',
    ])
    expect(body.authoredBy).toBe('rule:handoff')
  })

  it('removes a password value copied into prose', () => {
    const body = packetBody(decidedCase({ p: prose({ notes: `logged in with ${PASSWORD}` }) }))
    expect(JSON.stringify(body)).not.toContain(PASSWORD)
  })
})

describe('buildPacket', () => {
  it('builds a valid public qa-test packet with the classified actions', () => {
    const kase = decidedCase()
    const out = buildPacket(kase, gateOf(kase, 'qa-test'), ctx())
    expect(out.errors).toEqual([])
    expect(validatePacket(out.packet)).toEqual({ ok: true, errors: [] })
    expect(out.packet).toMatchObject({
      runId: RUN_ID, target: 'qa-test', caseIds: [kase.caseId], representative: kase.caseId, gate: { required: [], satisfied: [] },
      allowedActions: ['loginPage.login(***)', "libraryPage.openDossier('Sales')"], needsPermission: [{ step: 3, action: "toolbar.clickButton('Save')" }],
      mode: null, createdAt: AT,
    })
  })

  it('carries the fix mode from the profile', () => {
    const kase = decidedCase({ cls: 'SCRIPT' })
    expect(buildPacket(kase, gateOf(kase, 'fix'), ctx()).packet.mode).toBe('plan-only')
    const draft = { handoff: { fix: { mode: 'approved-draft', maxPerRun: 3 } } }
    expect(buildPacket(kase, gateOf(kase, 'fix'), ctx({ profile: draft })).packet.mode).toBe('approved-draft')
  })

  it('records the satisfied gates of an approved diagnose packet', () => {
    const kase = decidedCase({ hand: handResult('FAIL PRODUCT') })
    const gate = gateOf(kase, 'diagnose', [approval(kase.caseId, 'diagnose')])
    expect(buildPacket(kase, gate, ctx()).packet.gate).toEqual({ required: ['hand-product', 'owner-approval'], satisfied: ['hand-product', 'owner-approval'] })
  })
})

describe('buildPackets', () => {
  const cases = () => [
    decidedCase(),
    decidedCase({ tcId: 'TC1001_02', openUrl: false }),
    decidedCase({ tcId: 'TC1001_03', cls: 'SCRIPT', d: { couldBeProduct: true, doubt: 'grid may be broken' } }),
    decidedCase({ tcId: 'TC1002', hand: handResult('FAIL PRODUCT') }),
    decidedCase({ tcId: 'BCIN-5_01', cls: 'ENV' }),
  ]

  it('writes one packet per eligible case and target, nothing for ineligible ones', () => {
    const out = buildPackets(cases(), ctx())
    expect(out.errors).toEqual([])
    expect(out.packets.map((p) => [p.target, p.caseIds[0].split(':').at(-1), p.ready])).toEqual([
      ['qa-test', 'TC1001_01', true],
      ['qa-test', 'TC1001_02', true],
      ['fix', 'TC1001_03', true],
      ['diagnose', 'TC1002', false],
      ['jira', 'TC1002', false],
    ])
    expect(out.packets.every((p) => p.slug && p.markdown && validatePacket(p.packet).ok)).toBe(true)
    expect(out.packets[0].waitingFor).toEqual([])
    expect(out.packets[3].waitingFor).toEqual(['owner-approval'])
  })

  it('lists the eligible caseIds per target (the summary handoff)', () => {
    const list = cases()
    expect(buildPackets(list, ctx()).lists).toEqual({
      qaTest: [list[0].caseId, list[1].caseId], fix: [list[2].caseId], diagnose: [list[3].caseId], jira: [list[3].caseId],
    })
  })

  it('makes a packet ready once its approval exists', () => {
    const list = cases()
    const out = buildPackets(list, ctx({ approvals: [approval(list[3].caseId, 'jira')] }))
    expect(out.packets.filter((p) => p.caseIds[0] === list[3].caseId).map((p) => [p.target, p.ready])).toEqual([['diagnose', false], ['jira', true]])
  })

  it('never puts a password in a packet JSON or a non-qa-test markdown; only qa-test markdown fills it', () => {
    const out = buildPackets(cases(), ctx())
    const secrets = [PASSWORD, WEB_PASSWORD]
    out.packets.forEach((p) => secrets.forEach((s) => expect(JSON.stringify(p.packet)).not.toContain(s)))
    out.packets.filter((p) => p.target !== 'qa-test').forEach((p) => secrets.forEach((s) => expect(p.markdown).not.toContain(s)))
    expect(out.packets.filter((p) => p.target === 'qa-test').every((p) => p.markdown.includes(`qa_user / ${PASSWORD}`) && p.secret)).toBe(true)
    expect(out.packets.filter((p) => p.target !== 'qa-test').every((p) => p.secret === false)).toBe(true)
  })

  it('scrubs a password copied into hand notes out of a non-qa-test markdown', () => {
    const kase = decidedCase({ hand: handResult('FAIL PRODUCT', { notes: `typed ${PASSWORD} and it failed` }) })
    const out = buildPackets([kase], ctx())
    expect(out.packets.map((p) => p.target)).toEqual(['diagnose', 'jira'])
    out.packets.forEach((p) => expect(p.markdown).not.toContain(PASSWORD))
  })
})

// F1h decision 3: the open-by-name step shows the resolved name (the case's step values, F1f).
describe('buildPacket: step values in the steps', () => {
  it('writes each resolved value after its expression in the packet steps', () => {
    const stepValues = [{ expr: 'dossier3.name', value: { value: 'Dossier sanity_General', source: 'spec:tests/wdio/specs/r.spec.js@7a3df0ed:L30' } }]
    const kase = decidedCase({ p: null, over: { actions: { value: ['libraryPage.openDossier(dossier3.name)'], source: 'spec:tests/wdio/specs/r.spec.js@7a3df0ed:L431' }, stepValues } })
    const { packet, errors } = buildPacket(kase, gateOf(kase, 'qa-test'), ctx())
    expect(errors).toEqual([])
    expect(packet.body.steps[1]).toBe('1. libraryPage.openDossier(dossier3.name = "Dossier sanity_General")')
  })
})

describe('buildPacket: setup / cleanup steps (SPEC-hand-check F1 shape (b))', () => {
  const SETUP = [{ recipe: 'custom-app.create', args: { body: { export: 'disableNewDossier', module: 'tests/wdio/constants/customApp/info.js' } }, source: 'spec:tests/wdio/specs/a.spec.js@7c8d9e0f:L26' }]
  const CLEANUP = [{ recipe: 'custom-app.delete', args: {}, source: 'spec:tests/wdio/specs/a.spec.js@7c8d9e0f:L17' }]

  it("copies the case's setup and cleanup steps into a valid qa-test packet", () => {
    const kase = decidedCase({ openUrl: false, over: { setup: SETUP, cleanup: CLEANUP } })
    const { packet, errors } = buildPacket(kase, gateOf(kase, 'qa-test'), ctx())
    expect(errors).toEqual([])
    expect(packet.setup).toEqual(SETUP)
    expect(packet.cleanup).toEqual(CLEANUP)
  })

  // Guard (decision 2): the body's recorded assignments travel with the step into a valid packet.
  it('keeps the body assignments of a setup step (the packet shows what hand-setup applies)', () => {
    const assignments = [{ path: ['homeScreen', 'homeLibrary', 'showAllContents'], value: true, source: 'spec:tests/wdio/specs/a.spec.js@7c8d9e0f:L22' }]
    const setup = [{ ...SETUP[0], args: { body: { ...SETUP[0].args.body, assignments } } }]
    const kase = decidedCase({ openUrl: false, over: { setup, cleanup: CLEANUP } })
    const { packet, errors } = buildPacket(kase, gateOf(kase, 'qa-test'), ctx())
    expect(errors).toEqual([])
    expect(packet.setup[0].args.body.assignments).toEqual(assignments)
  })

  it('a case without setup gives a packet without the fields', () => {
    const kase = decidedCase()
    const { packet } = buildPacket(kase, gateOf(kase, 'qa-test'), ctx())
    expect('setup' in packet || 'cleanup' in packet).toBe(false)
  })

  it('never copies the setup account (F1d): no user, no password in any packet or packet markdown', () => {
    const SETUP_PW = 'Setup-Pw-6612'
    const setupAccount = { user: { value: 'setup_user_91', source: 'constant:info.mstrUser.credentials.username' }, password: { value: SETUP_PW, source: 'constant:info.mstrUser.credentials.password', secret: true } }
    const kase = decidedCase({ openUrl: false, over: { setup: SETUP, cleanup: CLEANUP, setupAccount } })
    const out = buildPackets([kase], ctx())
    expect(out.packets.length).toBeGreaterThan(0)
    for (const p of out.packets) {
      expect(JSON.stringify(p.packet)).not.toMatch(/setupAccount|setup_user_91|Setup-Pw-6612/)
      expect(p.markdown).not.toMatch(/setup_user_91|Setup-Pw-6612/)
    }
  })
})
