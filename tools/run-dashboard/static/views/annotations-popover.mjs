import { el, tag } from '../core/dom.mjs'
import { stamp } from '../core/format.mjs'
import { SEVERITY_TONE, annotationLocationText } from './annotations-digest.mjs'

export function annotateButton(ctx, run, target, onOpen) {
  return el(ctx, 'button', {
    cls: 'chip annotate',
    type: 'button',
    title: 'view or add annotations for ' + annotationTargetText(ctx, target),
    'aria-label': 'view or add annotations for ' + annotationTargetText(ctx, target),
    'aria-expanded': 'false',
    'aria-controls': 'annotation-popover',
    text: '✎',
    on: { click: (event) => {
      event.stopPropagation()
      onOpen(run, target, event.currentTarget)
    } },
  })
}

export function annotationTargetText(ctx, target) {
  return target.kind + (target.label ? ' · ' + target.label : target.ref ? ' · ' + target.ref : '')
}

export const annotationRunKey = (ctx, run) => [run.skill, run.feature, run.run_id].join('/')

export const currentPopoverMatches = (ctx, popoverId, run) => {
  const current = ctx.state.annotationPopover
  return Boolean(current && current.id === popoverId && annotationRunKey(ctx, current.run) === annotationRunKey(ctx, run))
}

export function positionAnnotationPopover(ctx, node, anchor) {
  const margin = 8
  const rect = anchor.getBoundingClientRect()
  const below = Math.max(0, ctx.window.innerHeight - rect.bottom - margin)
  const above = Math.max(0, rect.top - margin)
  const placeBelow = below >= above
  const available = placeBelow ? below : above
  const maxHeight = Math.min(560, available)
  node.style.maxHeight = maxHeight + 'px'
  const bounds = node.getBoundingClientRect()
  const width = bounds.width || Math.min(360, ctx.window.innerWidth - margin * 2)
  const height = Math.min(bounds.height || maxHeight, maxHeight)
  const left = Math.max(margin, Math.min(rect.left, ctx.window.innerWidth - width - margin))
  node.style.left = left + 'px'
  node.style.top = (placeBelow ? rect.bottom + margin : Math.max(margin, rect.top - height - margin)) + 'px'
}

export function annotationChooser(ctx, notes, onEdit) {
  const ordered = [...notes].sort((left, right) => {
    const byTime = String(right.created_at || right.first_created_at || '').localeCompare(String(left.created_at || left.first_created_at || ''))
    return byTime || String(left.annotation_id || '').localeCompare(String(right.annotation_id || ''))
  })
  const savedId = ctx.state.annotationPopover && ctx.state.annotationPopover.savedAnnotationId
  const choices = ordered.map((record) => {
    const correctedAt = stamp(ctx, record.created_at || record.first_created_at)
    const excerpt = String(record.body || '').replace(/\s+/g, ' ').trim()
    const shownExcerpt = excerpt.length > 180 ? excerpt.slice(0, 179) + '…' : excerpt
    const saved = record.annotation_id === savedId
    return el(ctx, 'div', { cls: 'ann-popover-choice' + (saved ? ' saved' : '') }, [
    el(ctx, 'div', { cls: 'ann-hd' }, [
      tag(ctx, record.severity, SEVERITY_TONE[record.severity] || null),
      saved ? tag(ctx, 'saved', 'green') : null,
      el(ctx, 'span', { cls: 'fainter', text: correctedAt + ' · ' + (record.author || 'unknown') }),
      el(ctx, 'span', { cls: 'spacer' }),
      el(ctx, 'button', {
        cls: 'chip', type: 'button', text: 'edit',
        'aria-label': 'Edit ' + record.severity + ' annotation ' + String(record.body || '').slice(0, 60)
          + ' corrected ' + correctedAt + ' by ' + (record.author || 'unknown') + ' (' + record.annotation_id + ')',
        on: { click: () => onEdit(record) },
      }),
    ]),
    el(ctx, 'div', { cls: 'ann-popover-excerpt', title: record.body, text: shownExcerpt }),
    el(ctx, 'div', { cls: 'ann-popover-location', text: 'Physical: ' + annotationLocationText(ctx, record) }),
    ])
  })
  if (choices.length === 0) choices.push(el(ctx, 'p', { cls: 'none', text: 'nothing recorded for this target yet' }))
  return el(ctx, 'div', {}, [
    el(ctx, 'div', { cls: 'ann-popover-list' }, choices),
    el(ctx, 'button', {
      cls: 'chip save ann-popover-new', type: 'button', text: '+ New annotation',
      on: { click: () => onEdit(null) },
    }),
  ])
}
