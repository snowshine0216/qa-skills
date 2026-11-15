// ISO week start (Monday) for a YYYY-MM-DD date, computed in UTC. Pure.
export const weekStart = (iso) => {
  const time = Date.parse(`${iso}T00:00:00Z`)
  const offset = (new Date(time).getUTCDay() + 6) % 7
  return new Date(time - offset * 86400000).toISOString().slice(0, 10)
}
