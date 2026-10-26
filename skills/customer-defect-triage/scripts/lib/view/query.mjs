import { needsSchedulingAttention } from './scheduling.mjs'
import {
  PROCESSING_ALL, PROCESSING_LIVE, PROCESSING_NONE, PROCESSING_PROCESSED,
  PROCESSING_UNRESOLVED, PROCESSING_UNSEEN, TIMEZONE,
} from './constants.mjs'
import { categoryOf, isLiveRow, recentStateOf } from './assignment.mjs'
import { latestCommentOf } from './comment.mjs'
import { processingKind, processorsOf } from './processed.mjs'

const PRIORITY_RANK = Object.freeze({
  highest: 5, blocker: 5, high: 4, critical: 4, medium: 3, major: 3,
  low: 2, minor: 2, lowest: 1, trivial: 1,
})

const named = (value) => (value && typeof value === 'object' ? value.name ?? value.key : value) ?? ''

export const priorityRank = (row) => PRIORITY_RANK[String(named(row?.priority)).toLowerCase()] ?? 0

export const projectKey = (row) => {
  const value = row?.project
  if (value && typeof value === 'object') return value.key ?? value.name ?? ''
  return named(value)
}

const updatedAt = (row) => row?.updatedAt ?? row?.lastUpdate?.at ?? row?.lastMeaningfulProgressAt ?? ''

const shanghaiCalendarDate = (value) => {
  if (value == null || value === '') return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

const matchesUpdated = (row, updated) =>
  !updated || shanghaiCalendarDate(updatedAt(row)) === updated

const qeMatchRank = (row, qe) => {
  if (row?.proposedQePOC?.accountId === qe) return 3
  if (row?.currentAssignee?.accountId === qe) return 2
  if (processorsOf(row).some((item) => item.accountId === qe)) return 1
  return 0
}

const compareDefault = (left, right) =>
  Number(needsSchedulingAttention(right)) - Number(needsSchedulingAttention(left))
  || String(updatedAt(right)).localeCompare(String(updatedAt(left)))
  || priorityRank(right) - priorityRank(left)
  || String(left.issueKey ?? '').localeCompare(String(right.issueKey ?? ''))

const compareQe = (left, right, qe) =>
  qeMatchRank(right, qe) - qeMatchRank(left, qe)
  || String(updatedAt(right)).localeCompare(String(updatedAt(left)))
  || priorityRank(right) - priorityRank(left)
  || String(left.issueKey ?? '').localeCompare(String(right.issueKey ?? ''))

export const sortRows = (rows, filters = {}) => [...rows].toSorted((left, right) =>
  filters.qe ? compareQe(left, right, filters.qe) : compareDefault(left, right))

const haystack = (row) => [
  row.issueKey, row.company, row.summary,
  row.currentAssignee?.displayName, row.currentAssignee?.accountId,
  latestCommentOf(row).excerpt,
].map((value) => String(value ?? '').toLowerCase()).join(' ')

const matchesQuery = (row, q) => String(q ?? '').toLowerCase().trim().split(/\s+/)
  .filter(Boolean).every((token) => haystack(row).includes(token))

const processingScope = (row, processing) => {
  if (!processing || processing === PROCESSING_ALL) return true
  if (processing === PROCESSING_LIVE) return isLiveRow(row)
  if (processing === PROCESSING_PROCESSED) return processingKind(row) === 'processed'
  if (processing === PROCESSING_NONE) return processingKind(row) === 'none'
  if (processing === PROCESSING_UNRESOLVED) return processingKind(row) === 'unresolved'
  if (processing === PROCESSING_UNSEEN) return needsSchedulingAttention(row)
  return true
}

const matchesStatus = (row, status) => {
  if (!status) return true
  const name = named(row.status)
  const recent = recentStateOf(row)
  return name === status || recent === status || (status === 'Recently assigned' && String(recent ?? '').includes('Recently human'))
}

const matchesQe = (row, qe) => !qe || qeMatchRank(row, qe) > 0

export const filterRows = (rows, filters = {}) => (rows ?? []).filter((row) =>
  processingScope(row, filters.processing)
  && matchesQuery(row, filters.q)
  && (!filters.project || projectKey(row) === filters.project)
  && (!filters.priority || named(row.priority) === filters.priority)
  && matchesStatus(row, filters.status)
  && (!filters.category || categoryOf(row) === filters.category)
  && matchesUpdated(row, filters.updated)
  && matchesQe(row, filters.qe))

export const parseTriageQuery = (params) => Object.freeze({
  q: params.get('q') || undefined,
  project: params.get('project') || undefined,
  priority: params.get('priority') || undefined,
  status: params.get('status') || undefined,
  updated: params.get('updated') || undefined,
  category: params.get('category') || undefined,
  processing: params.get('processing') || PROCESSING_ALL,
  view: params.get('view') || undefined,
  qe: params.get('qe') || undefined,
  responsibleQe: params.get('responsibleQe') || undefined,
  groupBy: params.get('groupBy') === 'processor' ? 'processor' : 'assignee',
  processorQe: params.get('processorQe') || undefined,
  snapshot: params.get('snapshot') || undefined,
  page: params.get('page') || undefined,
})
