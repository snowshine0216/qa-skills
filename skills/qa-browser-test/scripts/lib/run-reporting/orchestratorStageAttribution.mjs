// Pure: map orchestrator sidecar labels and unit children onto parent stage reports.
import { collectedUsageReport } from '../../../../../lib/cost-tracker/usageParsers.mjs'
import { emptyTokens } from '../../../../../lib/cost-tracker/usageRow.mjs'
import { totalsFromUsageJson } from './usageRecord.mjs'
import { usageReportFromSidecar } from './costSnapshot.mjs'

const NON_LLM_PARENT_STAGES = Object.freeze(['init', 'user_plan_approval', 'knowledge_save'])
const EXACT_LABEL_PARENTS = Object.freeze({
  'dep-classifier': 'dependency_classification',
  'final-report': 'final_report',
})
const LABEL_PREFIX_PARENTS = Object.freeze([
  ['test-plan-shard-', 'test_plan'],
  ['test-plan-review-', 'review'],
])
const CHILD_PREFIX_PARENTS = Object.freeze([
  ['execution::', 'execution'],
  ['object::', 'object_creation'],
])

function parentForPrefixedName(value, prefixes) {
  if (typeof value !== 'string') return null
  const match = prefixes.find(([prefix]) => value.startsWith(prefix) && value.length > prefix.length)
  return match ? match[1] : null
}

function parentStageForLabel(label) {
  if (typeof label !== 'string' || label.length === 0) return null
  return EXACT_LABEL_PARENTS[label] ?? parentForPrefixedName(label, LABEL_PREFIX_PARENTS)
}

function parentStageForChildStage(stage) {
  return parentForPrefixedName(stage, CHILD_PREFIX_PARENTS)
}

function addTokenBags(left, right) {
  return {
    input: (left.input || 0) + (right.input || 0),
    output: (left.output || 0) + (right.output || 0),
    cache_read: (left.cache_read || 0) + (right.cache_read || 0),
    cache_creation: (left.cache_creation || 0) + (right.cache_creation || 0),
  }
}

function combinedSource(reports) {
  const unique = [...new Set(
    reports
      .map((report) => report.source)
      .filter((source) => typeof source === 'string' && source.length > 0),
  )]
  if (unique.length === 1) return unique[0]
  if (unique.length > 1) return 'mixed'
  return 'usage.json'
}

function sumUsageReports({ stage, reports }) {
  if (!Array.isArray(reports) || reports.length === 0) return null
  return collectedUsageReport({
    stage,
    attempt: 1,
    tokens: reports.reduce((acc, report) => addTokenBags(acc, report.tokens || emptyTokens()), emptyTokens()),
    source: combinedSource(reports),
  })
}

function appendByKey(groups, key, value) {
  return { ...groups, [key]: [...(groups[key] || []), value] }
}

function groupedSums(groups) {
  return Object.entries(groups).flatMap(([stage, reports]) => {
    const summed = sumUsageReports({ stage, reports })
    return summed ? [summed] : []
  })
}

function parentReportFromSidecar({ stage, usage }) {
  const extracted = usageReportFromSidecar({ kind: 'scenario', unitId: stage, usage })
  if (!extracted) return null
  const totals = totalsFromUsageJson(usage)
  return collectedUsageReport({
    stage,
    attempt: 1,
    tokens: extracted.tokens,
    source: extracted.source || totals.tokens_source,
  })
}

function reportsFromSidecars(sidecarRecords) {
  return groupedSums(sidecarRecords.reduce((acc, record) => {
    const stage = parentStageForLabel(record?.label)
    const parent = stage ? parentReportFromSidecar({ stage, usage: record.usage }) : null
    return parent ? appendByKey(acc, stage, parent) : acc
  }, {}))
}

function reportsFromChildren(childReports) {
  return groupedSums(childReports.reduce((acc, report) => {
    const stage = parentStageForChildStage(report?.stage)
    return stage ? appendByKey(acc, stage, report) : acc
  }, {}))
}

export function orchestratorUsageReportsForStages({ sidecarRecords = [], childReports = [] } = {}) {
  return [
    ...reportsFromSidecars(Array.isArray(sidecarRecords) ? sidecarRecords : []),
    ...reportsFromChildren(Array.isArray(childReports) ? childReports : []),
  ]
}

export function nonLlmStageMarkers({ events = [] } = {}) {
  const present = new Set(
    (Array.isArray(events) ? events : [])
      .filter((event) => event?.kind === 'start' || event?.kind === 'end')
      .map((event) => event.stage),
  )
  return NON_LLM_PARENT_STAGES
    .filter((stage) => present.has(stage))
    .map((stage) => collectedUsageReport({
      stage,
      attempt: 1,
      source: 'n/a',
      tokens: emptyTokens(),
    }))
}
