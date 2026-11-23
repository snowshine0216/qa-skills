import { describe, it, expect } from 'vitest'
import { PREDICATE_KEYS, REGEX_MAX, loadPack, validatePack } from '../../lib/rules/pack.mjs'
import { sha8 } from '../../../../../lib/qa-review/index.mjs'
import { SIGNALS, envRule, naRule, pack, priorRule, rule } from './fixtures.mjs'

const OPTS = { signalIds: SIGNALS }
const errorsOf = (p) => validatePack(p, OPTS).errors

describe('validatePack: a valid pack', () => {
  it('accepts every family and predicate', () => {
    const p = pack([
      naRule('R-NA-JOB', { jobState: ['not-built', 'disabled'] }, 'Job {jobState}.'),
      naRule('R-NA-CONSOLE', { unresolvedAny: ['console'] }, 'Console unreadable: {unresolved.console}.'),
      envRule('R-ENV', { signalsAny: ['network'], signalsNone: ['assertion-data'], retry: ['consistent'] }),
      priorRule('R-P1', { signalsAll: ['error-dialog', 'api-5xx'], messageMatches: 'session (has )?timed out', specMatches: '^tests/wdio/', tcIn: ['BCIN-1_01'] }, 'POSSIBLE PROD'),
    ])
    expect(validatePack(p, OPTS)).toEqual({ ok: true, errors: [] })
  })

  it('has the closed predicate vocabulary of the spec', () => {
    expect(PREDICATE_KEYS).toEqual(['jobState', 'signalsAny', 'signalsAll', 'signalsNone', 'retry', 'unresolvedAny', 'messageMatches', 'specMatches', 'tcIn'])
    expect(REGEX_MAX).toBe(200)
  })
})

describe('validatePack: invalid packs name the rule', () => {
  it.each([
    ['unknown predicate', pack([envRule('R-X', { signalsSome: ['network'] })]), /rules\[0\] \(R-X\)\.when\.signalsSome: unknown predicate/],
    ['regex over 200 characters', pack([priorRule('R-RE', { messageMatches: 'a'.repeat(201) }, 'SCRIPT')]), /\(R-RE\)\.when\.messageMatches: .*200/],
    ['regex that does not compile', pack([priorRule('R-RE', { specMatches: '(' }, 'SCRIPT')]), /\(R-RE\)\.when\.specMatches: invalid regex/],
    ['duplicate id', pack([envRule('R-D', { signalsAny: ['network'] }), envRule('R-D', { signalsAny: ['trigger-failed'] })]), /rules\[1\] \(R-D\)\.id: duplicate rule id/],
    ['KNOWN in a pack', pack([rule('R-K', 'env', { signalsAny: ['network'] }, { class: 'KNOWN', terminal: true, note: 'x' })]), /\(R-K\)\.then\.class: KNOWN .*registry/],
    ['class not a contract token', pack([rule('R-C', 'env', { signalsAny: ['network'] }, { class: 'INFRA', terminal: true, note: 'x' })]), /\(R-C\)\.then\.class: must be one of/],
    ['unknown family', pack([rule('R-F', 'known', { signalsAny: ['network'] }, { class: 'ENV', terminal: true, note: 'x' })]), /\(R-F\)\.family: must be one of not-assessed, env, prior/],
    ['terminal family not terminal', pack([rule('R-T', 'env', { signalsAny: ['network'] }, { class: 'ENV', terminal: false, note: 'x' })]), /\(R-T\)\.then\.terminal: must be true/],
    ['prior that is terminal', pack([rule('R-P', 'prior', { retry: ['flaky'] }, { prior: 'SCRIPT', terminal: true })]), /\(R-P\)\.then\.terminal: must be false/],
    ['prior not SCRIPT/POSSIBLE PROD', pack([priorRule('R-P', { retry: ['flaky'] }, 'IMAGE')]), /\(R-P\)\.then\.prior: must be SCRIPT or POSSIBLE PROD/],
    ['unknown note variable', pack([envRule('R-N', { signalsAny: ['network'] }, 'host {baseUrl}')]), /\(R-N\)\.then\.note: unknown variable \{baseUrl\}/],
    ['unknown signal id', pack([envRule('R-S', { signalsAny: ['netwrk'] })]), /\(R-S\)\.when\.signalsAny: unknown signal netwrk/],
    ['bad retry value', pack([priorRule('R-R', { retry: ['sometimes'] }, 'SCRIPT')]), /\(R-R\)\.when\.retry: /],
    ['bad job state', pack([naRule('R-J', { jobState: ['red'] })]), /\(R-J\)\.when\.jobState: /],
    ['empty when', pack([envRule('R-E', {})]), /\(R-E\)\.when: needs at least one predicate/],
    ['bad id', pack([envRule('bad id', { signalsAny: ['network'] })]), /rules\[0\] \(bad id\)\.id: must match/],
  ])('%s', (_, p, message) => {
    const errors = errorsOf(p)
    expect(errors.some((e) => message.test(e)), errors.join('\n')).toBe(true)
  })

  it.each([[-1], [1.5], ['7'], [null]])('rejects params.duplicateWindowDays %j (a whole number of days, 0 or more)', (value) => {
    const p = { ...pack([]), params: { ...pack([]).params, duplicateWindowDays: value } }
    expect(errorsOf(p)).toContain('params.duplicateWindowDays: must be a whole number of days (0 or more)')
  })

  it('accepts params.duplicateWindowDays 7 and its absence', () => {
    expect(errorsOf({ ...pack([]), params: { ...pack([]).params, duplicateWindowDays: 7 } })).toEqual([])
    expect(errorsOf(pack([]))).toEqual([])
  })

  it('rejects a wrong apiVersion and a missing rules array', () => {
    expect(errorsOf({ apiVersion: 'v0', adapter: 'wdio-jenkins', params: {} })).toEqual(expect.arrayContaining([
      expect.stringMatching(/^apiVersion: must be qa-review-rules\/v1/), expect.stringMatching(/^rules: must be an array/),
    ]))
  })
})

describe('loadPack', () => {
  const text = JSON.stringify(pack([priorRule('R-RE', { messageMatches: 'wasn.t found' }, 'SCRIPT')]))

  it('parses, validates, compiles regexes once and records the sha8 of the file text', () => {
    const loaded = loadPack(text, OPTS)
    expect(loaded.ok).toBe(true)
    expect(loaded.sha).toBe(sha8(text))
    expect(loaded.compiled['R-RE'].messageMatches).toBeInstanceOf(RegExp)
    expect(loaded.compiled['R-RE'].messageMatches.test("element wasn't found")).toBe(true)
    expect(Object.isFrozen(loaded.pack)).toBe(true)
  })

  it('reports unparseable JSON', () => {
    expect(loadPack('{', OPTS)).toMatchObject({ ok: false, errors: [expect.stringMatching(/^pack: not valid JSON/)] })
  })

  it('reports validation errors without a compiled pack', () => {
    const bad = loadPack(JSON.stringify(pack([envRule('R-X', { nope: true })])), OPTS)
    expect(bad.ok).toBe(false)
    expect(bad.pack).toBeNull()
  })
})

describe('validatePack: optional handoff.permissionPatterns (T15)', () => {
  const base = [envRule('R-ENV', { signalsAny: ['network'] })]

  it('accepts a pack with or without handoff patterns', () => {
    expect(errorsOf(pack(base))).toEqual([])
    expect(errorsOf(pack(base, { handoff: { permissionPatterns: ['save', 'subscri'] } }))).toEqual([])
  })

  it.each([
    ['not an object', { handoff: [] }, /^handoff: must be an object/],
    ['unknown key', { handoff: { permissionPatterns: ['save'], extra: 1 } }, /^handoff\.extra: unknown key/],
    ['missing list', { handoff: {} }, /^handoff\.permissionPatterns: must be a non-empty array of regex strings/],
    ['empty list', { handoff: { permissionPatterns: [] } }, /^handoff\.permissionPatterns: must be a non-empty array/],
    ['empty pattern', { handoff: { permissionPatterns: [''] } }, /^handoff\.permissionPatterns\[0\]: must be a non-empty regex string/],
    ['too long', { handoff: { permissionPatterns: ['a'.repeat(201)] } }, /^handoff\.permissionPatterns\[0\]: regex is 201 characters; at most 200/],
    ['does not compile', { handoff: { permissionPatterns: ['save', '('] } }, /^handoff\.permissionPatterns\[1\]: invalid regex/],
  ])('rejects %s', (_, extra, message) => {
    const errors = errorsOf(pack(base, extra))
    expect(errors.some((e) => message.test(e)), errors.join('\n')).toBe(true)
  })
})
