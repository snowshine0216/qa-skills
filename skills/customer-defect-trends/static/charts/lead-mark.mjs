import { escapeHtml } from '../escape.mjs'
import { formatDays } from '../state.mjs'
import { BAR_H, PLOT_W, scale } from './bar.mjs'

export function leadMarkButton({ side, type, label, stats, max, release, tone = 'yes' }) {
  const empty = !stats?.nDone || stats.medianDays == null || stats.p75Days == null
  if (empty) {
    return `<div class="lead-gap">
      <span class="mark-label">${escapeHtml(label)}</span>
      <span>n=0 Done</span>
    </div>`
  }
  const xP75 = scale(stats.p75Days, max)
  const xMed = Math.min(PLOT_W - 2, scale(stats.medianDays, max))
  const identity = type == null
    ? `data-side="${escapeHtml(side)}"`
    : `data-type="${escapeHtml(type)}"`
  return `<button type="button" class="mark lead-mark" data-click data-kind="leadTime" data-release="${escapeHtml(release)}" ${identity}>
    <span class="mark-label">${escapeHtml(label)}</span>
    <svg class="lead-svg" viewBox="0 0 ${PLOT_W} 16" width="${PLOT_W}" height="16" preserveAspectRatio="none" aria-hidden="true">
      <rect class="lead-track" x="0" y="6" width="${PLOT_W}" height="4" />
      <rect class="lead-range mark-${escapeHtml(tone)}" x="0" y="4" width="${xP75}" height="${BAR_H}" />
      <rect class="lead-tick" x="${xMed}" y="1" width="2" height="14" />
    </svg>
    <span class="lead-nums">${formatDays(stats.medianDays)} / ${formatDays(stats.p75Days)}</span>
  </button>`
}
