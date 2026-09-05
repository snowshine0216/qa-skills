import { markButton } from './charts/bar.mjs'
import { leadMarkButton } from './charts/lead-mark.mjs'
import { escapeHtml } from './escape.mjs'
import { formatRate, releaseLabel, splitLabels } from './state.mjs'

const sideStats = (bucket, split, side) => bucket.splits[split][side]

const volumeMax = (buckets, split) => Math.max(
  1,
  ...buckets.flatMap((bucket) => [
    sideStats(bucket, split, 'yes').volume,
    sideStats(bucket, split, 'no').volume,
  ]),
)

const leadMax = (buckets, split) => Math.max(
  1,
  ...buckets.flatMap((bucket) => [
    sideStats(bucket, split, 'yes').leadTime.p75Days ?? 0,
    sideStats(bucket, split, 'no').leadTime.p75Days ?? 0,
  ]),
)

const regressionMax = (buckets) => Math.max(
  1,
  ...buckets.flatMap((bucket) => [
    bucket.splits.escalated.yes.regression.count,
    bucket.splits.escalated.no.regression.count,
  ]),
)

const volumeRow = (bucket, split, labels, max) => {
  const name = releaseLabel(bucket.name)
  return `
    <div class="chart-row">
      <div class="name">${escapeHtml(name)}</div>
      <div class="pair">
        ${markButton({
          kind: 'volume', side: 'yes', label: labels.yes, value: sideStats(bucket, split, 'yes').volume,
          max, tone: 'yes', release: bucket.name,
        })}
        ${markButton({
          kind: 'volume', side: 'no', label: labels.no, value: sideStats(bucket, split, 'no').volume,
          max, tone: 'no', release: bucket.name,
        })}
      </div>
      <div class="n">${bucket.volume}</div>
    </div>
  `
}

const leadRow = (bucket, split, labels, max) => `
  <div class="chart-row">
    <div class="name">${escapeHtml(releaseLabel(bucket.name))}</div>
    <div class="pair">
      ${leadMarkButton({
        side: 'yes', label: labels.yes, stats: sideStats(bucket, split, 'yes').leadTime,
        max, release: bucket.name,
      })}
      ${leadMarkButton({
        side: 'no', label: labels.no, stats: sideStats(bucket, split, 'no').leadTime,
        max, release: bucket.name,
      })}
    </div>
  </div>
`

const regressionRow = (bucket, max) => {
  const labels = splitLabels('escalated')
  return `
    <div class="chart-row">
      <div class="name">${escapeHtml(releaseLabel(bucket.name))}</div>
      <div class="pair">
        ${markButton({
          kind: 'regression', side: 'yes', label: labels.yes,
          value: bucket.splits.escalated.yes.regression.count, max, tone: 'yes', release: bucket.name,
        })}
        ${markButton({
          kind: 'regression', side: 'no', label: labels.no,
          value: bucket.splits.escalated.no.regression.count, max, tone: 'no', release: bucket.name,
        })}
      </div>
      <div class="n">${bucket.regression.count} · ${formatRate(bucket.regression.rate)}</div>
    </div>
  `
}

const volumeChart = (buckets, split) => `
  <div data-chart="volume">
    <h3>Volume</h3>
    ${buckets.map((bucket) => volumeRow(bucket, split, splitLabels(split), volumeMax(buckets, split))).join('')}
  </div>
`

const leadChart = (buckets, split) => `
  <div data-chart="leadTime">
    <h3>Fix lead time</h3>
    ${buckets.map((bucket) => leadRow(bucket, split, splitLabels(split), leadMax(buckets, split))).join('')}
  </div>
`

const regressionChart = (buckets) => `
  <div data-chart="regression">
    <h3>Regression</h3>
    ${buckets.map((bucket) => regressionRow(bucket, regressionMax(buckets))).join('')}
  </div>
`

export function renderRelease(series, title, pack, split, caption) {
  return `
    <section class="block" data-release-series="${escapeHtml(series)}">
      <h2>${escapeHtml(title)}</h2>
      <p class="caption">${escapeHtml(caption)}</p>
      <div class="release-grid">
        ${volumeChart(pack.buckets, split)}
        ${leadChart(pack.buckets, split)}
        ${regressionChart(pack.buckets)}
      </div>
    </section>
  `
}
