// Store-round-trip gate — the second production module this suite is
// chartered to test (the task names BOTH featureTypeRouting.mjs AND
// parityMapStore.mjs). cases.json / evaluate.mjs exercise
// resolveFeatureDecision directly against in-memory mapEntryFixture objects
// (matching the plan's exact `{declaration, mapEntryFixture, expected}` case
// shape); this module additionally proves the two modules COMPOSE correctly
// the way production actually wires them (runPhase2_5.mjs Item 1.8:
// `readParityShard` then `resolveFeatureDecision`) — real shard bytes,
// written and read back through parityMapStore.mjs, in a throwaway temp dir.
//
// It also documents a real, worth-flagging nuance: parityMapStore.mjs's
// schema validation is FAIL-CLOSED (throws) on an invalid enum found in
// PERSISTED bytes, whereas featureTypeRouting.mjs's resolveFeatureDecision
// treats the SAME corrupt value, handed to it directly as an in-memory
// object, as merely "undecided" (a graceful halt). Both are legitimate
// "never silently adopt a corrupt answer" behaviors, but they differ in
// shape (hard throw vs. clean halt+ask) — see this suite's README.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { readParityShard, updateParityShard, PARITY_SHARD_SCHEMA_VERSION } from '../../../scripts/lib/capability/parityMapStore.mjs'
import { resolveFeatureDecision } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import { hashCapabilityReference } from '../../../scripts/lib/featureRouting/referenceHashing.mjs'

// Representative shard shapes, one per feature_type, mirroring the two real
// committed entries' shape (BCIN-8171: parity-port, no stored applicability;
// BCIN-8337: parity-port with a capability_matrix + reference hash) plus an
// enhancement and a net-new — never read from the committed files themselves.
const ROUND_TRIP_ENTRIES = [
  { featureId: 'FD-STORE-PARITY-PORT', patch: { feature_type: 'parity-port', legacy_reference: 'Legacy Object Browser' } },
  { featureId: 'FD-STORE-PARITY-PORT-BOUND', patch: {
    feature_type: 'parity-port',
    legacy_reference: 'Legacy Sorting Dialog',
    capability_matrix: 'capability-matrix-legacy-sorting-dialog',
    capability_applicability: 'required',
    capability_reference_hash: hashCapabilityReference('Legacy Sorting Dialog'),
  } },
  { featureId: 'FD-STORE-ENHANCEMENT', patch: { feature_type: 'enhancement' } },
  { featureId: 'FD-STORE-NET-NEW', patch: { feature_type: 'net-new' } },
]

function offenderRow(check, detail) {
  return { check, detail }
}

async function checkRoundTripFidelity(dir) {
  const offenders = []
  for (const { featureId, patch } of ROUND_TRIP_ENTRIES) {
    const written = await updateParityShard(dir, featureId, patch)
    const reread = await readParityShard(dir, featureId)
    if (JSON.stringify(reread) !== JSON.stringify(written)) {
      offenders.push(offenderRow('roundtrip-bytes', `${featureId}: readParityShard result diverged from updateParityShard's returned entry`))
      continue
    }
    const viaStore = resolveFeatureDecision({ declaration: '', mapEntry: reread })
    const viaDirect = resolveFeatureDecision({ declaration: '', mapEntry: patch })
    if (JSON.stringify(viaStore) !== JSON.stringify(viaDirect)) {
      offenders.push(offenderRow('composition-fidelity', `${featureId}: decision via store round-trip diverged from the same entry resolved directly`))
    }
  }
  return offenders
}

// Writes a shard with an invalid feature_type enum directly to disk (bypassing
// updateParityShard's own validation, the way a hand-edited or externally
// corrupted file would arrive) and confirms readParityShard fails closed
// (throws) rather than silently returning something a caller could decide on.
async function checkCorruptShardFailsClosed(dir) {
  const featureId = 'FD-STORE-CORRUPT'
  writeFileSync(
    join(dir, `${featureId}.json`),
    JSON.stringify({ schema_version: PARITY_SHARD_SCHEMA_VERSION, feature_key: featureId, entry: { feature_type: 'parity-map' } }),
  )
  try {
    await readParityShard(dir, featureId)
    return [offenderRow('corrupt-shard-fails-open', `${featureId}: readParityShard did NOT throw on an invalid feature_type enum persisted to disk`)]
  } catch (err) {
    return /PARITY_MAP_INVALID_FEATURE_TYPE/.test(err.message) ? [] : [offenderRow('corrupt-shard-wrong-error', `${featureId}: threw, but not the expected PARITY_MAP_INVALID_FEATURE_TYPE (${err.message})`)]
  }
}

// Real I/O against a throwaway temp dir — never the committed shard dir.
// Refuses to run if the resolved temp dir ever coincides with the committed
// one (defensive; mkdtempSync makes this practically impossible, but the
// plan's runner invariant asks every suite to guard this explicitly).
export async function measureStoreRoundTripGate({ committedDir }) {
  const dir = mkdtempSync(join(tmpdir(), 'fd-store-roundtrip-'))
  if (resolve(dir) === resolve(committedDir)) {
    throw new Error(`refusing to run: temp shard dir resolved to the committed dir (${committedDir})`)
  }
  try {
    const offenders = [...(await checkRoundTripFidelity(dir)), ...(await checkCorruptShardFailsClosed(dir))]
    return { ok: offenders.length === 0, value: offenders.length, threshold: 0, unit: 'checks failed', detail: offenders }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
