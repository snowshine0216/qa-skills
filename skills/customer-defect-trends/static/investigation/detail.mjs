import { escapeHtml } from '../escape.mjs'
import { NODE_LABELS } from './node.mjs'
import { renderCaseTestDetail } from './test-detail.mjs'

const evidenceOf = (packet, id) => (packet?.evidence ?? []).find((row) => row.id === id)

function relationRows(packet, nodeId) {
  return (packet?.edges ?? []).filter((edge) => edge.from === nodeId || edge.to === nodeId)
}

function evidenceItem(evidence, relations) {
  if (evidence == null) return ''
  const relation = relations.find((edge) => (edge.evidenceIds ?? []).includes(evidence.id))
  return `
    <li data-evidence-id="${escapeHtml(evidence.id)}">
      <p>Locator: ${escapeHtml(evidence.locator ?? 'withheld')}</p>
      <p>Digest: ${escapeHtml(evidence.digest ?? evidence.revision ?? '—')}</p>
      <p>Role: ${escapeHtml(evidence.role ?? '—')}</p>
      <p>Relation: ${escapeHtml(relation?.relation ?? '—')} · ${escapeHtml(relation?.status ?? '—')}</p>
      <p>Available: ${escapeHtml(evidence.availableAt ?? '—')}</p>
      <p>Retrieved: ${escapeHtml(evidence.retrievedAt ?? '—')}</p>
      <p>Reason: ${escapeHtml(evidence.reason ?? relation?.reason ?? '—')}</p>
      <p>Next: ${escapeHtml(evidence.nextAction ?? relation?.nextAction ?? '—')}</p>
    </li>`
}

export function renderCaseDetail({ packet = null, selectedNode = null } = {}) {
  if (packet == null || selectedNode == null) return ''
  if (selectedNode === 'tests') return renderCaseTestDetail({ packet })
  const node = (packet.nodes ?? []).find((row) => row.id === selectedNode)
  const relations = relationRows(packet, selectedNode)
  const items = (node?.evidenceIds ?? []).map((id) => evidenceOf(packet, id))
  return `
    <aside class="drawer" data-investigation-detail data-node-detail="${escapeHtml(selectedNode)}">
      <button type="button" class="close" data-node-close aria-label="Close case detail">×</button>
      <p class="eyebrow">NODE DETAIL</p>
      <h2>${escapeHtml(packet.caseKey)} · ${escapeHtml(NODE_LABELS[selectedNode] ?? selectedNode)}</h2>
      <p>Case linkage is evidence navigation, not a completion claim.</p>
      <dl>
        <dt>Status</dt><dd>${escapeHtml(node?.status ?? 'unknown')}</dd>
        <dt>Reason</dt><dd>${escapeHtml(node?.reason ?? '—')}</dd>
        <dt>Next action</dt><dd>${escapeHtml(node?.nextAction ?? '—')}</dd>
      </dl>
      <ol data-node-evidence>${items.map((item) => evidenceItem(item, relations)).join('')}</ol>
    </aside>`
}
