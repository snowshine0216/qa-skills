import { escapeHtml } from '../escape.mjs'
import { NODE_LABELS } from './node.mjs'

const listed = (value) => (Array.isArray(value) ? value : [])
const first = (value) => listed(value)[0] ?? null
const text = (value) => (value == null ? '—' : String(value))

function assertionText(evidence) {
  const assertion = first(evidence.assertions)
  return assertion?.assertionId ?? assertion?.assertionRef ?? assertion?.checkId ?? '—'
}

function limitationOf(packet) {
  return listed(packet.limitations)[0]
    ?? (packet.nodes ?? []).find((row) => row.id === 'tests')
    ?? {}
}

export function renderCaseTestDetail({ packet = null } = {}) {
  if (packet == null) return ''
  const evidence = packet.testEvidence ?? {}
  const attempt = first(evidence.attempts)
  const later = first(evidence.laterEvidence)
  const limitation = limitationOf(packet)
  const plan = first(evidence.plans)
  return `
    <aside class="drawer" data-investigation-detail data-test-detail data-node-detail="tests">
      <button type="button" class="close" data-node-close aria-label="Close case detail">×</button>
      <p class="eyebrow">APPLICABLE TESTS</p>
      <h2>${escapeHtml(packet.caseKey)} · ${escapeHtml(NODE_LABELS.tests)}</h2>
      <p>Historical evidence is retained as originally dated; later runs are not historical coverage.</p>
      <dl>
        <dt>Plan</dt>
        <dd>${escapeHtml(text(plan?.identity?.id ?? plan?.identity?.version))} · ${escapeHtml(text(plan?.versionAvailableAt))}</dd>
        <dt>Historical assertion</dt>
        <dd data-historical-assertion>${escapeHtml(assertionText(evidence))}</dd>
        <dt>Original attempt</dt>
        <dd data-original-attempt>${escapeHtml(text(attempt?.checkId))} · ${escapeHtml(text(attempt?.result))} · ${escapeHtml(text(attempt?.finishedAt))}</dd>
        <dt>Product / applicability</dt>
        <dd>${escapeHtml(text(attempt?.applicability?.status))} · ${escapeHtml(text(attempt?.applicability?.reason))}</dd>
        <dt>Later evidence</dt>
        <dd data-later-evidence>${escapeHtml(text(later?.id))} · ${escapeHtml(text(later?.product?.version))} · ${escapeHtml(text(later?.finishedAt))}</dd>
        <dt>Unavailable reason</dt>
        <dd data-unavailable-reason>${escapeHtml(text(limitation.reason ?? limitation.message ?? limitation.code))}</dd>
        <dt>Next lookup</dt>
        <dd data-next-lookup>${escapeHtml(text(limitation.nextAction))}</dd>
      </dl>
      <button type="button" class="detail-button" data-open-test-matrix>Open test matrix</button>
    </aside>`
}
