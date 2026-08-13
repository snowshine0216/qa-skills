const values = (rows, field) => (rows ?? [])
  .map((row) => row?.[field])
  .filter((value) => typeof value === 'string' && value.length > 0)

export const sourceManifestIssueKeys = (manifest) =>
  [...new Set([...values(manifest?.candidates, 'key'), ...values(manifest?.records, 'issueKey')])]
