export function statusTone(ctx, status) {
  if (status === 'unknown') return 'red'
  return status === 'abandoned' ? 'amber' : null
}
