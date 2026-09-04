function dependencyOf(data, artifactId) {
  return data?.dependencies?.[artifactId] ?? data?.[artifactId] ?? null
}

export function parseEmbeddedArtifact(content, dependencyKey, artifactId = dependencyKey) {
  const data = typeof content === 'string' ? JSON.parse(content) : content
  const entry = dependencyOf(data, dependencyKey)
  if (!entry) return null
  const nestedArtifact = entry.nexus_info?.artifact_id ?? entry.artifact_id ?? null
  if (nestedArtifact && nestedArtifact !== artifactId) return null
  return {
    version: entry.version ?? entry.nexus_info?.version ?? null,
    commit_hash: entry.commit_hash ?? entry.nexus_info?.commit_hash ?? null,
  }
}

export async function embeddedArtifact({ row, target, github }) {
  if (!row.checkoutSha || !target.artifact_id) return null
  const content = await github.fileAtRef(target.source_repository, 'artifacts_info.json', row.checkoutSha)
  return parseEmbeddedArtifact(content, target.dependency_key ?? target.artifact_id, target.artifact_id)
}
