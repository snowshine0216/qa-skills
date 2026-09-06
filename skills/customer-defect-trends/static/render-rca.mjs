import { rcaLabel, RCA_MIX_CAPTION } from '../scripts/lib/overlay/rcaLabels.mjs'
import { escapeHtml } from './escape.mjs'
import { formatRate, splitLabels } from './state.mjs'

const countButton = (rcaClass, side, label, value) =>
  `<button type="button" class="count" data-click data-kind="rca" data-rca-class="${escapeHtml(rcaClass)}" data-side="${escapeHtml(side)}">${escapeHtml(label)} ${escapeHtml(String(value))}</button>`

const classButton = (rcaClass) =>
  `<button type="button" class="count" data-click data-kind="rca" data-rca-class="${escapeHtml(rcaClass)}" data-side="all">${escapeHtml(rcaLabel(rcaClass))}</button>`

const rcaRow = (row, split, labels) => {
  const yes = row.splits[split].yes
  const no = row.splits[split].no
  return `<tr>
    <td>${classButton(row.rcaClass)}</td>
    <td>${countButton(row.rcaClass, 'yes', labels.yes, yes)}</td>
    <td>${countButton(row.rcaClass, 'no', labels.no, no)}</td>
    <td class="n">${row.count}</td>
  </tr>`
}

export function renderRca(rca, split) {
  const labels = splitLabels(split)
  return `
    <section class="block" data-rca>
      <h2>RCA class mix</h2>
      <p class="caption">Click a class or count for that bucket list. Drafts fill unlabeled until stamp. ${escapeHtml(RCA_MIX_CAPTION)}</p>
      <p data-rca-unlabeled data-rate="${rca.unlabeledRate}">unlabeled ${formatRate(rca.unlabeledRate)}</p>
      <table class="mix">
        <thead>
          <tr>
            <th>RCA class</th>
            <th>${escapeHtml(labels.yes)}</th>
            <th>${escapeHtml(labels.no)}</th>
            <th>Labeled</th>
          </tr>
        </thead>
        <tbody>
          ${rca.rows.map((row) => rcaRow(row, split, labels)).join('')}
        </tbody>
      </table>
    </section>
  `
}
