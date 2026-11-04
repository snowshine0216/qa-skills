// The status of the latest PR read. The full read (every captured run's provenance and policy candidates) is shared
// by all PR records; copying it into each record or calendar detail multiplied one ~128 KB history by the PR count
// on every response. Responses carry this status; the store keeps the full read for authority checks.
export const prReadStatus = read => read ? { state: read.state ?? null, generation: read.generation ?? null,
  readAt: read.readAt ?? null, sourceId: read.sourceId ?? null, reason: read.reason ?? null } : null

// Response boundary: a listed or single record with its PR read reduced to that status.
export const withPrReadStatus = record => record?.prRead ? { ...record, prRead: prReadStatus(record.prRead) } : record
