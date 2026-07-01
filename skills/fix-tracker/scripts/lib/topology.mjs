// skills/fix-tracker/scripts/lib/topology.mjs

// Pure: terminal job set for a release line
export function terminalFor(topology, releaseLine) {
  const line = topology.terminal?.release_lines?.[releaseLine]
  if (!line) return null
  return {
    repo: topology.terminal.repo,
    ci: topology.terminal.ci,
    consumes_manifest: topology.terminal.consumes_manifest,
    war_job: line.war_job,
    image_job: line.image_job,
    image_variants: line.image_variants ?? [],
  }
}

// Pure: node record for a repo — searches modules then aggregators
function nodeOf(topology, repoFullName) {
  return topology.modules?.[repoFullName] ?? topology.aggregators?.[repoFullName] ?? null
}

// Pure: the downstream hop for a repo (terminal repos have no downstream node here)
export function downstreamOf(topology, repoFullName) {
  const node = nodeOf(topology, repoFullName)
  if (!node) return null
  const dsName = node.downstream
  if (dsName === topology.terminal?.repo) {
    return { repo: dsName, manifest: topology.terminal.consumes_manifest, package: null }
  }
  const ds = nodeOf(topology, dsName)
  return ds ? { repo: dsName, manifest: ds.manifest, package: ds.package } : { repo: dsName, manifest: null, package: null }
}

export function manifestOf(topology, repoFullName) {
  if (repoFullName === topology.terminal?.repo) return topology.terminal.consumes_manifest
  return nodeOf(topology, repoFullName)?.manifest ?? null
}

export function packageOf(topology, repoFullName) {
  return nodeOf(topology, repoFullName)?.package ?? null
}

// Pure: reverse an aliased branch name back to the canonical release line shared
// across the topology + terminal config. Most repos use the canonical name directly
// (e.g. react-report-editor/web-dossier both have a bare "m2021" branch); a repo only
// needs an entry here when its own branch name diverges (react-object-browser's
// mainline is called "next", not "m2021"). Falls back to the branch name itself when
// no alias matches, preserving identity for repos with no override.
export function canonicalReleaseLine(topology, repoFullName, branchName) {
  for (const [canonical, perRepo] of Object.entries(topology.release_line_aliases ?? {})) {
    if (perRepo[repoFullName] === branchName) return canonical
  }
  return branchName
}

// Pure: the branch name a given repo actually uses for a canonical release line —
// the inverse of canonicalReleaseLine. Defaults to the canonical name itself when the
// repo has no alias.
export function branchFor(topology, repoFullName, canonicalLine) {
  return topology.release_line_aliases?.[canonicalLine]?.[repoFullName] ?? canonicalLine
}

// Pure: append a discovered leaf, returning a new topology (never mutate input)
export function withDiscoveredHop(topology, leaf) {
  return {
    ...topology,
    modules: {
      ...topology.modules,
      [leaf.repo]: { package: leaf.package, manifest: leaf.manifest, downstream: leaf.downstream },
    },
  }
}
