import { projectAttributionRange } from '../quality/attribution-range.mjs'
import { projectCandidateRange } from '../quality/projection.mjs'
import { projectFeatureRange } from '../feature-execution/projection.mjs'
import { projectRcaRange } from '../rca/projection.mjs'
import { projectPrRange } from '../pr-measures/project.mjs'
import { projectScriptRange } from '../script-outcomes/project.mjs'
import { calendarRtt } from './rtt.mjs'
import { sourceQualification } from './source-qualification.mjs'
import { targetSegments } from '../targets/projection.mjs'
import { declaredAreas, declaredTargetUnit } from './declared-metrics.mjs'
import { staleCorrections } from '../queue/corrections.mjs'

export function projectCalendar({ records, sources, targets = [], prConfirmations = [], range, now = null, featureRead = null, attributionRead = null }) {
  const { projection, days, untimed, span } = calendarRtt({ records, sources, range })
  const script = projectScriptRange({ records, sources, range }), pr = projectPrRange({ records, sources, range, prConfirmations })
  const rca = projectRcaRange({ records, sources, range, now })
  const attribution = projectAttributionRange({ sources, range, now, sourceRead: attributionRead })
  const quality = projectCandidateRange({ records, sources, range, featureRead })
  const feature = projectFeatureRange({ records, sources, range, featureRead })
  const targetGroups = [...new Set(targets.map(target => target.metricId))].flatMap(metricId =>
    targetSegments(range, targets, { metricId }).map(segment => ({
      ...segment, metricId, unit: segment.unit ?? declaredTargetUnit(metricId) })))
  return {
    schema: 'qa-progress-calendar-query/v1',
    range,
    mode: days.length === 1 ? 'single-day' : 'multi-day',
    areas: [...declaredAreas],
    span: { rtt: span },
    rtt: projection,
    pr, script, rca, feature, quality, attribution,
    targetRecords: targets, targets: targetGroups,
    days: days.map((day, index) => ({ ...day, script: script.days[index], pr: pr.days[index], rca: rca.days[index], feature: feature.days[index], quality: quality.days[index], attribution: attribution.days[index] })),
    untimed: [...untimed, ...script.untimed],
    corrections: staleCorrections(records),
    sources: sources.map(source => ({ ...source, qualification: sourceQualification(source) })),
  }
}
