export function resolveSpineCoverageContractVersion({ wasFinalized, version }) {
  if (version === 1) return 1
  if (wasFinalized && version === undefined) return null
  if (!wasFinalized && [undefined, null, 0].includes(version)) return 1
  throw new Error(`SPINE_COVERAGE_CONTRACT_UNSUPPORTED: version ${String(version)}`)
}
