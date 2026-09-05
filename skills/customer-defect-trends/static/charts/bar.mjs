import { escapeHtml } from '../escape.mjs'

export const PLOT_W = 160
export const BAR_H = 8

export function scale(value, max) {
  if (!max || value == null || value <= 0) return 0
  return Math.max(1, Math.round((value / max) * PLOT_W))
}

const attr = (name, value) => (
  value == null ? '' : `data-${name}="${escapeHtml(value)}"`
)

export function markButton({
  kind, side, label, value, max, tone, overlay, slug, release, rcaClass,
}) {
  const width = scale(value, max)
  const extras = [
    attr('overlay', overlay),
    attr('slug', slug),
    release == null ? '' : attr('release', release),
    attr('rca-class', rcaClass),
  ].filter(Boolean).join(' ')
  return `<button type="button" class="mark" data-click data-kind="${escapeHtml(kind)}" data-side="${escapeHtml(side)}" ${extras}>
    <span class="mark-label">${escapeHtml(label)} ${escapeHtml(String(value))}</span>
    <svg class="bar-svg" viewBox="0 0 ${PLOT_W} ${BAR_H}" width="${PLOT_W}" height="${BAR_H}" aria-hidden="true">
      <rect class="mark-${escapeHtml(tone)}" x="0" y="0" width="${width}" height="${BAR_H}" />
    </svg>
  </button>`
}
