import { bind } from '../core/context.mjs'
import { clear, el } from '../core/dom.mjs'
import { annotationEditor } from './annotations-editor.mjs'
import { annotationChooser, annotationRunKey, annotationTargetText, positionAnnotationPopover } from './annotations-popover.mjs'
import { refreshAnnotations, savePopoverAnnotation } from './annotations.mjs'
import { annotationsAt } from './attempt-detail.mjs'

export function renderPopoverChooser(ctx) {
  const current = ctx.state.annotationPopover
  if (!current) return
  clear(ctx, current.node)
  current.node.appendChild(el(ctx, 'div', { cls: 'ann-popover-hd' }, [annotationTargetText(ctx, current.target)]))
  const notes = annotationsAt(ctx, current.target.kind, current.target.ref)
  current.node.appendChild(annotationChooser(ctx, notes, (record) => openPopoverEditor(ctx, record)))
  ctx.transition((state) => ({
    ...state,
    annotationPopover: { ...state.annotationPopover, mode: 'choose', existing: null },
  }))
  positionAnnotationPopover(ctx, current.node, current.anchor)
  current.node.focus({ preventScroll: true })
}

export function openPopoverEditor(ctx, existing) {
  const current = ctx.state.annotationPopover
  if (!current) return
  clear(ctx, current.node)
  current.node.appendChild(annotationEditor(ctx, current.run, current.target, existing, {
    onCancel: bind(ctx, renderPopoverChooser),
    onSave: (payload) => savePopoverAnnotation(ctx, current.id, current.run, payload),
  }))
  ctx.transition((state) => ({
    ...state,
    annotationPopover: { ...state.annotationPopover, mode: existing ? 'edit' : 'new', existing: existing || null },
  }))
  positionAnnotationPopover(ctx, current.node, current.anchor)
  current.node.querySelector('.ann-body').focus({ preventScroll: true })
}

export function openAnnotationPopover(ctx, run, target, anchor, existing = null, onSync = () => {}) {
  if (ctx.state.annotationPopover && ctx.state.annotationPopover.anchor === anchor) return closeAnnotationPopover(ctx, { restoreFocus: true })
  closeAnnotationPopover(ctx)
  const node = el(ctx, 'div', {
    cls: 'ann-popover', id: 'annotation-popover', role: 'dialog', tabindex: '-1',
    'aria-label': 'Annotations for ' + annotationTargetText(ctx, target),
  }, [
    el(ctx, 'div', { cls: 'ann-popover-hd' }, [annotationTargetText(ctx, target)]),
    el(ctx, 'p', { cls: 'none', text: 'Refreshing annotations…' }),
  ])
  ctx.document.body.appendChild(node)
  anchor.setAttribute('aria-expanded', 'true')
  const id = ctx.state.annotationPopoverSeq + 1
  ctx.transition({
    annotationPopoverSeq: id,
    annotationPopover: {
      id, run, target, anchor, node, mode: 'loading', pendingExisting: existing, onSync,
      renderChooser: () => renderPopoverChooser(ctx),
    },
  })
  const observer = new ctx.window.MutationObserver(() => {
    const current = ctx.state.annotationPopover
    if (current && current.node === node && !anchor.isConnected) closeAnnotationPopover(ctx, { fallbackFocus: true })
  })
  observer.observe(ctx.document.body, { childList: true, subtree: true })
  ctx.transition((state) => ({
    ...state,
    annotationPopover: { ...state.annotationPopover, observer },
  }))
  positionAnnotationPopover(ctx, node, anchor)
  node.focus({ preventScroll: true })
  refreshOpenAnnotationPopover(ctx, id, run, existing && existing.annotation_id)
}

export function closeAnnotationPopover(ctx, { restoreFocus = false, fallbackFocus = false } = {}) {
  const current = ctx.state.annotationPopover
  if (!current) return
  const anchorLabel = current.anchor.getAttribute('aria-label')
  if (current.observer) current.observer.disconnect()
  current.node.remove()
  current.anchor.setAttribute('aria-expanded', 'false')
  ctx.transition({ annotationPopover: null })
  if (current.needsViewSync && ctx.state.detail
    && annotationRunKey(ctx, ctx.state.detail.run) === annotationRunKey(ctx, current.run)) current.onSync()
  const reboundAnchor = current.anchor.isConnected
    ? current.anchor
    : [...ctx.document.querySelectorAll('.annotate')].find((button) => button.getAttribute('aria-label') === anchorLabel)
  if (restoreFocus && reboundAnchor) reboundAnchor.focus({ preventScroll: true })
  else if (fallbackFocus) {
    const main = ctx.document.querySelector('main')
    main.setAttribute('tabindex', '-1')
    main.focus({ preventScroll: true })
  }
}

export async function refreshOpenAnnotationPopover(ctx, popoverId, run, existingId = null) {
  try {
    const applied = await refreshAnnotations(ctx, run, { render: false, popoverId })
    const current = ctx.state.annotationPopover
    if (!applied || !current || current.id !== popoverId) return
    if (!current.anchor.isConnected) return closeAnnotationPopover(ctx, { fallbackFocus: true })
    if (existingId && current.mode === 'loading') {
      const fresh = annotationsAt(ctx, current.target.kind, current.target.ref)
        .find((record) => record.annotation_id === existingId)
      if (fresh) return openPopoverEditor(ctx, fresh)
      clear(ctx, current.node)
      current.node.appendChild(el(ctx, 'div', { cls: 'callout amber' }, [
        el(ctx, 'b', { text: 'This annotation is no longer current. ' }),
        'It may have been retracted in another tab.',
      ]))
      current.node.appendChild(el(ctx, 'button', {
        cls: 'chip', type: 'button', text: 'Back to annotations', on: { click: bind(ctx, renderPopoverChooser) },
      }))
      current.node.focus({ preventScroll: true })
      return
    }
    if (current.mode === 'loading') renderPopoverChooser(ctx)
  } catch (error) {
    const current = ctx.state.annotationPopover
    if (current && current.id === popoverId) {
      const fallback = current.pendingExisting
      if (fallback) openPopoverEditor(ctx, fallback)
      else renderPopoverChooser(ctx)
      current.node.appendChild(el(ctx, 'p', { cls: 'fainter', text: 'Could not refresh annotations; showing the loaded snapshot.' }))
    }
  }
}

export const repositionAnnotationPopover = (ctx) => {
  const current = ctx.state.annotationPopover
  if (!current) return
  if (!current.anchor.isConnected) return closeAnnotationPopover(ctx, { fallbackFocus: true })
  positionAnnotationPopover(ctx, current.node, current.anchor)
}
