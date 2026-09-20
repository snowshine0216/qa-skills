import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { deterministicObligationId, validateSourceObligations } from '../../lib/spineEvidence/sourceObligations.mjs'
import { locatorContainsQuote } from '../../lib/spineEvidence/sourceLocator.mjs'

const hash = (text) => createHash('sha256').update(text).digest('hex')
const sourceText = 'fixture: category-prompt\nfixture: metric-value-prompt\n'
const source = { source_family: 'github', source_id: 'repo#PR-1', path: 'context/raw.patch', sha256: hash(sourceText), extraction_status: 'captured', reviewer_disposition: 'included' }

function obligation(variantKey, quote) {
  const locator = `line:${sourceText.split('\n').indexOf(quote) + 1}`
  return {
    obligation_id: deterministicObligationId({ source_id: source.source_id, locator, kind: 'input_variant', variant_key: variantKey }),
    kind: 'input_variant', label: quote, variant_key: variantKey,
    source_refs: [{ source_id: source.source_id, sha256: source.sha256, locator, quote }],
    required_client_journey: { status: 'required', surfaces: ['Library-Report/authoring'], source_refs: [{ source_id: source.source_id, sha256: source.sha256, locator, quote }] },
  }
}

const category = obligation('category-prompt', 'fixture: category-prompt')
const metric = obligation('metric-value-prompt', 'fixture: metric-value-prompt')

function packet(obligations, review = {}) {
  const manifest = { sources: [source] }
  const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'X', source_manifest_sha256: hash(`${JSON.stringify(manifest)}\n`), sources: [source], obligations }
  return { manifest, manifestBytes: `${JSON.stringify(manifest)}\n`, ledger, sourceBytesById: { [source.source_id]: sourceText }, review: { status: 'accepted', source_manifest_sha256: ledger.source_manifest_sha256, obligations_sha256: hash(`${JSON.stringify(ledger)}\n`), source_dispositions: [{ source_id: source.source_id, disposition: 'accepted' }], missing_families: [], findings: [], ...review }, ledgerBytes: `${JSON.stringify(ledger)}\n` }
}

describe('validateSourceObligations', () => {
  it('refuses a source-obligation packet whose reviewed fixture family is incomplete', () => {
    const incomplete = packet([category], { status: 'changes_required', findings: [{ code: 'missing_fixture', obligation_id: metric.obligation_id }] })
    expect(validateSourceObligations(incomplete)).toEqual(expect.objectContaining({ ok: false }))
    const complete = packet([category, metric])
    expect(validateSourceObligations(complete)).toEqual({ ok: true, failures: [] })
  })

  it('rejects forged source hashes and non-exact quotes', () => {
    const forged = packet([{ ...metric, source_refs: [{ ...metric.source_refs[0], quote: 'metric prompt' }] }])
    expect(validateSourceObligations(forged).failures.join('\n')).toMatch(/quoted span/i)
    expect(validateSourceObligations({ ...packet([metric]), sourceBytesById: { [source.source_id]: 'changed' } }).failures.join('\n')).toMatch(/source hash/i)
  })

  it('rejects a quote at the wrong line and gives structured locators distinct IDs', () => {
    const wrongLine = {
      ...metric,
      source_refs: [{ ...metric.source_refs[0], locator: 'line:1' }],
    }
    wrongLine.obligation_id = deterministicObligationId({
      source_id: source.source_id,
      locator: wrongLine.source_refs[0].locator,
      kind: wrongLine.kind,
      variant_key: wrongLine.variant_key,
    })
    expect(validateSourceObligations(packet([wrongLine])).failures.join('\n')).toMatch(/locator|line/i)

    const lineOne = { type: 'line', start: 1, end: 1 }
    const lineTwo = { type: 'line', start: 2, end: 2 }
    expect(deterministicObligationId({ source_id: source.source_id, locator: lineOne, kind: 'input_variant', variant_key: 'same' }))
      .not.toBe(deterministicObligationId({ source_id: source.source_id, locator: lineTwo, kind: 'input_variant', variant_key: 'same' }))
  })

  it('binds hunk and JSON pointer quotes to the declared locator', () => {
    const patch = ['@@ -1 +1 @@', '-old', '+new', '@@ -4 +4 @@', '-other', '+replacement'].join('\n')
    expect(locatorContainsQuote(patch, { type: 'hunk', header: '@@ -1 +1 @@' }, '+new')).toBe(true)
    expect(locatorContainsQuote(patch, { type: 'hunk', header: '@@ -4 +4 @@' }, '+new')).toBe(false)
    const document = JSON.stringify({ fixtures: { expected: 'metric-value' }, other: 'metric-value' })
    expect(locatorContainsQuote(document, { type: 'json_pointer', pointer: '/fixtures/expected' }, 'metric-value')).toBe(true)
    expect(locatorContainsQuote(document, { type: 'json_pointer', pointer: '/fixtures/missing' }, 'metric-value')).toBe(false)
  })

  it('requires variant_key for every obligation', () => {
    const missingVariant = { ...metric }
    delete missingVariant.variant_key
    expect(validateSourceObligations(packet([missingVariant])).failures.join('\n')).toMatch(/variant_key/i)
  })
})
