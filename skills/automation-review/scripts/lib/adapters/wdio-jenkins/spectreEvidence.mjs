// Gathered Spectre records (raw.spectre, spectreGather.mjs) → qa-review/v1 evidence entries. Pure.
// Per shot: `spectre-run` (the saved run page, url = the console's link with #test_<id>),
// then `spectre-baseline|test|diff` with path + sha256. A shot whose page was not read
// has no file to point at, so no entry: its reason is in run.json (gather.spectre).

const shotEntries = (r) => [
  ...(r.page ? [{ kind: 'spectre-run', path: r.page.path, url: r.url, sha256: r.page.sha256 }] : []),
  ...r.images.map((i) => ({ kind: `spectre-${i.role}`, path: i.path, url: i.url, sha256: i.sha256 })),
]

export const spectreEvidenceFor = (records, tcId) =>
  (records ?? []).filter((r) => r.tcId === tcId).flatMap(shotEntries)

/** Cases with their Spectre evidence appended (the same array when there are no records). */
export const withSpectreEvidence = (cases, records) => {
  if (!records || records.length === 0) return cases
  return cases.map((c) => {
    const extra = spectreEvidenceFor(records, c.tcId)
    return extra.length === 0 ? c : { ...c, evidence: [...c.evidence, ...extra] }
  })
}
