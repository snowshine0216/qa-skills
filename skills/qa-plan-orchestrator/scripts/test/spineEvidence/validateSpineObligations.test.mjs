import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateSpineObligations } from '../../lib/spineEvidence/validateSpineObligations.mjs'
import { buildSpineCoverageReceipt, verifySpineCoverageReceipt } from '../../lib/spineEvidence/spineCoverageReceipt.mjs'

const obligations = { obligations: [
  { obligation_id: 'o-category', kind: 'input_variant', required_client_journey: { status: 'required', surfaces: ['Library-Report/authoring'] } },
  { obligation_id: 'o-metric', kind: 'input_variant', required_client_journey: { status: 'required', surfaces: ['Library-Report/authoring'] } },
] }
const spine = { dimensions: [{ id: 'predicate', values: [{ value: 'category prompt', feasibility: { routes: ['ui'], authoring_surfaces: ['Library'] } }, { value: 'metric=value prompt', feasibility: { routes: ['ui'], authoring_surfaces: ['Library'] } }] }], interactions: [] }
const bindings = { bindings: [
  { obligation_id: 'o-category', disposition: 'represented', targets: [{ dimension_id: 'predicate', value: 'category prompt' }], evidence_refs: ['patch:1'] },
  { obligation_id: 'o-metric', disposition: 'represented', targets: [{ dimension_id: 'predicate', value: 'metric=value prompt' }], evidence_refs: ['patch:2'] },
] }

describe('validateSpineObligations', () => {
  it('rejects dropping an evidence-named predicate value from an otherwise valid spine', () => {
    const dropped = { ...spine, dimensions: [{ ...spine.dimensions[0], values: [spine.dimensions[0].values[0]] }] }
    const result = validateSpineObligations({ obligationLedger: obligations, bindings, spine: dropped })
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toContain('o-metric')
    expect(validateSpineObligations({ obligationLedger: obligations, bindings, spine }).ok).toBe(true)
  })

  it('rejects demoting known required-client metadata to a bare string', () => {
    const demoted = { ...spine, dimensions: [{ id: 'predicate', values: ['category prompt', 'metric=value prompt'] }] }
    expect(validateSpineObligations({ obligationLedger: obligations, bindings, spine: demoted }).failures.join('\n')).toMatch(/required-client metadata.*o-metric/i)
  })

  it('allows reviewed equivalence but rejects unresolved and unsupported exclusion', () => {
    const equivalent = { bindings: [bindings.bindings[0], { obligation_id: 'o-metric', disposition: 'equivalent', equivalent_to: 'o-category', evidence_refs: ['same-path'], reason: 'same trigger and oracle' }] }
    expect(validateSpineObligations({ obligationLedger: obligations, bindings: equivalent, spine }).ok).toBe(true)
    const unresolved = { bindings: [bindings.bindings[0], { obligation_id: 'o-metric', disposition: 'unresolved' }] }
    expect(validateSpineObligations({ obligationLedger: obligations, bindings: unresolved, spine }).ok).toBe(false)
  })

  it('separates a typed applicability question from hard evidence omissions', () => {
    const pendingLedger = { obligations: [{ obligation_id: 'o-choice', kind: 'operation', required_client_journey: { status: 'unresolved', surfaces: [] } }] }
    const pendingBindings = { bindings: [{ obligation_id: 'o-choice', disposition: 'unresolved' }] }
    const result = validateSpineObligations({ obligationLedger: pendingLedger, bindings: pendingBindings, spine })
    expect(result).toMatchObject({ ok: false, admissiblePendingClarification: true, pendingClarificationIds: ['o-choice'], hardFailures: [] })
    const omitted = validateSpineObligations({ obligationLedger: pendingLedger, bindings: { bindings: [] }, spine })
    expect(omitted.admissiblePendingClarification).toBe(false)
  })
})

describe('spine coverage receipt', () => {
  it('binds declared packet-root dependencies and rejects drift', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spine-receipt-'))
    try {
      await mkdir(join(dir, 'context'))
      const paths = {
        source_manifest: 'context/spine_source_manifest.json', obligations: 'context/spine_source_obligations.json',
        bindings: 'context/spine_obligation_bindings.json', spine: 'coverage_spine.json', decision_snapshot: 'context/spine_decision_snapshot.json',
        source_review: 'context/spine_source_review.json', spine_review: 'context/spine_obligation_review.json',
      }
      const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: 'X', sources: [] }
      const manifestBytes = `${JSON.stringify(manifest, null, 2)}\n`
      const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'X', source_manifest_sha256: buildHash(manifestBytes), sources: [], obligations: [] }
      const ledgerBytes = `${JSON.stringify(ledger, null, 2)}\n`
      const sourceReview = { feature_id: 'X', status: 'accepted', source_manifest_sha256: ledger.source_manifest_sha256,
        obligations_sha256: buildHash(ledgerBytes), source_dispositions: [], missing_families: [], findings: [] }
      const bytesByRole = {
        source_manifest: manifestBytes, obligations: ledgerBytes, bindings: '{}\n', spine: '{"feature_key":"X"}\n',
        decision_snapshot: '{}\n', source_review: `${JSON.stringify(sourceReview, null, 2)}\n`,
      }
      const spineReview = { feature_id: 'X', status: 'accepted' }
      for (const [role, bytes] of Object.entries(bytesByRole)) {
        spineReview[`${role === 'decision_snapshot' ? 'decisions' : role}_sha256`] = buildHash(bytes)
      }
      bytesByRole.spine_review = `${JSON.stringify(spineReview, null, 2)}\n`
      const artifacts = Object.fromEntries(Object.entries(paths).map(([role, path]) => [role, { path, bytes: bytesByRole[role] }]))
      await Promise.all(Object.values(artifacts).map((row) => writeFile(join(dir, row.path), row.bytes)))
      const receipt = buildSpineCoverageReceipt({ featureId: 'X', artifacts })
      expect(await verifySpineCoverageReceipt({ receipt, packetRoot: dir })).toEqual({ ok: true, failures: [] })
      expect((await verifySpineCoverageReceipt({ receipt, packetRoot: dir, expectedFeatureId: 'Y' })).failures.join('\n'))
        .toMatch(/feature identity/i)
      await writeFile(join(dir, paths.bindings), 'drift\n')
      expect((await verifySpineCoverageReceipt({ receipt, packetRoot: dir })).failures).toContain('dependency hash mismatch: bindings')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('follows the source manifest and rejects raw source or embedded review drift', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spine-receipt-source-'))
    try {
      await mkdir(join(dir, 'context'))
      await mkdir(join(dir, 'source'))
      const sourceBytes = 'fixture alpha\n'
      const source = { source_id: 'src-1', source_family: 'jira', path: 'source/evidence.md', sha256: buildHash(sourceBytes) }
      const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: 'X', sources: [source] }
      const manifestBytes = `${JSON.stringify(manifest, null, 2)}\n`
      const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'X', source_manifest_sha256: buildHash(manifestBytes), sources: [source], obligations: [] }
      const ledgerBytes = `${JSON.stringify(ledger, null, 2)}\n`
      const sourceReview = { feature_id: 'X', status: 'accepted', source_manifest_sha256: ledger.source_manifest_sha256,
        obligations_sha256: buildHash(ledgerBytes), source_dispositions: [{ source_id: 'src-1', disposition: 'accepted' }], missing_families: [], findings: [] }
      const values = {
        source_manifest: manifestBytes, obligations: ledgerBytes, bindings: '{}\n', spine: '{"feature_key":"X"}\n',
        decision_snapshot: '{}\n', source_review: `${JSON.stringify(sourceReview, null, 2)}\n`,
      }
      const spineReview = { feature_id: 'X', status: 'accepted' }
      for (const [role, bytes] of Object.entries(values)) spineReview[`${role === 'decision_snapshot' ? 'decisions' : role}_sha256`] = buildHash(bytes)
      values.spine_review = `${JSON.stringify(spineReview, null, 2)}\n`
      const paths = { source_manifest: 'context/spine_source_manifest.json', obligations: 'context/spine_source_obligations.json',
        bindings: 'context/spine_obligation_bindings.json', spine: 'coverage_spine.json', decision_snapshot: 'context/spine_decision_snapshot.json',
        source_review: 'context/spine_source_review.json', spine_review: 'context/spine_obligation_review.json' }
      const artifacts = Object.fromEntries(Object.entries(paths).map(([role, path]) => [role, { path, bytes: values[role] }]))
      await Promise.all(Object.entries(artifacts).map(([, row]) => writeFile(join(dir, row.path), row.bytes)))
      await writeFile(join(dir, source.path), sourceBytes)
      const receipt = buildSpineCoverageReceipt({ featureId: 'X', artifacts })
      expect((await verifySpineCoverageReceipt({ receipt, packetRoot: dir })).ok).toBe(true)
      await writeFile(join(dir, source.path), 'drifted raw bytes\n')
      expect((await verifySpineCoverageReceipt({ receipt, packetRoot: dir })).failures.join('\n')).toMatch(/source hash mismatch/i)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('rejects a copied packet whose embedded feature identities disagree', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spine-receipt-feature-'))
    try {
      await mkdir(join(dir, 'context'))
      const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: 'OTHER', sources: [] }
      const manifestBytes = `${JSON.stringify(manifest, null, 2)}\n`
      const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'X', source_manifest_sha256: buildHash(manifestBytes), sources: [], obligations: [] }
      const ledgerBytes = `${JSON.stringify(ledger, null, 2)}\n`
      const sourceReview = { feature_id: 'X', status: 'accepted', source_manifest_sha256: ledger.source_manifest_sha256,
        obligations_sha256: buildHash(ledgerBytes), source_dispositions: [], missing_families: [], findings: [] }
      const values = { source_manifest: manifestBytes, obligations: ledgerBytes, bindings: '{}\n', spine: '{"feature_key":"X"}\n',
        decision_snapshot: '{}\n', source_review: `${JSON.stringify(sourceReview, null, 2)}\n` }
      const spineReview = { feature_id: 'X', status: 'accepted' }
      for (const [role, bytes] of Object.entries(values)) spineReview[`${role === 'decision_snapshot' ? 'decisions' : role}_sha256`] = buildHash(bytes)
      values.spine_review = `${JSON.stringify(spineReview, null, 2)}\n`
      const paths = { source_manifest: 'context/manifest.json', obligations: 'context/obligations.json', bindings: 'context/bindings.json',
        spine: 'coverage_spine.json', decision_snapshot: 'context/decisions.json', source_review: 'context/source-review.json', spine_review: 'context/spine-review.json' }
      const artifacts = Object.fromEntries(Object.entries(paths).map(([role, path]) => [role, { path, bytes: values[role] }]))
      await Promise.all(Object.values(artifacts).map((row) => writeFile(join(dir, row.path), row.bytes)))
      const receipt = buildSpineCoverageReceipt({ featureId: 'X', artifacts })
      expect((await verifySpineCoverageReceipt({ receipt, packetRoot: dir, expectedFeatureId: 'X' })).failures.join('\n'))
        .toMatch(/feature identity/i)
    } finally { await rm(dir, { recursive: true, force: true }) }
  })
})

function buildHash(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}
