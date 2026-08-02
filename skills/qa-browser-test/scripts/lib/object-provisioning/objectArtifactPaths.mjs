import { join } from 'node:path'

export function objectArtifactPaths(directory, manifest) {
  const shardFiles = Object.values(manifest?.shards ?? {})
    .flat()
    .map((descriptor) => descriptor?.file)
    .filter(Boolean)
    .map((file) => join(directory, 'shards', file))
  return [join(directory, 'manifest.json'), join(directory, 'metadata.json'), ...shardFiles]
}
