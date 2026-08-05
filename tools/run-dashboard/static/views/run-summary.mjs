import { el, tag } from '../core/dom.mjs'
import { violationScope } from './run-record.mjs'

export function completenessCard(ctx, completeness) {
  const failed = completeness.verdict === 'fail'
  const byType = {}
  for (const violation of completeness.violations) byType[violation.type] = (byType[violation.type] || 0) + 1

  return el(ctx, 'div', { cls: 'card', style: 'margin-top:16px' }, [
    el(ctx, 'div', { cls: 'card-hd' }, [
      el(ctx, 'h3', { text: 'Completeness gate' }), el(ctx, 'span', { cls: 'spacer' }),
      tag(ctx, completeness.verdict + ' · ' + completeness.violations.length + ' violation' + (completeness.violations.length === 1 ? '' : 's'), failed ? 'red' : 'green'),
    ]),
    el(ctx, 'div', { cls: 'card-bd' }, [
      completeness.violations.length === 0
        ? el(ctx, 'p', { cls: 'none', text: completeness.evaluated ? 'no violations' : 'not yet evaluated' })
        : el(ctx, 'dl', { cls: 'kv' }, Object.entries(byType).flatMap((entry) => [
          el(ctx, 'dt', { text: entry[0].replace(/_/g, ' ') }),
          el(ctx, 'dd', {}, [tag(ctx, entry[1] + '×', 'red'), ' ', el(ctx, 'span', {
            cls: 'muted',
            // The instrumentation-health violations carry no stage — they are
            // facts about the run's record, not about a phase — so the stage
            // list is empty and "on " alone was left dangling. Say which claim
            // it is instead of trailing off.
            text: violationScope(ctx, completeness.violations, entry[0]),
          })]),
        ])),
    ]),
  ])
}

export function metricsCard(ctx, metrics, headline) {
  const body = el(ctx, 'tbody')
  for (const metric of metrics) {
    body.appendChild(el(ctx, 'tr', {}, [
      el(ctx, 'td', { cls: 'muted', text: metric.id }),
      el(ctx, 'td', { cls: 'num' }, [metric.measurable
        ? el(ctx, 'span', { text: typeof metric.value === 'object' && metric.value !== null ? JSON.stringify(metric.value) : String(metric.value) })
        : el(ctx, 'span', { cls: 'fainter', title: metric.reason || '', text: 'unmeasurable' })]),
    ]))
  }
  return el(ctx, 'div', { cls: 'card', style: 'margin-top:16px' }, [
    el(ctx, 'div', { cls: 'card-hd' }, [
      el(ctx, 'h3', { text: 'Metrics' }), el(ctx, 'span', { cls: 'spacer' }),
      tag(ctx, headline.metrics_total + ' metrics · ' + headline.metrics_unmeasurable + ' unmeasurable',
        headline.metrics_unmeasurable === 0 ? 'green' : 'amber'),
    ]),
    el(ctx, 'div', { cls: 'card-bd', style: 'max-height:420px;overflow:auto' }, [
      el(ctx, 'table', { cls: 'bounded-table metrics-table' }, [
        el(ctx, 'colgroup', {}, [
          el(ctx, 'col', { cls: 'col-metric' }),
          el(ctx, 'col', { cls: 'col-value' }),
        ]),
        body,
      ]),
    ]),
  ])
}
