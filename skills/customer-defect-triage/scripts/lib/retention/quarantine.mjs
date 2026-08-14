import { redactRecord } from '../redact-sensitive.mjs'

export const quarantineArtifact = (artifact) => {
  if (artifact.payload == null) return { required: false, findings: [] }
  const options = artifact.allowedPaths ? { allowedPaths: artifact.allowedPaths } : {}
  const result = redactRecord(artifact.payload, options)
  return {
    required: result.quarantine.required,
    findings: result.findings.map(({ type, path }) => ({ type, path })),
  }
}
