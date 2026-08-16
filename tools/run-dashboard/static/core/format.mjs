export const num = (ctx, value) => (typeof value === 'number' ? value.toLocaleString('en-US') : '—')

export const bytes = (ctx, value) => (typeof value !== 'number' ? '—'
  : value < 1024 ? value + ' B' : value < 1048576 ? (value / 1024).toFixed(1) + ' KB' : (value / 1048576).toFixed(1) + ' MB')

export const stamp = (ctx, iso) => (iso ? String(iso).replace('T', ' ').replace(/\.\d+Z$/, 'Z') : '—')

export const dur = (ctx, ms) => {
  if (typeof ms !== 'number' || ms < 0) return '—'
  const s = Math.round(ms / 1000)
  return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm ' + (s % 60) + 's' : Math.floor(s / 3600) + 'h ' + Math.round((s % 3600) / 60) + 'm'
}

export const basename = (ctx, path) => String(path || '').split('/').pop() || String(path || '')

const TIMING_SOURCE_LABELS = Object.freeze({
  cost: 'cost events',
  trace: 'trace events',
  'cost+trace_fallback': 'cost events with trace fallback',
})

export const timingSourceLabel = (ctx, source) => (
  !source || source === 'unavailable' ? 'source not recorded' : (TIMING_SOURCE_LABELS[source] ?? source)
)

const LIFECYCLE_SOURCE_LABELS = Object.freeze({
  cost: 'cost events',
  trace: 'trace events',
  'cost+trace': 'cost and trace events',
})

export const lifecycleSourceLabel = (ctx, source) => (
  !source ? 'source not recorded' : (LIFECYCLE_SOURCE_LABELS[source] ?? source)
)

const MODEL_SOURCE_LABELS = Object.freeze({ dispatch_receipt: 'receipt-attested' })

export const modelSourceLabel = (ctx, source) => (
  source ? (MODEL_SOURCE_LABELS[source] ?? source) : 'source not recorded'
)

export const unmeasuredModelLabel = (ctx, source, receiptStatus) => {
  if (receiptStatus === 'invalid') return 'dispatch receipt invalid · model unknown'
  if (receiptStatus === 'missing') return 'dispatch receipt missing · model unknown'
  return source === 'unknown_runtime'
    ? 'dispatch receipt missing · model unknown'
    : `model unknown · ${modelSourceLabel(ctx, source)}`
}

export const receiptStatusLabel = (ctx, status) => (
  status === 'invalid' ? 'dispatch receipt invalid'
    : status === 'missing' ? 'dispatch receipt missing'
      : null
)

export const compactNum = (ctx, value) => {
  if (typeof value !== 'number') return '—'
  return Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(value).toLowerCase()
}
