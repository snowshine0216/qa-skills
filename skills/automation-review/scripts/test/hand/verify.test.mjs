import { describe, expect, it } from 'vitest'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { manifestSha, verifyHandManifest } from '../../lib/hand/verify.mjs'

const ID = 'synth:2026-11-18:wdio-jenkins:Job:TC1'
const audit = { allowedActions: ['a()'], needsPermission: [{ step: 2, action: 'save()' }], approvedSteps: [] }
const request = (over = {}) => ({ caseId: ID, slug: 'x', output: '/etc/passwd', audit, ...over })
const manifest = (requests = [request()]) => ({ kind: 'HandManifest', requests })
const hand = (text, over = {}) => ({ manifestSha256: manifestSha(text), selection: { selected: [{ caseId: ID, tcId: 'TC1', slug: 'y', origin: 'run', siblings: [] }] }, ...over })
const verify = (m, h) => {
  const text = JSON.stringify(m)
  return verifyHandManifest({ text, manifest: m, hand: h ?? hand(text) })
}

describe('verifyHandManifest', () => {
  it('rebuilds slug and output from the caseId and keeps the audit', () => {
    const out = verify(manifest())
    expect(out).toMatchObject({ ok: true, warnings: [] })
    expect(out.requests).toEqual([{ caseId: ID, tcId: 'TC1', slug: slug(ID), origin: 'run', siblings: [], output: `hand/${slug(ID)}.json`, audit }])
  })

  it('carries the selected check\'s unresolved fields (owner decision B) from run.json, never from the manifest', () => {
    const m = manifest([request({ unresolved: ['account'] })])
    const text = JSON.stringify(m)
    const h = hand(text, { selection: { selected: [{ caseId: ID, tcId: 'TC1', slug: 'y', origin: 'run', siblings: [], unresolved: ['openUrl', 7] }] } })
    expect(verifyHandManifest({ text, manifest: m, hand: h }).requests[0].unresolved).toEqual(['openUrl'])
  })

  it('refuses a missing manifest, a sha mismatch, an unselected caseId, a selected check without request and a malformed audit', () => {
    expect(verifyHandManifest({ text: null, manifest: null, hand: hand('') }).ok).toBe(false)
    expect(verify(manifest(), hand('other text')).errors[0]).toMatch(/sha256 differs/)
    expect(verify(manifest([request({ caseId: `${ID}X` })])).errors).toEqual([`request "${ID}X" was not selected by hand`, `selected check ${ID} has no request`])
    expect(verify(manifest([request({ audit: { allowedActions: 'x' } })])).errors[0]).toMatch(/audit is malformed/)
  })

  // Clarified (2026-11-22): batches, not a cap. The manifest of batch n holds that batch's checks only.
  it('expects the checks of the batch awaiting outputs; a check of another batch is refused, named with the batch manifest', () => {
    const ID2 = 'synth:2026-11-18:wdio-jenkins:Job:TC2'
    const selected = [ID, ID2].map((caseId) => ({ caseId, tcId: caseId.split(':').at(-1), slug: 'y', origin: 'run', siblings: [] }))
    const batches = [{ manifest: 'hand/manifest.json', caseIds: [ID] }, { manifest: 'hand/manifest-batch-2.json', caseIds: [ID2] }]
    const second = manifest([request({ caseId: ID2 })])
    const text = JSON.stringify(second)
    const at2 = { manifestSha256: manifestSha(text), selection: { selected }, batches, batch: 2 }
    expect(verifyHandManifest({ text, manifest: second, hand: at2 }).requests.map((r) => r.caseId)).toEqual([ID2])
    const wrong = manifest([request({ caseId: ID })])
    const wrongText = JSON.stringify(wrong)
    expect(verifyHandManifest({ text: wrongText, manifest: wrong, hand: { ...at2, manifestSha256: manifestSha(wrongText) } }).errors).toEqual([`request "${ID}" is not in hand batch 2`, `selected check ${ID2} has no request`])
    expect(verifyHandManifest({ text: null, manifest: null, hand: at2 }).errors[0]).toContain('hand/manifest-batch-2.json')
  })

  it('accepts a run that predates the recorded sha with a warning', () => {
    const m = manifest()
    const out = verifyHandManifest({ text: JSON.stringify(m), manifest: m, hand: { ...hand(''), manifestSha256: undefined } })
    expect(out.ok).toBe(true)
    expect(out.warnings[0]).toMatch(/not verified/)
  })
})
