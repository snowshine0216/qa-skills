// Pure report-facing fields retained from an enriched object record.
export function reportObjectMetadata(entry = {}) {
  return {
    open_url: entry?.open_url ?? null,
    folder_path: entry?.folder_path ?? null,
    source_oid: entry?.source_oid ?? null,
    project_id: entry?.project_id ?? null,
    role: entry?.role ?? null,
    identity_source: entry?.identity_source ?? null,
  }
}
