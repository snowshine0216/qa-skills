import { loud } from '../core/api.mjs'
import { el } from '../core/dom.mjs'

export function openArchiveDialog(ctx, existing, onConfirm, returnFocus) {
  const excerpt = String(existing.body || '').slice(0, 240)
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    ctx.document.removeEventListener('keydown', onKeyDown)
    overlay.remove()
    if (returnFocus && returnFocus.isConnected) returnFocus.focus()
  }
  const onKeyDown = (event) => {
    if (event.key === 'Escape') close()
  }
  const confirm = el(ctx, 'button', {
    cls: 'chip save confirm-archive', type: 'button', text: 'Archive',
    on: { click: loud(ctx, async () => {
      confirm.disabled = true
      try {
        await onConfirm()
        close()
      } catch (error) {
        confirm.disabled = false
        throw error
      }
    }) },
  })
  const cancel = el(ctx, 'button', {
    cls: 'chip cancel-archive', type: 'button', text: 'Cancel', on: { click: close },
  })
  const dialog = el(ctx, 'div', {
    cls: 'archive-dialog', role: 'alertdialog', 'aria-modal': 'true',
    'aria-labelledby': 'archive-dialog-title', 'aria-describedby': 'archive-dialog-description',
  }, [
    el(ctx, 'h3', { id: 'archive-dialog-title', text: 'Archive annotation?' }),
    el(ctx, 'p', { id: 'archive-dialog-description', text: 'This removes the annotation from the current view but preserves every revision in the append-only audit history.' }),
    el(ctx, 'pre', { cls: 'ann-body-text', text: excerpt }),
    el(ctx, 'div', { cls: 'archive-dialog-actions' }, [cancel, confirm]),
  ])
  const overlay = el(ctx, 'div', { cls: 'archive-overlay' }, [dialog])
  ctx.document.body.appendChild(overlay)
  ctx.document.addEventListener('keydown', onKeyDown)
  cancel.focus()
}
