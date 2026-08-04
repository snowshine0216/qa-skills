import { api, clearFailure } from '../core/api.mjs'
import { $, clear, el, tag } from '../core/dom.mjs'
import { stamp } from '../core/format.mjs'
import { annotationLocationText } from './annotations-digest.mjs'
import { annotateButton, currentPopoverMatches } from './annotations-popover.mjs'

export function annotationRow(ctx, run, record, onOpen) {
  return el(ctx, 'div', { cls: 'ann sev-' + record.severity }, [
    el(ctx, 'div', { cls: 'ann-hd' }, [
      tag(ctx, record.severity, record.severity === 'blocker' ? 'red' : record.severity === 'error' ? 'amber' : null),
      el(ctx, 'span', { cls: 'fainter', text: record.target.kind + (record.target.label || record.target.ref ? ' · ' + (record.target.label || record.target.ref) : '') }),
      el(ctx, 'span', { cls: 'spacer' }),
      el(ctx, 'button', {
        cls: 'chip', type: 'button', text: 'edit',
        on: { click: (event) => onOpen(
          run,
          { kind: record.target.kind, ref: record.target.ref, label: record.target.label },
          event.currentTarget,
          record,
        ) },
      }),
    ]),
    el(ctx, 'pre', { cls: 'ann-body-text', text: record.body }),
    el(ctx, 'div', { cls: 'fainter' }, [
      stamp(ctx, record.first_created_at) + ' · ' + record.author
      + (record.revisions > 1 ? ' · revised ' + (record.revisions - 1) + '×' : ''),
    ]),
    el(ctx, 'div', { cls: 'fainter', text: 'Physical: ' + annotationLocationText(ctx, record) }),
  ])
}

export function annotationCard(ctx, run, onOpen) {
  return el(ctx, 'div', { cls: 'card' }, [
    el(ctx, 'div', { cls: 'card-hd' }, [
      annotateButton(ctx, run, { kind: 'run', ref: null, label: 'whole run' }, onOpen),
      el(ctx, 'h3', { text: 'Annotations' }),
      el(ctx, 'span', { cls: 'spacer' }),
      el(ctx, 'span', { cls: 'fainter', id: 'anncount' }),
    ]),
    el(ctx, 'div', { cls: 'card-bd', id: 'annotations' }),
  ])
}

export function renderAnnotations(ctx, onOpen) {
  const box = $(ctx, 'annotations')
  if (!box) return
  clear(ctx, box)
  const run = ctx.state.detail.run
  const store = ctx.state.annotations || { by_target: {}, totals: { total: 0 }, unparsable_lines: 0 }
  const all = Object.values(store.by_target).flat()

  // Counted, not swallowed. A store whose reader quietly drops what it cannot
  // parse reports fewer annotations than were written and gives no hint.
  if (store.unparsable_lines > 0) {
    box.appendChild(el(ctx, 'div', { cls: 'callout red' }, [
      el(ctx, 'b', { text: 'The annotation log is damaged. ' }),
      store.unparsable_lines + ' line(s) could not be parsed and are NOT shown below.',
    ]))
  }

  if (all.length === 0) {
    box.appendChild(el(ctx, 'p', { cls: 'none', text: 'nothing recorded against this run yet — the ✎ buttons on a phase, an artifact or a recorded error open an editor' }))
  }
  for (const record of all) box.appendChild(annotationRow(ctx, run, record, onOpen))
  $(ctx, 'anncount').textContent = store.totals.total + (store.totals.total === 1 ? ' note' : ' notes')
}

export async function writeAnnotation(ctx, payload) {
  clearFailure(ctx)
  const response = await ctx.fetch('/api/annotate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}))
    throw new Error('could not record the annotation: ' + (detail.detail || detail.error || response.status))
  }
  return (await response.json()).annotation
}

export async function savePopoverAnnotation(ctx, popoverId, run, payload) {
  const savedRecord = await writeAnnotation(ctx, payload)
  try {
    const applied = await refreshAnnotations(ctx, run, { render: false, popoverId })
    if (!applied) return true
  } catch (error) {
    const current = ctx.state.annotationPopover
    if (current && current.id === popoverId) {
      clear(ctx, current.node)
      current.node.appendChild(el(ctx, 'div', { cls: 'callout amber', tabindex: '-1' }, [
        el(ctx, 'b', { text: 'Annotation saved, but the view could not refresh. ' }),
        'Close and reopen this popover to reconcile it. Do not submit the same annotation again.',
      ]))
      current.node.firstChild.focus({ preventScroll: true })
    }
    if (currentPopoverMatches(ctx, popoverId, run)) await refreshBoard(ctx, { popoverId, run })
    return true
  }
  const current = ctx.state.annotationPopover
  if (current && current.id === popoverId && current.anchor.isConnected) {
    ctx.transition((state) => ({
      ...state,
      annotationPopover: {
        ...state.annotationPopover,
        savedAnnotationId: savedRecord && savedRecord.annotation_id,
        needsViewSync: true,
      },
    }))
    current.renderChooser()
  }
  if (currentPopoverMatches(ctx, popoverId, run)) await refreshBoard(ctx, { popoverId, run })
  return true
}

export async function refreshBoard(ctx, { popoverId = null, run = null } = {}) {
  const issued = ctx.state.boardRefreshIssued + 1
  ctx.transition({ boardRefreshIssued: issued })
  let nextL0 = null
  let nextDigest = null
  let nextDigestError = null
  try {
    nextL0 = (await api(ctx, '/api/index')).l0
  } catch (error) {
    // The existing board remains usable when its count refresh fails.
  }
  try {
    nextDigest = (await api(ctx, '/api/annotations')).digest
  } catch (error) {
    nextDigestError = String(error && error.message ? error.message : error)
  }
  if (issued < ctx.state.boardRefreshApplied) return false
  if (popoverId !== null && !currentPopoverMatches(ctx, popoverId, run)) return false
  ctx.transition((state) => ({
    ...state,
    boardRefreshApplied: issued,
    l0: nextL0 || state.l0,
    digest: nextDigest,
    digestError: nextDigestError,
  }))
  return true
}

export async function refreshAnnotations(ctx, run, { render = true, popoverId = null, onRender = null } = {}) {
  const issued = ctx.state.annotationRefreshIssued + 1
  ctx.transition({ annotationRefreshIssued: issued })
  const body = await api(ctx, '/api/run/' + encodeURIComponent(run.skill) + '/' + encodeURIComponent(run.feature) + '/' + encodeURIComponent(run.run_id))
  if (popoverId !== null && !currentPopoverMatches(ctx, popoverId, run)) return false
  if (issued < ctx.state.annotationRefreshApplied) return false
  ctx.transition({ annotationRefreshApplied: issued, annotations: body.annotations })
  if (render && onRender) onRender()
  return true
}
