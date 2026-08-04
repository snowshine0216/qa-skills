import { loud } from '../core/api.mjs'
import { el } from '../core/dom.mjs'
import { openArchiveDialog } from './annotations-dialog.mjs'

const annotationPayload = ({ run, target, existing, severity, body, retracted = false }) => {
  const identity = {
    annotation_id: existing ? existing.annotation_id : undefined,
    target: { skill: run.skill, feature: run.feature, run_id: run.run_id, ...target },
  }
  return retracted ? { ...identity, retracted: true, body: '' } : { ...identity, severity, body }
}

const severityChips = (ctx, selected, onSelect) => ['note', 'error', 'blocker'].map((value) => el(ctx, 'button', {
  cls: 'chip',
  type: 'button',
  'aria-pressed': String(selected === value),
  text: value,
  on: { click: loud(ctx, (event) => {
    onSelect(value)
    for (const chip of event.currentTarget.parentNode.children) {
      chip.setAttribute('aria-pressed', String(chip.textContent === value))
    }
  }) },
}))

const saveButton = (ctx, editor) => {
  const button = el(ctx, 'button', {
    cls: 'chip save', type: 'button', text: editor.existing ? 'save correction' : 'record',
    on: { click: loud(ctx, async () => {
      button.disabled = true
      try {
        const saved = await editor.onSave(annotationPayload({
          ...editor,
          severity: editor.severity(),
          body: editor.body.value,
        }))
        if (!saved) button.disabled = false
      } catch (error) {
        button.disabled = false
        throw error
      }
    }) },
  })
  return button
}

const archiveButton = (ctx, editor) => editor.existing ? el(ctx, 'button', {
  cls: 'chip archive-annotation', type: 'button', text: 'Archive annotation',
  on: { click: loud(ctx, (event) => openArchiveDialog(ctx,
    editor.existing,
    () => editor.onSave(annotationPayload({ ...editor, severity: editor.severity(), body: '', retracted: true })),
    event.currentTarget,
  )) },
}) : null

export function annotationEditor(ctx, run, target, existing, options = {}) {
  const body = el(ctx, 'textarea', { cls: 'ann-body', rows: '4', placeholder: 'what did you find here?' })
  if (existing) body.value = existing.body
  let severity = existing ? existing.severity : 'note'
  const editor = { run, target, existing, body, severity: () => severity, onSave: options.onSave }
  const chips = severityChips(ctx, severity, (value) => { severity = value })

  return el(ctx, 'div', { cls: 'ann-editor' }, [
    el(ctx, 'div', { cls: 'ann-target', text: target.kind + (target.label ? ' · ' + target.label : target.ref ? ' · ' + target.ref : '') }),
    body,
    el(ctx, 'div', { cls: 'filt-grp' }, [
      el(ctx, 'span', { cls: 'lbl', text: 'severity' }), ...chips,
      el(ctx, 'span', { cls: 'spacer' }), archiveButton(ctx, editor), saveButton(ctx, editor),
      el(ctx, 'button', { cls: 'chip', type: 'button', text: 'cancel', on: { click: loud(ctx, options.onCancel) } }),
    ]),
    el(ctx, 'p', { cls: 'fainter', text: 'Stored outside the run directory, under output/.annotations, so annotating a run '
      + 'never changes the evidence this page measures. Append-only: a correction is a new record, and nothing is erased.' }),
  ])
}
