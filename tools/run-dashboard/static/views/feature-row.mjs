import { loud } from '../core/api.mjs'
import { dot, el, tag } from '../core/dom.mjs'
import { statusTone } from '../core/status.mjs'
import { annotationTag } from './annotations-digest.mjs'
import { trialBadges } from './run-banners.mjs'

export function featureRow(ctx, feature, onOpen) {
  const statuses = {}
  for (const run of feature.runs) statuses[run.status] = (statuses[run.status] || 0) + 1
  const failed = feature.runs.filter((run) => run.gate_verdict === 'fail').length
  // The population shown is the feature's WHOLE population, not the filtered
  // subset's: it is an eligibility fact about the feature, and recomputing it
  // per filter would make a metrics claim vary with a search box.
  return el(ctx, 'tr', { cls: 'clickable', on: { click: loud(ctx, () => onOpen(feature.feature)) } }, [
    el(ctx, 'td', {}, [dot(ctx, feature.needs_attention ? 'bad' : 'ok')]),
    el(ctx, 'td', { cls: 'key', text: feature.feature }),
    el(ctx, 'td', {}, [el(ctx, 'div', { cls: 'skill-badges' }, feature.skills.map((track) => el(ctx, 'span', {
      cls: 'skill-badge',
      title: track.run_count + ' run' + (track.run_count === 1 ? '' : 's'),
      text: track.skill + ' ×' + track.run_count,
    })).concat(feature.runs.some(run => run.source_kind === 'plan-quality-trial')
      ? trialBadges(ctx, feature.runs.find(run => run.source_kind === 'plan-quality-trial')).slice(0, 2)
      : []))]),
    el(ctx, 'td', { cls: 'num', text: feature.matched_runs === feature.run_count ? feature.run_count : feature.matched_runs + ' / ' + feature.run_count }),
    el(ctx, 'td', { cls: 'num' }, [el(ctx, 'span', {
      cls: feature.population === 0 ? 'fainter' : '',
      text: feature.population + ' / ' + feature.run_count,
    })]),
    el(ctx, 'td', {}, Object.entries(statuses).map((entry) => tag(ctx, entry[1] + ' ' + entry[0], statusTone(ctx, entry[0])))),
    el(ctx, 'td', {}, [annotationTag(ctx, feature.annotations) || el(ctx, 'span', { cls: 'fainter', text: '—' })]),
    el(ctx, 'td', {}, failed > 0 ? [tag(ctx, failed + ' gate fail', 'red')] : [el(ctx, 'span', { cls: 'fainter', text: '—' })]),
  ])
}
