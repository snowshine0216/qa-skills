function representativeSignal(signal) {
  if (!signal) return null
  return {
    channel: signal.channel,
    level: signal.level,
    url: signal.url,
    status: signal.status,
    message: signal.message,
    ts: signal.ts,
  }
}

function memberPathsOf(candidate) {
  if (Array.isArray(candidate.evidence_paths)) return candidate.evidence_paths
  if (candidate.evidence_path) return [candidate.evidence_path]
  return []
}

export function groupSurvivingCandidates(candidates = []) {
  const groups = new Map()
  for (const candidate of candidates) {
    const fingerprint = candidate.fingerprint
    const paths = memberPathsOf(candidate)
    const existing = groups.get(fingerprint)
    if (!existing) {
      groups.set(fingerprint, {
        fingerprint,
        count: 1,
        representative: representativeSignal(candidate.signal),
        members: [...paths],
      })
      continue
    }
    const members = [...existing.members]
    for (const path of paths) {
      if (!members.includes(path)) members.push(path)
    }
    groups.set(fingerprint, { ...existing, count: existing.count + 1, members })
  }
  return [...groups.values()].sort((a, b) => String(a.fingerprint).localeCompare(String(b.fingerprint)))
}
