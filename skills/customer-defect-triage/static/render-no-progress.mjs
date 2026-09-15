import { formatFreshness } from './format-freshness.mjs'
import { escape } from './render-shell.mjs'
import { formatWhen } from './state.mjs'

const NO_PROGRESS_LABEL = 'No progress ≥14 days'
const EXPLANATION = 'Customer issues not Done whose latest comment is at least 14 days old, or with no comments and created at least 14 days ago.'
const INCOMPLETE_COPY = 'No-progress last-comment evidence is incomplete. Visible tickets are only rows with complete last-comment evidence and are not a complete inventory.'
const REFRESH_COPY = 'No-progress last-comment evidence is unavailable on this snapshot and needs a refresh. Other views remain usable.'

export function isNoProgressActiveView({ filters, triage } = {}) {
  return filters?.view === 'no-progress' || triage?.view === NO_PROGRESS_LABEL
}

export function activeLiveView({ filters, triage } = {}) {
  return isNoProgressActiveView({ filters, triage }) ? 'no-progress' : (filters?.view ?? 'live')
}

function validInstant(value) {
  if (value == null || value === '') return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : value
}

function evaluationAt(evidence, freshness) {
  return validInstant(evidence?.asOf) ?? validInstant(freshness)
}

function issueUpdateHtml(row) {
  const at = row?.lastUpdate?.at ?? ''
  return `<time datetime="${escape(at)}" title="${escape(at)}">${escape(formatWhen(at))}</time>`
}

function staleCommentHtml(dto) {
  const at = dto.lastCommentAt ?? ''
  return `<p class="no-progress-age" data-no-progress-age>No progress: ${escape(dto.ageDays)} days</p>
    <p class="meta">Last comment: <time datetime="${escape(at)}">${escape(formatWhen(at))}</time></p>`
}

function noCommentsHtml(dto) {
  const at = dto.basisAt ?? ''
  return `<p class="no-progress-empty" data-no-progress-empty>No comments yet · Created ${escape(dto.ageDays)} days ago</p>
    <p class="meta"><time datetime="${escape(at)}">${escape(formatWhen(at))}</time></p>`
}

function extraLastUpdate(dto) {
  if (dto?.reason === 'stale-comment') return staleCommentHtml(dto)
  if (dto?.reason === 'no-comments') return noCommentsHtml(dto)
  return ''
}

export function liveRowHtml(row, view) {
  const issueTime = issueUpdateHtml(row)
  if (view !== 'no-progress') return issueTime
  return `${issueTime}${extraLastUpdate(row?.noProgressComment)}`
}

function explanationHtml() {
  return `<p class="no-progress-note" data-no-progress-explanation>${escape(EXPLANATION)}</p>`
}

function evidenceCopy(status, evaluated) {
  if (status === 'incomplete') return `${INCOMPLETE_COPY} ${evaluated}`.trim()
  if (status === 'refresh-needed') return `${REFRESH_COPY} ${evaluated}`.trim()
  return evaluated
}

export function noProgressEvidenceHtml(evidence, freshness) {
  const status = evidence?.status ?? 'refresh-needed'
  const at = evaluationAt(evidence, freshness)
  const evaluated = at ? `Evaluated at ${formatFreshness(at)}.` : ''
  if (status === 'complete' && !evaluated) return ''
  const copy = evidenceCopy(status, evaluated)
  if (!copy) return ''
  return `<p class="no-progress-note" data-no-progress-evidence data-status="${escape(status)}">${escape(copy)}</p>`
}

export function noProgressBannersHtml({ filters, triage } = {}) {
  if (!isNoProgressActiveView({ filters, triage })) return ''
  return `${explanationHtml()}${noProgressEvidenceHtml(triage?.noProgressEvidence, triage?.freshness)}`
}
