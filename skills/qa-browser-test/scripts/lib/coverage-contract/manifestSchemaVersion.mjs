// Pure: classify an on-disk coverage_execution_manifest.json's SHAPE version (fix A3
// part 1, Task 6) — distinct from `coverage_contract_version` (the pre-existing check-id
// fingerprint input; unrelated). Every manifest ever frozen before this task carries no
// `manifest_schema_version` field at all, so absence resolves to v1 (legacy), never the
// current default — a manifest cannot retroactively be re-labeled current just because a
// reader was upgraded after it was written.
//
// Callers (manifestGeneration.mjs's generateCoverageExecutionManifest) use this to pick
// which
// builder can safely re-derive an on-disk manifest for a resume hash comparison:
// v1 -> manifestBuilder.buildManifestLegacy (frozen-in-time), v2 -> buildManifest
// (the current builder). Kept as its own tiny module so manifestBuilder.mjs stays
// scoped to constructing manifests, not reading them back.
export function resolveManifestSchemaVersion(manifest) {
  return manifest?.manifest_schema_version ?? 1
}
