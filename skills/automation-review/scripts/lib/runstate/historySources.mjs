// Which profile folders (and which views of each) feed a profile's history (SPEC D1, history.legacyProfiles).
// Pure. The own profile reads every case (sources null); each legacy profile only its listed views.

/** @returns {{ profileId: string, sources: string[]|null }[]} own profile first, then the legacy ones */
export const historySources = (profile) => [
  { profileId: profile.id, sources: null },
  ...(profile.history?.legacyProfiles ?? []).map((l) => ({ profileId: l.id, sources: [...l.sources] })),
]

/** True when a case read from a `sources` slice belongs to it (`source` is the case's view name). */
export const inSources = (sources, source) => sources === null || sources.includes(source)

/** The view of a summary entry: its `view` if present, else the case file's `source` (never the job name). */
export const viewOf = (entry, kase) => entry?.view ?? kase?.source ?? null

/** Keep the summary entries of `sources` (null = all); `kaseOf(entry)` gives the case file for entries with no `view`. */
export const keepSources = (sources, pairs) => (sources === null ? pairs : pairs.filter(({ entry, kase }) => {
  const view = viewOf(entry, kase)
  return view !== null && sources.includes(view)
}))
