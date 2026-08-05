import { el, tag } from '../core/dom.mjs'
import { basename, bytes, stamp } from '../core/format.mjs'
import { artifactAnchor } from './artifact-links.mjs'

export function runtimeEvidenceCard(ctx, evidence) {
  if (!evidence) return null
  const browser = evidence.browser_connectivity
  const inventory = evidence.inventory_reuse
  const lanes = evidence.lane_accounts
  if (!browser && !inventory && !lanes) return null
  const row = (key, value) => [el(ctx, 'dt', { text: key }), el(ctx, 'dd', { cls: value ? '' : 'null', text: value || 'not recorded' })]
  const assignments = (lanes?.assignments || []).map((entry) => (
    `lane ${entry.lane}: ${entry.username} → ${entry.unit_id}`
  )).join(' | ')
  const reused = (inventory?.selected || []).map((entry) => entry.name).join(', ')
  return el(ctx, 'div', { cls: 'card' }, [
    el(ctx, 'div', { cls: 'card-hd' }, [
      el(ctx, 'h3', { text: 'Runtime sourcing' }), el(ctx, 'span', { cls: 'spacer' }),
      browser ? tag(ctx, browser.mode || browser.status, browser.status === 'blocked' ? 'red' : 'cyan') : null,
    ]),
    el(ctx, 'div', { cls: 'card-bd' }, [el(ctx, 'dl', { cls: 'kv' }, [].concat(
      row('connectivity', browser ? `${browser.status} · ${browser.mode}` : null),
      row('requested origin', browser?.requested_origin),
      row('reached origin', browser?.reached_origin),
      row('proxy configured', browser?.configured_proxy ? browser.configured_proxy : 'no'),
      row('proxy actually used', browser?.used_proxy ? browser.used_proxy : 'no'),
      row('direct probe', browser?.direct_probe ? `${browser.direct_probe.ok ? 'reachable' : 'failed'} · HTTP ${browser.direct_probe.http_code || '—'}` : null),
      row('proxy probe', browser?.proxy_probe ? `${browser.proxy_probe.ok ? 'reachable' : 'failed'} · HTTP ${browser.proxy_probe.http_code || '—'}` : 'not needed'),
      row('browser config', browser?.config_path),
      row('inventory status', inventory?.status),
      row('inventory store', inventory?.store_path),
      row('inventory digest', inventory?.metadata_sha256),
      row('reused objects', reused || 'none selected'),
      row('lane mode', lanes ? `${lanes.mode} · ${lanes.effective_lane_count} effective` : null),
      row('lane inventory', lanes?.store_path),
      row('lane assignments', assignments),
      row('lane fallback', lanes?.fallback_reason),
    ))]),
  ])
}

const findingsColumnGroup = (ctx) => el(ctx, 'colgroup', {}, [
  el(ctx, 'col', { cls: 'col-unit' }),
  el(ctx, 'col', { cls: 'col-kind' }),
  el(ctx, 'col', { cls: 'col-finding-type' }),
  el(ctx, 'col', { cls: 'col-count' }),
  el(ctx, 'col', { cls: 'col-artifact' }),
])

const findingsTable = (ctx, run, rows) => {
  if (rows.length === 0) return null
  const body = el(ctx, 'tbody')
  for (const unit of rows) {
    body.appendChild(el(ctx, 'tr', {}, [
      el(ctx, 'td', { text: unit.unit_id || 'unknown unit' }),
      el(ctx, 'td', { text: unit.unit_type || 'unknown' }),
      el(ctx, 'td', { text: (unit.finding_types || []).join(', ') || 'unknown' }),
      el(ctx, 'td', { cls: 'num', text: String(unit.count || 0) }),
      el(ctx, 'td', {}, [unit.artifact_path
        ? artifactAnchor(ctx, run, unit.artifact_path, basename(ctx, unit.artifact_path))
        : el(ctx, 'span', { cls: 'fainter', text: '—' })]),
    ]))
  }
  return el(ctx, 'table', { cls: 'bounded-table findings-table' }, [
    findingsColumnGroup(ctx),
    el(ctx, 'thead', {}, [el(ctx, 'tr', {}, [
      el(ctx, 'th', { text: 'Unit' }), el(ctx, 'th', { text: 'Kind' }), el(ctx, 'th', { text: 'Finding type' }),
      el(ctx, 'th', { cls: 'num', text: 'Count' }), el(ctx, 'th', { text: 'Artifact' }),
    ])]),
    body,
  ])
}

export function findingsSummaryCard(ctx, run, summary) {
  if (!summary) return el(ctx, 'div', { cls: 'card' }, [
    el(ctx, 'div', { cls: 'card-hd' }, [el(ctx, 'h3', { text: 'Findings' })]),
    el(ctx, 'div', { cls: 'card-bd' }, [el(ctx, 'p', { cls: 'none', text: 'findings summary was not recorded for this run' })]),
  ])
  const total = Number(summary.total) || 0
  const rows = summary.units || []
  const authoritativeFailed = summary.authoritative_input_status === 'malformed'
    || summary.authoritative_input_status === 'unreadable'
  const totalText = authoritativeFailed
    ? 'Findings total not verified'
    : (total === 0 ? '0 findings captured' : total + (total === 1 ? ' finding captured' : ' findings captured'))
  const badgeText = authoritativeFailed
    ? 'findings telemetry invalid'
    : total + (total === 1 ? ' finding captured' : ' findings captured')
  return el(ctx, 'div', { cls: 'card' }, [
    el(ctx, 'div', { cls: 'card-hd' }, [
      el(ctx, 'h3', { text: 'Findings' }), el(ctx, 'span', { cls: 'spacer' }),
      tag(ctx, badgeText, authoritativeFailed ? 'red' : (total === 0 ? 'green' : 'cyan')),
    ]),
    el(ctx, 'div', { cls: 'card-bd' }, [
      el(ctx, 'p', { text: totalText }),
      el(ctx, 'p', { cls: 'fainter', text: 'Reconciliation: ' + (summary.reconciliation_status || 'not recorded')
        + ' · ' + (summary.attributed_count || 0) + '/' + (summary.consolidated_count || 0) + ' attributed' }),
      authoritativeFailed && (summary.reconciliation_errors || []).length > 0
        ? el(ctx, 'p', { cls: 'red', text: 'Errors: ' + summary.reconciliation_errors.join(' | ') })
        : null,
      findingsTable(ctx, run, rows),
    ]),
  ])
}

export function violationScope(ctx, violations, type) {
  const stages = Array.from(new Set(violations.filter((violation) => violation.type === type)
    .map((violation) => violation.stage).filter(Boolean)))
  return stages.length > 0 ? 'on ' + stages.join(', ') : 'about the run’s own record, not any one phase'
}

export function operatorRequestCard(ctx, request) {
  if (!request) return null
  return el(ctx, 'div', { cls: 'card' }, [
    el(ctx, 'div', { cls: 'card-hd' }, [
      el(ctx, 'h3', { text: 'Operator request' }),
      el(ctx, 'span', { cls: 'spacer' }),
      request.measurable
        ? el(ctx, 'span', { cls: 'fainter nowrap', text: String(request.sha256 || '').slice(0, 12) })
        : tag(ctx, 'not captured', 'amber'),
    ]),
    request.measurable
      ? el(ctx, 'div', { cls: 'card-bd' }, [
        el(ctx, 'pre', { cls: 'prompt', text: request.text }),
        el(ctx, 'p', { cls: 'fainter', text: 'captured ' + stamp(ctx, request.captured_at) + (request.bytes ? ' · ' + bytes(ctx, request.bytes) : '') }),
        // An amended request is a change of ask mid-run. It never re-routes the
        // run — the first capture stays authoritative — so it renders BESIDE
        // the original rather than replacing it.
        ...(request.amendments || []).map((amendment) => el(ctx, 'div', { cls: 'amendment' }, [
          el(ctx, 'b', { text: 'amended ' + stamp(ctx, amendment.captured_at) + ' — recorded, and NOT used for routing: ' }),
          el(ctx, 'pre', { cls: 'prompt', text: amendment.text }),
        ])),
      ])
      : el(ctx, 'div', { cls: 'card-bd' }, [el(ctx, 'p', { cls: 'none', text: request.reason })]),
  ])
}
