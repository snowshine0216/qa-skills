import { describe, expect, test } from 'vitest'
import { readEvidenceLineageState } from '../../scripts/lib/evidence/runtime.mjs'
import {
  evaluateDeclaredMetadataOnlyRegistry, inventory, oid, registryEvaluation, sha,
} from './fixtures/evidenceReuseGate.mjs'
import { withTemporaryRepository } from './fixtures/temporaryRepository.mjs'

describe('v2 evidence reuse gate', () => {
  test('closure gate accepts explicitly declared metadata-only delta through a lineage inventory registry', async () => {
    await withTemporaryRepository(async (repositoryRoot) => {
      const result = await evaluateDeclaredMetadataOnlyRegistry({ repositoryRoot })
      expect(result.metadataDigest).toBe('a7dffc40fab943952a47f227931a30bd64a83d51041b80f57e62100cf6e4505e')
      expect(result.derivedIssues).toEqual([])
      const codes = result.outcomes.flatMap(row => row.issues ?? []).map(row => row.code)
      expect(codes).not.toContain('INVALID_LINEAGE_INVENTORY_CHAIN')
      expect(codes).not.toContain('INVALID_IMPACT_DISPOSITION')
      expect(result.outcomes.find(row => row.lineage)?.lineage).toMatchObject({
        valid: true, affectedIds: [], effectiveEvidence: [{ evidenceId: 'A1.1' }],
      })
      expect(result.reads.get(result.intermediateInventory.ref.path)).toBe(1)
      expect(result.reads.get(result.currentInventory.ref.path)).toBe(1)
      expect(result.undeclared.issues.map(row => row.code)).toEqual(expect.arrayContaining([
        'INVALID_METADATA_ONLY_DECLARATION', 'INVALID_IMPACT_DISPOSITION']))
    })
  })

  test('rejects unsafe tampered changing-reader duplicate and head-mismatched inventory registry entries', async () => {
    const from = inventory('inventory/from.json', oid('a')); const to = inventory('inventory/to.json', oid('b'))
    const codesFor = result => result.outcomes.flatMap(row => row.issues ?? []).map(row => row.code)
    const tampered = await registryEvaluation({ from, to, inventoryArtifacts: [from.ref, to.ref],
      values: [[from.ref.path, Buffer.from('tampered')], [to.ref.path, to.bytes]] })
    expect(codesFor(tampered)).toContain('LINEAGE_ARTIFACT_DIGEST_MISMATCH')
    const duplicateRef = { path: 'inventory/duplicate.json', sha256: from.ref.sha256 }
    const duplicate = await registryEvaluation({ from, to, inventoryArtifacts: [from.ref, duplicateRef, to.ref],
      values: [[from.ref.path, from.bytes], [duplicateRef.path, from.bytes], [to.ref.path, to.bytes]] })
    expect(codesFor(duplicate)).toContain('DUPLICATE_LINEAGE_INVENTORY')
    const crossSource = await registryEvaluation({ from, to, endpointLocal: true,
      inventoryArtifacts: [from.ref, to.ref], values: [[from.ref.path, from.bytes], [to.ref.path, to.bytes]] })
    expect(codesFor(crossSource)).toContain('DUPLICATE_LINEAGE_INVENTORY_SOURCE')
    const crossSemantic = await registryEvaluation({ from, to, endpointLocal: true, inventoryArtifacts: [duplicateRef],
      values: [[from.ref.path, from.bytes], [to.ref.path, to.bytes], [duplicateRef.path, from.bytes]] })
    expect(codesFor(crossSemantic)).toContain('DUPLICATE_LINEAGE_INVENTORY')
    const malformedBody = { schema: 'cdt-git-inventory/v1', head: from.value.head }
    const malformed = { ...malformedBody, digest: sha(JSON.stringify(malformedBody)) }
    const malformedBytes = Buffer.from(JSON.stringify(malformed)); const malformedRef = { path: 'inventory/malformed.json', sha256: sha(malformedBytes) }
    const malformedResult = await registryEvaluation({ from: { ...from, value: malformed, bytes: malformedBytes, ref: malformedRef },
      to, inventoryArtifacts: [malformedRef, to.ref], values: [[malformedRef.path, malformedBytes], [to.ref.path, to.bytes]] })
    expect(codesFor(malformedResult)).toContain('INVALID_LINEAGE_INVENTORY')
    const readCounts = new Map(); const bytes = new Map([['baseline.json', Buffer.from('{}')],
      [from.ref.path, from.bytes], [to.ref.path, to.bytes]])
    const changing = await registryEvaluation({ from, to, inventoryArtifacts: [from.ref, to.ref], values: [],
      reader: path => { const count = (readCounts.get(path) ?? 0) + 1; readCounts.set(path, count)
        return count === 1 ? bytes.get(path) : Buffer.from('changed') } })
    expect(codesFor(changing)).not.toContain('INVALID_LINEAGE_INVENTORY')
    expect(readCounts.get(from.ref.path)).toBe(1); expect(readCounts.get(to.ref.path)).toBe(1)
    const headMismatch = await readEvidenceLineageState({ repositoryRoot: '.', evidenceLineage: { manifestDeclarations: [],
      deltas: [{ from: { commit: oid('c'), inventoryDigest: from.value.digest },
        to: { commit: to.value.head, inventoryDigest: to.value.digest } }] }, baselineInventory: from.value,
      currentInventory: to.value, inventoriesByDigest: new Map([[from.value.digest, from.value], [to.value.digest, to.value]]) })
    expect(headMismatch.issues.map(row => row.code)).toContain('LINEAGE_INVENTORY_HEAD_MISMATCH')
  })

  test('keeps revision-7 absent fields and legacy endpoint-local inventory references compatible', async () => {
    const from = inventory('inventory/from.json', oid('a')); const to = inventory('inventory/to.json', oid('b'))
    const result = await registryEvaluation({ from, to, endpointLocal: true,
      values: [[from.ref.path, from.bytes], [to.ref.path, to.bytes]] })
    expect(result.outcomes.flatMap(row => row.issues ?? []).map(row => row.code))
      .not.toContain('INVALID_LINEAGE_INVENTORY_REFERENCE')
    expect([...result.lineageInput.inventoriesByDigest.keys()].sort()).toEqual([from.value.digest, to.value.digest].sort())
  })
})
