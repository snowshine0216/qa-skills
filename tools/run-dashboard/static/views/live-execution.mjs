import { $, clear, el } from '../core/dom.mjs'
const number = (value) => Number.isFinite(value) ? value : '—'
const topBlocker = (live) => (live?.blockers ?? []).find((b) => !['resolved', 'dismissed'].includes(b.state))
const held = (group) => `${number(group?.held_attempted)} attempted · ${number(group?.held_unattempted)} unattempted`
const countMetric = (ctx, label, group) => el(ctx, 'div', { cls: 'live-metric' }, [
  el(ctx, 'small', { text: label }),
  el(ctx, 'strong', { text: number(group?.total) }),
  el(ctx, 'span', { text: held(group) }),
])
const evidenceAnchor = (ctx, path) => {
  const run = ctx.state.detail.run
  const query = new URLSearchParams({ skill: run.skill, feature: run.feature, run: run.run_id, path })
  return el(ctx, 'a', { text: path, href: `/api/artifact?${query}`, target: '_blank', rel: 'noopener' })
}
const blockerMetric = (ctx, blocker) => el(ctx, 'div', { cls: 'live-metric live-metric--blocker' }, [
  el(ctx, 'small', { text: 'TOP BLOCKER' }),
  el(ctx, 'strong', { text: blocker?.prerequisite_id ?? 'None' }),
  el(ctx, 'span', { text: blocker?.state ?? 'admission clear' }),
  ...(blocker?.evidence_refs ?? []).map((path) => evidenceAnchor(ctx, path)),
])
const rawCapabilityLabel = (row) => [row?.token, row?.op, row?.value]
  .filter((value) => typeof value === 'string' && value !== '').join(' ')
const admissionMetric = (ctx, admission) => el(ctx, 'div', { cls: 'live-metric live-metric--blocker' }, [
  el(ctx, 'small', { text: 'POLICY ADMISSION' }),
  el(ctx, 'strong', { text: String(admission.reason ?? 'needs attention').replaceAll('_', ' ') }),
  el(ctx, 'span', { text: (admission.raw_capabilities ?? []).map(rawCapabilityLabel)
    .filter(Boolean).join(' · ') || 'Source authority requires attention' }),
  el(ctx, 'span', { text: `Affected: ${(admission.affected_unit_ids ?? []).join(' · ') || 'unavailable'}` }),
  el(ctx, 'span', { text: `Plan: ${admission.plan_digest?.slice(0, 12) ?? 'unavailable'}`,
    title: admission.plan_digest ?? undefined }),
])
const optionalArray = (value) => value == null || Array.isArray(value)
const renderableEvidenceRefs = (refs) => optionalArray(refs)
  && (refs ?? []).every((ref) => typeof ref === 'string')
export const isRenderableLiveExecution = (live) => live === null || (live !== null
  && typeof live === 'object'
  && optionalArray(live.blockers)
  && (live.blockers ?? []).every((blocker) => blocker !== null
    && typeof blocker === 'object' && renderableEvidenceRefs(blocker.evidence_refs)))
const currentStale = (ctx) => Boolean(ctx.state.liveRefresh?.stale
  && ctx.state.liveRefresh.nav === ctx.state.nav
  && ctx.state.liveRefresh.runId === ctx.state.detail?.run?.run_id)
export function liveExecutionNode(ctx, live, { stale = currentStale(ctx) } = {}) {
  if (!live) return null
  const blocker = topBlocker(live)
  const units = live?.coverage?.units ?? {}
  const running = units.status_counts?.running ?? units.status_counts?.in_progress ?? 0
  const freshness = stale ? 'stale' : (live?.liveness?.freshness ?? live?.liveness?.child?.status ?? 'unavailable')
  return el(ctx, 'section', { cls: `live-execution${stale ? ' is-stale' : ''}`, id: 'live-execution', 'aria-live': 'polite' }, [
    el(ctx, 'div', { cls: 'live-execution__rail' }, [
      el(ctx, 'span', { cls: 'live-execution__kicker', text: 'CURRENT EXECUTION' }),
      el(ctx, 'span', { cls: `live-execution__signal signal--${freshness}`, text: freshness }),
      el(ctx, 'button', { cls: 'btn ghost live-execution__refresh', text: 'Refresh', on: { click: () => ctx.document.dispatchEvent(new ctx.window.Event('live-refresh-request')) } }),
    ]),
    el(ctx, 'div', { cls: 'live-execution__grid' }, [
      live.policy_admission ? admissionMetric(ctx, live.policy_admission) : blockerMetric(ctx, blocker),
      countMetric(ctx, 'SCENARIOS', live.coverage?.scenarios),
      countMetric(ctx, 'UNITS', units),
      countMetric(ctx, 'CHECKS', live.coverage?.checks),
      countMetric(ctx, 'AUXILIARY', live.coverage?.auxiliary),
      el(ctx, 'div', { cls: 'live-metric' }, [el(ctx, 'small', { text: 'RUNNING' }), el(ctx, 'strong', { text: running }), el(ctx, 'span', { text: 'active units' })]),
      el(ctx, 'div', { cls: 'live-metric live-metric--action' }, [el(ctx, 'small', { text: 'NEXT ACTION' }), el(ctx, 'strong', { text: String(live?.next_action?.action ?? 'inspect sources').replaceAll('_', ' ') }), el(ctx, 'span', { text: live?.liveness?.meaningful_progress?.summary ?? 'No meaningful observation yet' })]),
      el(ctx, 'div', { cls: 'live-metric' }, [el(ctx, 'small', { text: 'TIME / COST' }), el(ctx, 'strong', { text: `${number(live.time?.active_seconds)}s · ${number(live.cost?.amount)}` }), el(ctx, 'span', { text: `${live.time?.provenance ?? 'unavailable'} · ${live.cost?.provenance ?? 'unavailable'}` })]),
    ]),
  ])
}
export function replaceLiveExecutionNode(ctx, node) {
  const current = $(ctx, 'live-execution')
  if (current && node) current.replaceWith(node)
  else if (current) current.remove()
  return node
}
export function renderLiveExecution(ctx, live, options) {
  return replaceLiveExecutionNode(ctx, liveExecutionNode(ctx, live, options))
}
