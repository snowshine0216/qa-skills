// Fix episodes for skill-run readers. Pure. Same rule as the Grok fix reader: evidence for one TC
// stays in one episode while consecutive items are at most 14 days apart; a longer gap starts a new one.
export const EPISODE_GAP_DAYS = 14

export const daysBetween = (a, b) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000

const byDateThenRef = (a, b) => a.date.localeCompare(b.date) || String(a.ref).localeCompare(String(b.ref))

// [{ date: 'YYYY-MM-DD', ref, … }] → [[…], …] in date order.
export const episodesOf = (evidence, gapDays = EPISODE_GAP_DAYS) =>
  [...evidence].sort(byDateThenRef).reduce((episodes, item) => {
    const current = episodes.at(-1)
    return current && daysBetween(current.at(-1).date, item.date) <= gapDays
      ? [...episodes.slice(0, -1), [...current, item]]
      : [...episodes, [item]]
  }, [])
