export function resolveSpineCoverageContractVersion({ wasFinalized, version }) {
  if (version === 1) return 1
  if (wasFinalized && version === undefined) return null
  if (!wasFinalized && [undefined, null, 0].includes(version)) return 1
  throw new Error(`SPINE_COVERAGE_CONTRACT_UNSUPPORTED: version ${String(version)}`)
}

export function requestedSpineSourceFamilies(state) {
  if (Array.isArray(state.run.spine_coverage_source_families)) {
    return state.run.spine_coverage_source_families
  }
  const persisted = state.persistedTask?.requested_source_families
  return Array.isArray(persisted) ? persisted : (state.task.requested_source_families ?? [])
}
