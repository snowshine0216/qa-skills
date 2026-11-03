import { projectAttributionRange } from '../quality/attribution-range.mjs'
import { projectCandidateRange } from '../quality/projection.mjs'
import { projectFeatureRange } from '../feature-execution/projection.mjs'
import { projectRcaRange } from '../rca/projection.mjs'
import { projectPrRange } from '../pr-measures/project.mjs'
import { projectScriptRange } from '../script-outcomes/project.mjs'
import { calendarRtt } from './rtt.mjs'
import { sourceQualification } from './source-qualification.mjs'
import { targetSegments } from '../targets/projection.mjs'

const supported = {
  id: 'rtt', name: 'RTT verification', metricId: 'rtt-outcomes',
  metric: 'Latest verification per issue in the selected range', unit: 'qualifying issues in selected range', status: 'supported',
}

export function projectCalendar({ records, sources, targets = [], range, now = null, featureRead = null, attributionRead = null }) {
  const { projection, days, untimed, span } = calendarRtt({ records, sources, range })
  const script = projectScriptRange({ records, sources, range }), pr = projectPrRange({ records, sources, range })
  const rca = projectRcaRange({ records, sources, range, now })
  const attribution = projectAttributionRange({ sources, range, now, sourceRead: attributionRead })
  const quality = projectCandidateRange({ records, sources, range, featureRead })
  const feature = projectFeatureRange({ records, sources, range, featureRead })
  const targetGroups = [...new Map(targets.map(target => [`${target.metricId}:${target.unit}`, target])).values()]
    .flatMap(target => targetSegments(range, targets, { metricId: target.metricId, unit: target.unit })
      .map(segment => ({ ...segment, metricId: target.metricId, unit: target.unit })))
  return {
    schema: 'qa-progress-calendar-query/v1',
    range,
    mode: days.length === 1 ? 'single-day' : 'multi-day',
    areas: [supported, { id: 'script-fix', name: 'Script outcomes', unit: 'job/build/TC outcomes', metricId: 'script-outcomes', status: 'supported' }, { id: 'rca', name: 'RCA', unit: 'recorded stage events', status: 'supported', metricId: 'rca-stages' }, { id: 'feature-testing', name: 'Feature testing', unit: 'handled TCs / execution runs', metricId: 'feature-execution', status: 'supported' }],
    span: { rtt: span },
    rtt: projection,
    pr, script, rca, feature, quality, attribution,
    targetRecords: targets, targets: targetGroups,
    days: days.map((day, index) => ({ ...day, script: script.days[index], pr: pr.days[index], rca: rca.days[index], feature: feature.days[index], quality: quality.days[index], attribution: attribution.days[index] })),
    untimed: [...untimed, ...script.untimed],
    sources: sources.map(source => ({ ...source, qualification: sourceQualification(source) })),
  }
}
