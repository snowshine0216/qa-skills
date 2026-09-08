import { escapeHtml } from './escape.mjs'
import { hideRcaProposal } from './overlay-state.mjs'

const TESTING_GAP_COPY = Object.freeze({
  'exact-test-not-run': 'Exact test not run — not coverage absence',
  'missed-test': 'Missed existing test (coverage absence)',
  'no-test': 'No coverage (coverage absence)',
  'assertion-unknown': 'Assertion adequacy unknown',
})

const FIELDS = Object.freeze(['deliverySurface', 'capability', 'rca'])

const subtypeOf = (item) => item?.evidence?.testingGapSubtype ?? item?.assessment?.testingGapSubtype

export function renderTestingGap(item) {
  const subtype = subtypeOf(item)
  if (!TESTING_GAP_COPY[subtype]) return ''
  return `<p data-testing-gap data-subtype="${escapeHtml(subtype)}">${escapeHtml(TESTING_GAP_COPY[subtype])}</p>`
}

export function renderEvidenceStatus(item) {
  const raw = item?.evidence?.status
  if (!raw) return ''
  const status = raw === 'no-test' ? 'unknown' : raw
  return `<p data-evidence-status="${escapeHtml(status)}">${escapeHtml(status)}</p>`
}

const packetField = (attr, value, label) => {
  if (value == null || value === '') return ''
  return `<p data-${attr}="${escapeHtml(String(value))}">${escapeHtml(label)} ${escapeHtml(String(value))}</p>`
}

const packetFields = (evidence = {}) => [
  packetField('failed-gate', evidence.failedGate, 'Failed gate'),
  packetField('source-version', evidence.sourceVersion, 'Source version'),
  packetField('tested-identity', evidence.testedIdentity, 'Tested identity'),
  packetField('delivered-identity', evidence.deliveredIdentity, 'Delivered identity'),
  packetField('next-action', evidence.nextAction, 'Next action'),
].join('')

export function renderEvidencePacket(item) {
  if (!item?.evidence && !item?.assessment) return ''
  const evidence = item?.evidence ?? {}
  const planned = evidence.plannedStatus
  const executed = evidence.executedStatus
  return `
    <section class="evidence-card" data-evidence>
      <h2>Evidence packet</h2>
      ${renderTestingGap(item)}
      ${renderEvidenceStatus(item)}
      ${planned ? `<p data-planned-status>Planned ${escapeHtml(planned)}</p>` : ''}
      ${executed ? `<p data-executed-status>Executed ${escapeHtml(executed)}</p>` : ''}
      ${packetFields(evidence)}
    </section>
  `
}

const conflictRows = (decision) => FIELDS
  .filter((field) => decision?.[field]?.state === 'conflicted' && decision[field].conflict)
  .map((field) => ({ field, ...decision[field].conflict }))

const displayValue = (value) => (Array.isArray(value) ? value.join(', ') : String(value ?? '—'))

export function renderConflictPanel(item) {
  const rows = conflictRows(item?.decision)
  if (rows.length === 0) return ''
  return `
    <section class="conflict-card" data-conflict>
      <h2>Conflict</h2>
      ${rows.map((row) => `
        <p data-conflict-field="${escapeHtml(row.field)}"
           data-prior="${escapeHtml(displayValue(row.prior))}"
           data-candidate="${escapeHtml(displayValue(row.candidate))}"
           data-evidence-changed="${row.evidenceChanged === true ? 'true' : 'false'}">
          prior ${escapeHtml(displayValue(row.prior))};
          candidate ${escapeHtml(displayValue(row.candidate))};
          evidenceChanged ${row.evidenceChanged === true ? 'true' : 'false'}
        </p>
      `).join('')}
    </section>
  `
}

export function renderFieldReview(field) {
  return `
    <div class="field-review" data-field-review="${escapeHtml(field)}">
      <button type="button" data-review-outcome="accept">Accept</button>
      <button type="button" data-review-outcome="correct">Correct</button>
      <button type="button" data-review-outcome="unresolved">Unresolved</button>
    </div>
  `
}

export function renderBlindAudit(state) {
  if (!hideRcaProposal(state)) return ''
  return `
    <section class="blind-card" data-blind-audit>
      <h2>Blind audit</h2>
      <p class="lede">Record a judgment from the source evidence before the proposed RCA is shown.</p>
      <label>Blind judgment
        <textarea data-field="blindJudgment" name="blindJudgment" rows="3"></textarea>
      </label>
      <button type="button" data-blind-submit>Record judgment</button>
    </section>
  `
}

export function renderConfidence(state) {
  if (hideRcaProposal(state)) return ''
  const score = state?.item?.evidence?.provisionalScore
  if (score == null) return ''
  return `<p data-confidence>provisionalScore ${escapeHtml(String(score))}</p>`
}

export function renderRefreshBanner(refreshStatus, fullRefreshComplete) {
  const awaiting = refreshStatus === 'awaiting_assessment'
  const paused = awaiting || (refreshStatus != null && fullRefreshComplete === false)
  if (!paused) return ''
  const status = awaiting ? 'awaiting_assessment' : 'paused'
  const copy = awaiting
    ? 'Paused refresh: awaiting assessment; full refresh incomplete.'
    : 'Paused refresh: full refresh incomplete.'
  return `<p class="refresh-banner" data-refresh-status="${escapeHtml(status)}">${escapeHtml(copy)}</p>`
}
