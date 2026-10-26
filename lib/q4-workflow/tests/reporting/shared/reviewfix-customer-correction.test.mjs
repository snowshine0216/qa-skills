import { test, expect } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { sourceRoot, treeBindings, sha } from '../customer-facts/fixtures/installation.mjs'
import { prepareOriginal, adoptionRequest, adoptPublic, invokePublic } from '../customer-facts/fixtures/adoption.mjs'
import { compactPair } from '../customer-facts/fixtures/complete.mjs'

function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'q4-correction-'))), outside = join(root, 'outside')
  mkdirSync(outside)
  return { root, outside, installed: sourceRoot, state: join(root, 'state'), record: () => {},
    manifest: treeBindings(sourceRoot, join(sourceRoot, 'lib/q4-workflow/customer-cohorts/clocks/completion')),
    module: name => import(pathToFileURL(join(sourceRoot, name)).href),
    cleanup: () => rmSync(root, { recursive: true, force: true }) }
}
function compactDocuments(original, kind) {
  if (kind === 'weekly') return compactPair(original)
  const compact = compactPair({ ...original, original: { ...original.original, weekly: original.original.monthly } })
  const { weekly, ...rest } = compact
  return { ...rest, monthly: weekly }
}
function correctionRequest(adopted, authored, sourceKey) {
  return { apiVersion: 'q4-workflow/v1', permitted: true, id: adopted.id,
    expectedRevision: adopted.headRevisionId, revisionId: adopted.resultRevisionId, digest: adopted.digest,
    binding: adopted.binding, sourceKey, actor: 'fixture-author', source: 'Synthetic corrected report prose',
    reason: 'Clarify the customer measurement summary', actualAt: '2026-10-16T16:08:00+08:00',
    recordedAt: '2026-10-16T16:08:00+08:00', authored }
}
const document = (input, markdown) => ({ ...input, markdown, sha256: sha(markdown) })
const storeBytes = f => treeBindings(f.state).map(({ path }) => ({ path, bytes: readFileSync(join(f.state, path)) }))

test.each(['weekly', 'monthly'].flatMap(kind => ['main median', 'detail eligible'].map(field => [kind, field])))
('%s correction rejects false %s before append and accepts bound wording', async (kind, field) => {
  const f = fixture()
  try {
    const original = await prepareOriginal(f, kind)
    const good = field === 'main median' ? compactDocuments(original, kind) : original.original
    const adopted = adoptPublic(f, original.skill, adoptionRequest(original.prepared, good))
    expect(adopted.commandReceipt.exit).toBe(0)
    expect(original.analytic.result.projection.quarters.Q3.median).toBe(62)
    expect(original.analytic.result.projection.quarters.Q3.eligible).toBe(1)
    const before = invokePublic(f, original.skill, ['read', '--id', adopted.id], {})
    const savedBytes = storeBytes(f), target = field === 'main median' ? kind : 'detail'
    const markdown = field === 'main median' ? good[target].markdown.replace('customer-resolution proxy): see',
      'customer-resolution proxy): 31 days; see') : good[target].markdown.replace('Q3 known eligible:1', 'Q3 known eligible:999')
    expect(markdown).not.toBe(good[target].markdown)
    const wrong = { ...good, [target]: document(good[target], markdown) }
    const rejected = invokePublic(f, original.skill, ['correct'], correctionRequest(adopted, wrong, 'false-scalar:correct'))
    expect(rejected).toMatchObject({ exitCode: 1, error: 'INVALID_CUSTOMER_FACT_CLAIM', save: { verified: false } })
    expect(rejected.commandReceipt.exit).toBe(1)
    expect(storeBytes(f)).toEqual(savedBytes)
    const after = invokePublic(f, original.skill, ['read', '--id', adopted.id], {})
    expect(after.commandReceipt.exit).toBe(0)
    expect(after.headRevisionId).toBe(before.headRevisionId)
    expect(after.digest).toBe(before.digest)
    expect(after.documents).toEqual(before.documents)
    const revised = { ...good, [kind]: document(good[kind], good[kind].markdown + '\nClarified measurement summary.\n') }
    const corrected = invokePublic(f, original.skill, ['correct'], correctionRequest(adopted, revised, 'valid-wording:correct'))
    expect(corrected.commandReceipt.exit).toBe(0)
    expect(corrected).toMatchObject({ exitCode: 0, status: 'draft', review: { state: 'pending' } })
    expect(corrected.documents[kind].markdown).toBe(revised[kind].markdown)
    expect(corrected.binding.sourceSetDigest).toBe(adopted.binding.sourceSetDigest)
  } finally { f.cleanup() }
}, 60000)
