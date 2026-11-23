// ruleProse: a rule POSSIBLE PROD decision carries the STR the contract asks for. Pure.
import { describe, it, expect } from 'vitest'
import { resolved, unresolved } from '../../../../../lib/qa-review/index.mjs'
import { ruleProse, strSteps } from '../../lib/rules/ruleProse.mjs'

const base = { openUrl: resolved('https://h.test/app/x', 'spec:a'), actions: resolved(['Click File', 'Pick Close'], 'spec:a'), expected: resolved('Close is listed', 'spec:a') }

describe('strSteps', () => {
  it('opens the URL as the login token, numbers the actions, ends with Expect', () => {
    expect(strSteps(base)).toEqual(['Open https://h.test/app/x as {{login}}', '1. Click File', '2. Pick Close', '3. Expect Close is listed'])
  })

  it('unresolved fields keep their UNRESOLVED markers; no open URL field → no steps', () => {
    const open = { openUrl: unresolved('need project.guid'), actions: unresolved('no spec'), expected: unresolved('no spec') }
    expect(strSteps(open)).toEqual(['Open UNRESOLVED — need project.guid as {{login}}', '1. Expect UNRESOLVED — need the expected result'])
    expect(strSteps({})).toEqual([])
  })
})

describe('ruleProse', () => {
  it('POSSIBLE PROD gets the STR; any other class only the note', () => {
    expect(ruleProse(base, 'POSSIBLE PROD', 'n', 'R-DUP')).toEqual({ notes: 'n', steps: strSteps(base), expect: '', actual: '', authoredBy: 'rule:R-DUP' })
    expect(ruleProse(base, 'SCRIPT', 'n', 'R-DUP').steps).toEqual([])
  })
})
