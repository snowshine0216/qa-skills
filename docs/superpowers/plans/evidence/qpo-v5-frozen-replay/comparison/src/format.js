const number = new Intl.NumberFormat('en-US')

export const pct = (value, digits = 1) => (
  value == null || Number.isNaN(value) ? '—' : `${(value * 100).toFixed(digits)}%`
)

export const int = (value) => (
  value == null || Number.isNaN(value) ? '—' : number.format(Math.round(value))
)

export const duration = (ms) => {
  if (ms == null || Number.isNaN(ms)) return '—'
  const total = Math.round(ms / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}

export const signedPct = (replay, baseline) => {
  if (replay == null || baseline == null) return { text: '—', tone: 'flat' }
  const delta = replay - baseline
  const text = `${delta >= 0 ? '+' : ''}${(delta * 100).toFixed(1)} pp`
  if (Math.abs(delta) < 0.0005) return { text, tone: 'flat' }
  return { text, tone: delta > 0 ? 'up' : 'down' }
}

export const ratio = (covered, total) => (
  !total ? '—' : `${int(covered)}/${int(total)}`
)
