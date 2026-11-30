// The time window of the stamp a run folder's session is read from. Pure.
// A run can be opened in one session and closed in another (a session resumed into a new id: the new
// session stamps the folder with only endedAt). The opening stamp then never gets its own endedAt; its
// window ends at the latest end another stamp of the same folder recorded after it started, so the
// window is fixed by the stamps and never runs to "now". null when nothing recorded an end.
const isoOrNull = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null)

const latestEndAfter = (startedAt, stamps) => stamps
  .map((s) => isoOrNull(s?.endedAt))
  .filter((end) => end !== null && (startedAt === null || Date.parse(end) >= Date.parse(startedAt)))
  .sort((a, b) => Date.parse(a) - Date.parse(b))
  .at(-1) ?? null

/** chosen stamp, the folder's other stamps → { startedAt, endedAt } (ISO or null). */
export const stampWindowOf = (chosen, others) => {
  const startedAt = isoOrNull(chosen?.startedAt)
  const own = isoOrNull(chosen?.endedAt)
  return { startedAt, endedAt: own ?? latestEndAfter(startedAt, others) }
}
