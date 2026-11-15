import { expect, test } from 'vitest'
import { assertionChangeErrors } from '../../lib/validation/assertionChanges.mjs'

// fix_plan.json authorization.assertion_changes: the machine form of the approved assertion table.
// Optional; when present each entry is bound by the authorization digest like every other field.
const SPEC = 'tests/wdio/specs/feature/example.spec.js'
const change = (overrides = {}) => ({ tc: 'TC_FIX_01', path: SPEC, flags: ['assertion_loosened'],
  before: 'expect(count).toBe(12)', after: 'expect(count).toBeGreaterThan(0)', reason: 'inventory is not frozen', ...overrides })
const authorization = changes => ({ declared_changes: [{ path: SPEC, action: 'modify' }],
  selected_cases: [{ id: 'TC_FIX_01' }], ...(changes === undefined ? {} : { assertion_changes: changes }) })

test('a plan without assertion_changes, or with an empty list, has no errors', () => {
  expect(assertionChangeErrors(authorization(undefined))).toEqual([])
  expect(assertionChangeErrors(authorization([]))).toEqual([])
})

test('a complete entry for a declared path and a selected case is accepted', () => {
  expect(assertionChangeErrors(authorization([change(), change({ flags: [] })]))).toEqual([])
})

test.each([
  ['a non-array list', 'none', /assertion_changes must be an array/],
  ['an entry with a missing key', [{ tc: 'TC_FIX_01', path: SPEC, flags: [] }], /assertion_changes\[0\] has invalid fields/],
  ['an undeclared path', [change({ path: 'tests/wdio/specs/other.spec.js' })], /assertion_changes\[0\]\.path .*declared_changes/],
  ['an unselected TC', [change({ tc: 'TC_OTHER_02' })], /assertion_changes\[0\]\.tc .*selected_cases/],
  ['an unknown flag', [change({ flags: ['bogus'] })], /assertion_changes\[0\]\.flags/],
  ['an empty before', [change({ before: ' ' })], /assertion_changes\[0\] needs before, after and reason/],
])('%s is rejected', (_name, changes, message) => {
  expect(assertionChangeErrors(authorization(changes)).join('\n')).toMatch(message)
})
