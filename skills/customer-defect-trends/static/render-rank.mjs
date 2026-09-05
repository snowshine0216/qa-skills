import { markButton } from './charts/bar.mjs'
import { escapeHtml } from './escape.mjs'
import { splitLabels } from './state.mjs'

const sidesOf = (bar, split) => bar.splits[split]

const maxOf = (rows, split) => Math.max(
  1,
  ...rows.flatMap((bar) => [sidesOf(bar, split).yes, sidesOf(bar, split).no]),
)

const barName = (bar) => bar.label ?? bar.slug

const rankCaption = (ranking) => (
  ranking.reason === 'index-missing'
    ? (ranking.hint ?? ranking.caption)
    : ranking.caption
)

const rankRow = (overlay, bar, split, labels, max) => {
  const sides = sidesOf(bar, split)
  return `
    <div class="chart-row">
      <div class="name">${escapeHtml(barName(bar))}</div>
      <div class="pair">
        ${markButton({
          kind: 'rank', side: 'yes', label: labels.yes, value: sides.yes, max, tone: 'yes',
          overlay, slug: bar.slug,
        })}
        ${markButton({
          kind: 'rank', side: 'no', label: labels.no, value: sides.no, max, tone: 'no',
          overlay, slug: bar.slug,
        })}
      </div>
      <div class="n">${bar.count}</div>
    </div>
  `
}

const moreButton = (overlay, ranking, expanded) => {
  if (!ranking.remainderCount) return ''
  const label = expanded ? 'Show top 15' : `${ranking.remainderCount} more`
  return `<button type="button" class="more" data-expand="${escapeHtml(overlay)}">${escapeHtml(label)}</button>`
}

export function renderRank(overlay, title, ranking, state) {
  const labels = splitLabels(state.split)
  const rows = state.expanded[overlay] ? [...ranking.bars, ...ranking.more] : ranking.bars
  const max = maxOf(rows, state.split)
  return `
    <section class="block" data-rank="${escapeHtml(overlay)}">
      <h2>${escapeHtml(title)} ranking</h2>
      <p class="caption">${escapeHtml(rankCaption(ranking))}</p>
      ${rows.map((bar) => rankRow(overlay, bar, state.split, labels, max)).join('')}
      ${moreButton(overlay, ranking, state.expanded[overlay])}
    </section>
  `
}
