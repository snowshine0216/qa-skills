// Coordinator decision 2 (2026-11-21): hand-setup applies the body's recorded literal assignments
// (the script's own `body.a.b = <literal>` lines before its create call) to a deep copy of the body
// web-dossier's getCustomAppBody gave, in source order. Pure.
import { describe, expect, it } from 'vitest'
import { applyAssignments } from '../../../lib/hand/setup/assign.mjs'

const BODY = Object.freeze({ name: 'n', homeScreen: { homeLibrary: { icons: ['a'] } } })
const SRC = 'spec:tests/wdio/specs/x.spec.js@bfcf6335:L21'

describe('applyAssignments', () => {
  it('sets each path in order on a copy; the input is not changed', () => {
    const before = JSON.stringify(BODY)
    const out = applyAssignments(BODY, [
      { path: ['homeScreen', 'homeLibrary', 'contentBundleIds'], value: ['2A02'], source: SRC },
      { path: ['homeScreen', 'homeLibrary', 'showAllContents'], value: true, source: SRC },
      { path: ['homeScreen', 'homeLibrary', 'showAllContents'], value: false, source: SRC },
    ])
    expect(out).toEqual({ ok: true, value: { name: 'n', homeScreen: { homeLibrary: { icons: ['a'], contentBundleIds: ['2A02'], showAllContents: false } } } })
    expect(JSON.stringify(BODY)).toBe(before)
  })

  it('no assignments: the body as it is', () => {
    expect(applyAssignments(BODY, undefined)).toEqual({ ok: true, value: BODY })
    expect(applyAssignments(BODY, [])).toEqual({ ok: true, value: BODY })
  })

  it.each([
    ['a prototype key', [{ path: ['__proto__', 'x'], value: 1 }]],
    ['a constructor key', [{ path: ['constructor', 'prototype'], value: 1 }]],
    ['a key that is not an identifier', [{ path: ['a-b'], value: 1 }]],
    ['an empty path', [{ path: [], value: 1 }]],
    ['a value that is not JSON', [{ path: ['a'], value: undefined }]],
    ['not a list', { path: ['a'], value: 1 }],
  ])('refuses %s', (_, assignments) => {
    expect(applyAssignments(BODY, assignments)).toEqual({ ok: false, status: 'body assignments invalid' })
  })

  it('a path through a missing object fails like the script would (no object created)', () => {
    expect(applyAssignments(BODY, [{ path: ['homeScreen', 'missing', 'x'], value: 1 }])).toEqual({ ok: false, status: 'body assignment path missing: homeScreen.missing' })
  })
})
