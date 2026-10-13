export const quarters = () => ({
  Q3: { start: '2026-07-01T00:00:00+08:00', end: '2026-10-01T00:00:00+08:00', mature: '2026-10-31T00:00:00+08:00' },
  Q4: { start: '2026-10-01T00:00:00+08:00', end: '2027-01-01T00:00:00+08:00', mature: '2027-01-31T00:00:00+08:00' }
})

export const within = (at, start, end) => Date.parse(at) >= Date.parse(start) && Date.parse(at) < Date.parse(end)
