import { describe, it, expect } from 'vitest'
import { parseOutput, validateOutput } from '../../lib/judgment/validate.mjs'
import { CLUSTER, OBJECT, judgeCase, judgeInput, judgeOutput, judgeResult } from './judgeFixtures.mjs'

const A = judgeCase({ tcId: 'TC1001_01' })
const B = judgeCase({ tcId: 'TC1001_02' })
const INPUT = judgeInput([A, B])
const ok = (over = {}) => judgeOutput([judgeResult(A, over), judgeResult(B)])
const errorsOf = (output, input = INPUT) => validateOutput(output, input).errors
const prose = (over) => ({ ...judgeResult(A).prose, ...over })

describe('validateOutput: a valid output', () => {
  it('passes with per-case results', () => {
    const out = validateOutput(ok(), INPUT)
    expect(out).toEqual({ ok: true, errors: [], cases: { [A.caseId]: { ok: true, errors: [] }, [B.caseId]: { ok: true, errors: [] } } })
  })
})

describe('validateOutput: request-level rules', () => {
  it('rejects a non-object output and a missing results array', () => {
    expect(errorsOf(null)).toEqual(['output: must be a JSON object'])
    expect(errorsOf({ cluster: CLUSTER })).toEqual(['results: must be an array'])
  })

  it('rejects an output for another cluster', () => {
    expect(errorsOf({ ...ok(), cluster: 'Other#1:none:bbbb2222' })).toEqual([`cluster: must be "${CLUSTER}", got "Other#1:none:bbbb2222"`])
  })

  it('every case answered: a missing case fails and is marked on that case', () => {
    const out = validateOutput(judgeOutput([judgeResult(A)]), INPUT)
    expect(out.ok).toBe(false)
    expect(out.errors).toEqual([`results: no result for ${B.caseId} (TC1001_02)`])
    expect(out.cases[B.caseId]).toEqual({ ok: false, errors: [`results: no result for ${B.caseId} (TC1001_02)`] })
    expect(out.cases[A.caseId].ok).toBe(true)
  })

  it('exactly once: a duplicate answer fails', () => {
    expect(errorsOf(judgeOutput([judgeResult(A), judgeResult(A), judgeResult(B)]))).toEqual([`results: ${A.caseId} (TC1001_01) answered 2 times`])
  })

  it('nothing extra: a result for a case not in the request fails', () => {
    const stray = judgeResult(judgeCase({ tcId: 'TC9999' }))
    expect(errorsOf(judgeOutput([judgeResult(A), judgeResult(B), stray]))).toEqual([`results[2].caseId: ${stray.caseId} is not in this request`])
  })
})

describe('validateOutput: per-result fields', () => {
  const one = (over) => errorsOf(ok(over))

  it.each([
    ['class in allowedClasses', { class: 'SCRIPT', scriptReason: 'selector-changed' }, []],
    ['KNOWN passes (guardrail G5 turns it into POSSIBLE PROD)', { class: 'KNOWN' }, []],
    ['KNOWN with an alternative passes', { class: 'KNOWN', alternative: 'SCRIPT', scriptReason: 'flaky-retries', suggestKnown: { ref: 'K-0007', reason: 'same failure' } }, []],
    ['KNOWN is no alternative', { alternative: 'KNOWN' }, ['results[0] (TC1001_01).alternative: must be null or one of POSSIBLE PROD, SCRIPT, IMAGE, ENV, NOT ASSESSED']],
    ['unknown class', { class: 'BUG' }, ['results[0] (TC1001_01).class: must be one of POSSIBLE PROD, SCRIPT, IMAGE, ENV, NOT ASSESSED']],
    ['alternative a class', { alternative: 'SCRIPT' }, []],
    ['alternative bogus', { alternative: 'MAYBE' }, ['results[0] (TC1001_01).alternative: must be null or one of POSSIBLE PROD, SCRIPT, IMAGE, ENV, NOT ASSESSED']],
    ['alternative equal to class', { alternative: 'POSSIBLE PROD' }, ['results[0] (TC1001_01).alternative: must differ from class']],
    ['confidence enum', { confidence: 'sure' }, ['results[0] (TC1001_01).confidence: must be one of high, medium, low']],
    ['rationale empty', { rationale: '' }, ['results[0] (TC1001_01).rationale: must be a non-empty string']],
    ['rationale too long', { rationale: 'x'.repeat(601) }, ['results[0] (TC1001_01).rationale: 601 characters, max 600']],
    ['productCorrect required for IMAGE', { class: 'IMAGE', productCorrect: null, alternative: null }, ['results[0] (TC1001_01).productCorrect: must be true or false for IMAGE']],
    ['productCorrect boolean for IMAGE passes', { class: 'IMAGE', productCorrect: true, visual: { baseline: 'b', test: 't', difference: 'd' } }, []],
    ['productCorrect bogus', { productCorrect: 'yes' }, ['results[0] (TC1001_01).productCorrect: must be true, false or null']],
    ['scriptReason enum', { scriptReason: 'because' }, ['results[0] (TC1001_01).scriptReason: must be null or one of selector-changed, flaky-retries, element-visible, hand-pass']],
    ['suggestKnown valid', { suggestKnown: { ref: 'K-0007', reason: 'same failure as the registry entry' } }, []],
    ['suggestKnown bad ref', { suggestKnown: { ref: 'K-7', reason: 'r' } }, ['results[0] (TC1001_01).suggestKnown.ref: must be a Jira key or K-dddd']],
    ['suggestKnown reason too long', { suggestKnown: { ref: 'BCIN-10526', reason: 'r'.repeat(301) } }, ['results[0] (TC1001_01).suggestKnown.reason: 301 characters, max 300']],
    ['suggestKnown not an object', { suggestKnown: 'K-0007' }, ['results[0] (TC1001_01).suggestKnown: must be { ref, reason } or null']],
    ['couldBeProduct boolean', { couldBeProduct: 'no' }, ['results[0] (TC1001_01).couldBeProduct: must be a boolean']],
    ['visual object', { visual: { baseline: 'b', test: 't', difference: 'd' } }, []],
    ['visual not an object', { visual: 'pictures' }, ['results[0] (TC1001_01).visual: must be { baseline, test, difference } or null']],
    ['visual field too long', { visual: { baseline: 'b'.repeat(301), test: 't', difference: 'd' } }, ['results[0] (TC1001_01).visual.baseline: 301 characters, max 300']],
    ['prose missing', { prose: null }, ['results[0] (TC1001_01).prose: must be an object']],
  ])('%s', (_, over, expected) => {
    expect(one(over)).toEqual(expected)
  })

  it.each([
    ['title', { title: 't'.repeat(201) }, 'results[0] (TC1001_01).prose.title: 201 characters, max 200'],
    ['notes', { notes: 'n'.repeat(1201) }, 'results[0] (TC1001_01).prose.notes: 1201 characters, max 1200'],
    ['expect', { expect: 'e'.repeat(401) }, 'results[0] (TC1001_01).prose.expect: 401 characters, max 400'],
    ['actual', { actual: 'a'.repeat(601) }, 'results[0] (TC1001_01).prose.actual: 601 characters, max 600'],
    ['a step', { steps: [judgeResult(A).prose.steps[0], `1. ${'s'.repeat(400)}`, '2. Expect x'] }, 'results[0] (TC1001_01).prose.steps[1]: 403 characters, max 400'],
    ['step count', { steps: [judgeResult(A).prose.steps[0], ...Array.from({ length: 14 }, (_, i) => `${i + 1}. step`), '15. Expect x'] }, 'results[0] (TC1001_01).prose.steps: 16 steps, max 15'],
    ['notes type', { notes: 3 }, 'results[0] (TC1001_01).prose.notes: must be a string'],
  ])('prose length / type: %s', (_, over, expected) => {
    expect(one({ prose: prose(over) })).toEqual([expected])
  })
})

describe('validateOutput: prose rules', () => {
  const one = (over, input = INPUT) => errorsOf(ok(over), input)

  it('POSSIBLE PROD: steps[0] must open the exact URL', () => {
    expect(one({ prose: prose({ steps: ['Open the report as {{login}}', '2. Expect x'] }) })[0])
      .toBe(`results[0] (TC1001_01).prose.steps[0]: a POSSIBLE PROD STR must start with "Open ${A.openUrl.value}"`)
  })

  it('POSSIBLE PROD with an unresolved open URL: steps[0] opens the UNRESOLVED marker', () => {
    const u = judgeCase({ tcId: 'TC1001_01', openUrl: false })
    const input = judgeInput([u, B])
    const good = judgeOutput([judgeResult(u), judgeResult(B)])
    expect(validateOutput(good, input).ok).toBe(true)
    expect(good.results[0].prose.steps[0]).toBe('Open UNRESOLVED — need project.guid, object.guid as {{login}}')
    const bad = judgeOutput([judgeResult(u, { prose: { ...judgeResult(u).prose, steps: ['Open https://x.test/ as {{login}}', 'Expect y'] } }), judgeResult(B)])
    expect(validateOutput(bad, input).errors[0]).toMatch(/must start with "Open UNRESOLVED — need project\.guid, object\.guid"/)
  })

  it('POSSIBLE PROD: steps[0] writes the login as the {{login}} token', () => {
    expect(one({ prose: prose({ steps: [`Open ${A.openUrl.value}`, '1. Expect x'] }) }))
      .toEqual(['results[0] (TC1001_01).prose.steps[0]: must write the login as the double-brace login token'])
  })

  it('POSSIBLE PROD: needs an Expect step (numbered or not)', () => {
    expect(one({ prose: prose({ steps: [judgeResult(A).prose.steps[0], '1. Open the grid'] }) }))
      .toEqual(['results[0] (TC1001_01).prose.steps: a POSSIBLE PROD STR needs an "Expect " step'])
    expect(one({ prose: prose({ steps: [judgeResult(A).prose.steps[0], 'Expect colours'] }) })).toEqual([])
  })

  it('the STR shape applies to the class after the guardrails: a low-confidence SCRIPT becomes POSSIBLE PROD', () => {
    const steps = ['1. Click Format', '2. Check the menu']
    expect(one({ class: 'SCRIPT', scriptReason: 'selector-changed', prose: prose({ steps }) })).toEqual([])
    expect(one({ class: 'SCRIPT', scriptReason: 'selector-changed', confidence: 'low', prose: prose({ steps }) })).toEqual([
      `results[0] (TC1001_01).prose.steps[0]: a POSSIBLE PROD STR must start with "Open ${A.openUrl.value}" (the call ends as POSSIBLE PROD after G2)`,
      'results[0] (TC1001_01).prose.steps: a POSSIBLE PROD STR needs an "Expect " step (the call ends as POSSIBLE PROD after G2)',
    ])
  })

  it('a credential: the account user written with a password instead of the token', () => {
    expect(one({ prose: prose({ notes: 'Log in as tqmsuser / hunter2 first.' }) }))
      .toEqual(['results[0] (TC1001_01).prose.notes: writes a credential (tqmsuser / …); use the login token'])
  })

  // T13 live: the afternoon account is `app`, and every Library URL contains `/app/<projectGuid>/`.
  it('a username that is also a URL path segment is not a credential (account "app")', () => {
    const appCase = { ...A, account: { ...A.account, user: { value: 'app', source: 'console:L5' } } }
    const input = judgeInput([appCase])
    const run = (over) => errorsOf(judgeOutput([judgeResult(appCase, over)]), input)
    // The fixture open URL is …/app/<projectGuid>/<objectGuid>: the step opens it as {{login}}.
    expect(appCase.openUrl.value).toContain('/app/')
    expect(run({})).toEqual([])
    expect(run({ prose: { ...judgeResult(appCase).prose, notes: 'Log in as app / s3cr3t first.' } }))
      .toEqual(['results[0] (TC1001_01).prose.notes: writes a credential (app / …); use the login token'])
    expect(run({ prose: { ...judgeResult(appCase).prose, notes: 'Log in as app/s3cr3t first.' } }))
      .toEqual(['results[0] (TC1001_01).prose.notes: writes a credential (app / …); use the login token'])
  })

  // First live judged run: the resolver's own UNRESOLVED reason says "no app/ URL template found", and the
  // contract makes steps[0] repeat it. Only credential phrasing ("as app / …", "login app / …") counts.
  it('the word "app/" in prose (an UNRESOLVED reason) is not a credential', () => {
    const reason = 'need the URL shape of openCustomAppById (no app/ URL template found in the page objects read)'
    const appCase = { ...A, account: { ...A.account, user: { value: 'app', source: 'console:L5' } }, openUrl: { unresolved: reason } }
    const input = judgeInput([appCase])
    const steps = [`Open UNRESOLVED — ${reason} as {{login}}`, '1. Open the grid', '2. Expect threshold colours']
    expect(errorsOf(judgeOutput([judgeResult(appCase, { prose: { ...judgeResult(appCase).prose, steps } })]), input)).toEqual([])
    expect(errorsOf(judgeOutput([judgeResult(appCase, { prose: { ...judgeResult(appCase).prose, notes: 'Login: app / s3cr3t' } })]), input))
      .toEqual(['results[0] (TC1001_01).prose.notes: writes a credential (app / …); use the login token'])
  })

  // Live ReportEditor run: judges quoted attribute GUIDs from DiagTrace lines in the input's evidence
  // context (api/attributes/<guid>/elements returned 500). Quoting evidence is not inventing a GUID.
  it('accepts a GUID that appears only in the input evidence context', () => {
    const attr = '6F755182D94C825C72FA5E8D9893E8CA'
    const input = { ...INPUT, context: [...(INPUT.context ?? []), { title: 'DiagTrace', body: `GET api/attributes/${attr}/elements → 500` }] }
    const steps = [judgeResult(A).prose.steps[0], `1. Browse attribute ${attr} elements`, '2. Expect the element list']
    expect(errorsOf(judgeOutput([judgeResult(A, { prose: prose({ steps }) }), judgeResult(B)]), input)).toEqual([])
  })

  // Live ReportEditor run (2nd look): the GUID was in the saved console the input references, not in the
  // input JSON. Resume passes GUIDs from those evidence files; the validator stays pure.
  it('accepts a GUID passed as known evidence (from the referenced console files)', () => {
    const attr = '947276CE4E72B24AEEA99EBA9A95C450'
    const steps = [judgeResult(A).prose.steps[0], `1. Browse attribute ${attr} elements`, '2. Expect the element list']
    const output = judgeOutput([judgeResult(A, { prose: prose({ steps }) }), judgeResult(B)])
    expect(validateOutput(output, INPUT).errors).toEqual([`results[0] (TC1001_01).prose.steps[1]: GUID ${attr} is not in the judge input`])
    expect(validateOutput(output, INPUT, { evidenceGuids: new Set([attr]) }).errors).toEqual([])
  })

  it('only the login token may use double braces', () => {
    expect(one({ prose: prose({ actual: 'Shows {{value}}' }) }))
      .toEqual(['results[0] (TC1001_01).prose.actual: unknown token "{ {value} }"; only the login token is allowed'])
  })

  it('no angle-bracket placeholder anywhere in the result (prose, rationale)', () => {
    expect(one({ prose: prose({ steps: [judgeResult(A).prose.steps[0], '1. Open <objectId>', '2. Expect x'] }) }))
      .toEqual(['results[0] (TC1001_01).prose.steps[1]: contains an angle-bracket placeholder "‹objectId›"'])
    expect(one({ rationale: 'at UserContext.<anonymous> (console:L3)' }))
      .toEqual(['results[0] (TC1001_01).rationale: contains an angle-bracket placeholder "‹anonymous›"'])
  })

  it('a GUID in a step must be one present in the frozen input (never invented)', () => {
    const other = 'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF'
    expect(one({ prose: prose({ steps: [judgeResult(A).prose.steps[0], `1. Open object ${other}`, '2. Expect x'] }) }))
      .toEqual([`results[0] (TC1001_01).prose.steps[1]: GUID ${other} is not in the judge input`])
    expect(one({ prose: prose({ steps: [judgeResult(A).prose.steps[0], `1. Open object ${OBJECT.toLowerCase()}`, '2. Expect x'] }) })).toEqual([])
  })

  it('SCRIPT prose needs no STR shape', () => {
    expect(one({ class: 'SCRIPT', scriptReason: 'flaky-retries', prose: prose({ steps: ['1. Click'] }) })).toEqual([])
  })
})

describe('validateOutput: visual for cases with images', () => {
  const shot = judgeCase({ tcId: 'TC3003', images: true })
  const input = judgeInput([shot])
  const VISUAL = { baseline: 'grid with green threshold cells', test: 'grid without colours', difference: 'threshold colours missing' }
  const errs = (over) => validateOutput(judgeOutput([judgeResult(shot, over)]), input).errors

  it('a case with images needs a non-null visual', () => {
    expect(errs({ visual: null })).toEqual(['results[0] (TC3003).visual: required for a case with images: { baseline, test, difference }'])
    expect(validateOutput(judgeOutput([judgeResult(shot, { visual: null })]), input).cases[shot.caseId].ok).toBe(false)
  })

  it('each visual field must be a non-empty string', () => {
    expect(errs({ visual: { ...VISUAL, test: '' } })).toEqual(['results[0] (TC3003).visual.test: must be a non-empty string for a case with images'])
    expect(errs({ visual: { baseline: 'b', difference: 'd' } })).toEqual(['results[0] (TC3003).visual.test: must be a string'])
  })

  it('passes with all three described; a case without images may keep visual null', () => {
    expect(errs({ visual: VISUAL })).toEqual([])
    expect(validateOutput(ok({ visual: null }), INPUT).ok).toBe(true)
  })
})

describe('parseOutput', () => {
  it('parses JSON and reports invalid JSON as an error', () => {
    expect(parseOutput('{"cluster":"x","results":[]}')).toEqual({ ok: true, value: { cluster: 'x', results: [] } })
    const bad = parseOutput('```json\n{}\n```')
    expect(bad.ok).toBe(false)
    expect(bad.errors[0]).toMatch(/^output: not valid JSON/)
  })
})
