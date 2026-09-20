import { closingProperties } from './closedClaims.mjs'
import { renderExpected, renderTriggerAction } from './expectedProjection.mjs'

const trimmed = (value) => (value == null ? '' : String(value).trim())

function formatCoords(coordinates) {
  return (coordinates || [])
    .filter((entry) => entry?.kind === 'platform' || (entry?.token && entry?.mode))
    .map((entry) => `${entry.token}/${entry.mode}`)
    .join(' ')
}

function occupancyRow(claim) {
  if (claim?.covering_kind !== 'executable' || claim.unresolved) return null
  const properties = closingProperties(claim)
  const action = trimmed(renderTriggerAction(properties))
  const expected = trimmed(renderExpected(properties))
  if (!action || !expected) return null
  return {
    claim_key: claim.claim_key,
    action,
    expected,
    applies_to: formatCoords(claim.coverage_coordinates),
  }
}

export function coveringOccupancyRows(claims) {
  return (Array.isArray(claims) ? claims : []).flatMap((claim) => {
    const row = occupancyRow(claim)
    return row ? [row] : []
  })
}

export function renderCoveringBrief(claims) {
  const rows = coveringOccupancyRows(claims)
  if (rows.length === 0) return ''
  return [
    '# Clarification covering occupancy',
    '',
    'Integrate each row into one scenario with a unique descriptive behavioral title. Keep a nearby trace comment with `claim_key` rather than putting it in the title. Do not duplicate an existing product scenario. Keep action, expected, and coordinates exact: copy action and expected bytes exactly and write `Applies to: <applies_to>`. Do not replace product P0/P1 persist leaves. Do not copy untyped other_payload.',
    '',
    '| claim_key | applies_to | action | expected |',
    '| --- | --- | --- | --- |',
    ...rows.map((row) => `| ${row.claim_key} | ${row.applies_to} | ${row.action} | ${row.expected} |`),
    '',
  ].join('\n')
}
