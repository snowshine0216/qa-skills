import { describe, expect, it } from 'vitest'
import { COLUMNS, classifyFix } from '../lib/model.mjs'

it('classifies Built from every required generic terminal target', () => {
  const fix = { hops: [{ merged: true }], terminal: { targets: [
    { id: 'server', required: true, matches: [{ result: 'SUCCESS' }] },
    { id: 'image', required: true, matches: [{ result: 'SUCCESS' }] },
    { id: 'optional', required: false, matches: [] },
  ], seen: true, since: null } }
  expect(classifyFix(fix, '2026-01-01T00:00:00Z', { stallHours: 1, autoStallHours: 1 }).column).toBe(COLUMNS.BUILT)
})

it('keeps an unsupported route distinct from a broken CI result', () => {
  const result = classifyFix({ unsupported_route: { repository: 'mstr/example' }, hops: [], terminal: { targets: [] } }, '2026-01-01T00:00:00Z', { stallHours: 1, autoStallHours: 1 })
  expect(result.column).toBe(COLUMNS.UNSUPPORTED_ROUTE)
})
