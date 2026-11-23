// "Was this IMAGE failure only a baseline change?" cards (SPEC-areview-metric-fixes ask 3). Pure.
// One card per TC covering every automation-review IMAGE first call that areview.image-precision
// still has pending, asked at once (no day wait). Suspended calls are left out of the metric, so they
// are not asked. The answer is facts.imageVerdict on each call: 'baseline' (only a baseline change,
// the call was right) or 'not-baseline'. It is not the product verdict (which productEvidence reads),
// so a "more than a baseline change" answer moves no product metric. An answered call drops out.
import { imageCallUnits } from '../metrics/classPrecision.mjs'

export const IMAGE_KIND = 'image-call'

const byTc = (rows) => rows.reduce((m, r) => new Map(m).set(r.facts.tc, [...(m.get(r.facts.tc) ?? []), r]), new Map())

const card = (tc, calls) => {
  const sorted = [...calls].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const last = sorted.at(-1)
  return {
    kind: IMAGE_KIND, rowId: last.id, rowIds: sorted.map((r) => r.id), group: last.date, title: tc,
    question: 'Was this IMAGE failure only a baseline change?',
    detail: `Called IMAGE on ${sorted.map((r) => r.date).join(', ')} · ${last.job ?? '—'} · ${last.view ?? 'no view'} · no hand verdict that settles it and no baseline update yet`,
    answers: [{ id: 'baseline', label: 'Only a baseline change' }, { id: 'not-baseline', label: 'More than a baseline change' }],
  }
}

export const imageItems = (rows) => {
  const pending = imageCallUnits(rows).filter((u) => u.hit === null).map((u) => u.row)
  return [...byTc(pending)].map(([tc, calls]) => card(tc, calls))
    .sort((a, b) => b.group.localeCompare(a.group) || a.title.localeCompare(b.title))
}

export const IMAGE_ANSWERS = Object.freeze({
  [IMAGE_KIND]: { baseline: () => [{ field: 'facts.imageVerdict', to: 'baseline' }], 'not-baseline': () => [{ field: 'facts.imageVerdict', to: 'not-baseline' }] },
})
