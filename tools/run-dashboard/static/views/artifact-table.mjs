import { loud } from '../core/api.mjs'
import { $, clear, el, tag } from '../core/dom.mjs'
import { bytes } from '../core/format.mjs'
import { annotateButton } from './annotations-popover.mjs'
import { artifactAnchor, artifactExplanationText, artifactStateTag } from './artifact-links.mjs'

export const ORIGIN_TAG = {
  declared: { cls: 'green', title: 'an io record in the trace names this file' },
  referenced: { cls: 'cyan', title: 'an llm record names this file — an agent prompt, a manifest, or a subagent output' },
  undeclared: { cls: null, title: 'on disk, and nothing in the trace names it' },
}

export function artifactCard(ctx, view, onAnnotate, onRender) {
  const totals = view.artifact_totals
  const scan = view.artifact_scan
  return el(ctx, 'div', { cls: 'card' }, [
    el(ctx, 'div', { cls: 'card-hd' }, [
      el(ctx, 'h3', { text: 'Artifacts' }),
      el(ctx, 'span', { cls: 'spacer' }),
      el(ctx, 'span', { cls: 'fainter', id: 'artcount' }),
    ]),
    // Blindness reported as completeness is the failure this tool exists to
    // remove, so a walk that could not read a directory says so before the list.
    scan.ran && !scan.complete ? el(ctx, 'div', { cls: 'callout red' }, [
      el(ctx, 'b', { text: 'This list is incomplete. ' }),
      [scan.truncated, scan.errors.length ? scan.errors.length + ' director' + (scan.errors.length === 1 ? 'y' : 'ies')
        + ' could not be read (' + scan.errors.map((error) => error.code).join(', ') + ')' : null]
        .filter(Boolean).join('; ') + '. Files under them are missing from every count here.',
    ]) : null,
    !scan.ran ? el(ctx, 'div', { cls: 'callout amber' }, [el(ctx, 'b', { text: 'Declared only. ' }), scan.reason]) : null,
    el(ctx, 'div', { cls: 'filt-bar', id: 'artfilters' }, [
      el(ctx, 'span', { cls: 'lbl', text: 'origin' }),
      ...['declared', 'referenced', 'undeclared'].map((origin) => el(ctx, 'button', {
        cls: 'chip', type: 'button',
        'aria-pressed': String(ctx.state.artifactFilter.includes(origin)),
        title: ORIGIN_TAG[origin].title,
        text: origin + ' ' + totals[origin],
        on: { click: loud(ctx, () => {
          const artifactFilter = ctx.state.artifactFilter.includes(origin)
            ? ctx.state.artifactFilter.filter((entry) => entry !== origin)
            : [...ctx.state.artifactFilter, origin]
          ctx.transition({ artifactFilter })
          onRender()
        }) },
      })),
    ]),
    el(ctx, 'div', { id: 'artifacts' }),
  ])
}

export function renderArtifacts(ctx, onAnnotate) {
  const box = $(ctx, 'artifacts')
  if (!box) return
  clear(ctx, box)
  const view = ctx.state.detail
  const keep = ctx.state.artifactFilter
  const shown = view.artifacts.filter((row) => keep.length === 0 || keep.includes(row.origin))

  const body = el(ctx, 'tbody')
  for (const artifact of shown) {
    const origin = ORIGIN_TAG[artifact.origin] || ORIGIN_TAG.undeclared
    const attributed = [...new Set(artifact.touched_by.map((touch) => touch.key))]
    body.appendChild(el(ctx, 'tr', {}, [
      el(ctx, 'td', {}, [annotateButton(ctx, view.run, {
        kind: 'artifact', ref: artifact.path, label: artifact.rel_path || artifact.name,
      }, onAnnotate)]),
      el(ctx, 'td', {}, [artifactAnchor(ctx, view.run, artifact.path, artifact.rel_path || artifact.name)]),
      el(ctx, 'td', {}, [tag(ctx, artifact.origin, origin.cls)]),
      el(ctx, 'td', { cls: 'muted', text: attributed.join(', ') || '—' }),
      el(ctx, 'td', { cls: 'num nowrap', text: bytes(ctx, artifact.bytes) }),
      el(ctx, 'td', {}, [artifactStateTag(ctx, artifact)]),
      el(ctx, 'td', { cls: 'muted', text: artifactExplanationText(ctx, artifact) }),
    ]))
  }

  box.appendChild(el(ctx, 'table', {}, [
    el(ctx, 'thead', {}, [el(ctx, 'tr', {}, [
      el(ctx, 'th', { text: '' }), el(ctx, 'th', { text: 'Path' }), el(ctx, 'th', { text: 'Origin' }), el(ctx, 'th', { text: 'Touched by' }),
      el(ctx, 'th', { cls: 'num', text: 'Bytes' }), el(ctx, 'th', { text: 'On disk' }), el(ctx, 'th', { text: 'Absence / impact' }),
    ])]),
    body,
  ]))
  $(ctx, 'artcount').textContent = shown.length + ' of ' + view.artifact_totals.total + ' shown'
    + (view.artifact_scan.ran ? '' : ' (declared ledger only)')
}
