// Defect verify: a run's start time from its run id (`20261125T0100Z-claude`, `pilot-20261126T0100Z`), UTC. Pure.
// The task-metric row keeps only the run day (rows.mjs drops attempt timestamps), and the run folder name carries the
// minute the run started, so "Last verified" reads it from there. null when the id has no valid stamp.
const STAMP = /(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})Z/

export const runStartOf = (id) => {
  const m = STAMP.exec(String(id ?? ''))
  if (!m) return null
  const [, y, mo, d, h, mi] = m
  const iso = `${y}-${mo}-${d}T${h}:${mi}:00Z`
  const parsed = new Date(iso)
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 16) !== iso.slice(0, 16) ? null : iso
}
