import { escapeHtml } from '../escape.mjs'
import { NODE_IDS } from './state.mjs'

export const NODE_LABELS = Object.freeze({
  customer: 'Customer issue',
  change: 'Introducing change',
  artifact: 'Affected artifact',
  tests: 'Applicable tests',
  investigation: 'Investigation',
  action: 'Learning action',
})

const REASON_LABELS = Object.freeze({
  'fix-record-is-not-introducing-change': 'not automatically introducing',
})

const reasonText = (reason) => REASON_LABELS[reason] ?? reason

const evidenceOf = (packet, id) => (packet?.evidence ?? []).find((row) => row.id === id)

function sourceText(source) {
  if (source == null) return 'reviewed unknown'
  return `${source.kind} ${source.id} · release ${source.release ?? 'unknown'}`
}

function nodeHeadline(id, packet) {
  if (id === 'customer') return packet?.caseKey ?? '—'
  if (id === 'change') return sourceText(packet?.source)
  const row = (packet?.nodes ?? []).find((node) => node.id === id)
  return reasonText(row?.reason ?? row?.status ?? 'unknown')
}

function nodeLinks(id, packet) {
  const row = (packet?.nodes ?? []).find((node) => node.id === id)
  return (row?.evidenceIds ?? []).map((evidenceId) => evidenceOf(packet, evidenceId))
    .filter((item) => item?.locator && /^https?:/i.test(item.locator))
}

function nodeNote(id, packet) {
  const row = (packet?.nodes ?? []).find((node) => node.id === id)
  const roles = (row?.evidenceIds ?? [])
    .map((evidenceId) => evidenceOf(packet, evidenceId)?.role)
    .filter((role) => role)
  const parts = [reasonText(row?.reason), ...roles]
  if (id === 'change' && packet?.source?.decisionState === 'accepted') parts.push('Accepted source link')
  return [...new Set(parts.filter((part) => part && part !== nodeHeadline(id, packet)))].join(' · ')
}

export function renderInvestigationNode(id, index, packet) {
  const row = (packet?.nodes ?? []).find((node) => node.id === id)
  const missing = row?.status === 'unknown' || row?.status === 'not-attempted'
  const links = nodeLinks(id, packet)
  const note = nodeNote(id, packet)
  return `
    <article class="chain-step${missing ? ' missing' : ''}" data-node-id="${escapeHtml(id)}"
      data-node-status="${escapeHtml(row?.status ?? 'unknown')}"
      data-node-reason="${escapeHtml(row?.reason ?? '')}">
      <span>0${index + 1}</span>
      <div>
        <p>${escapeHtml(NODE_LABELS[id] ?? id)}</p>
        <b>${escapeHtml(nodeHeadline(id, packet))}</b>
        ${note ? `<small>${escapeHtml(note)}</small>` : ''}
        ${links.map((item) => `<a href="${escapeHtml(item.locator)}">${escapeHtml(item.locator)}</a>`).join('')}
        <button type="button" class="detail-button" data-node-open="${escapeHtml(id)}">Open ${escapeHtml(NODE_LABELS[id] ?? id)}</button>
      </div>
    </article>`
}

export function renderInvestigationNodes(packet) {
  return NODE_IDS.map((id, index) => renderInvestigationNode(id, index, packet)).join('')
}
