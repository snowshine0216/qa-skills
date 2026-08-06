import { loud } from '../core/api.mjs'
import { $, clear, el, tag } from '../core/dom.mjs'
import { bytes } from '../core/format.mjs'
import { annotateButton } from './annotations-popover.mjs'
import { artifactAnchor, artifactExplanationText, artifactStateTag } from './artifact-links.mjs'

export const ORIGIN_TAG = {
  declared: { cls: 'green', label: 'declared', countKey: 'declared', title: 'an io record in the trace names this file' },
  referenced: { cls: 'cyan', label: 'referenced', countKey: 'referenced', title: 'an llm record names this file — an agent prompt, a manifest, or a subagent output' },
  'producer-attributed': {
    cls: 'cyan',
    label: 'producer-attributed (historical)',
    countKey: 'producer_attributed',
    title: 'the producer contract owns this historical file; the archived trace itself did not declare it',
  },
  'run-system': {
    cls: null,
    label: 'run-system',
    countKey: 'run_system',
    title: 'run-level trace or cost metadata, visible here but not owned by a phase',
  },
  undeclared: { cls: null, label: 'undeclared', countKey: 'undeclared', title: 'on disk, and nothing in the trace or producer contract names it' },
}

const ORIGINS = Object.keys(ORIGIN_TAG)

export const scanFailureSummary = (scan) => {
  const errors = Array.isArray(scan?.errors) ? scan.errors : []
  const ownership = errors.filter((error) => error.code === 'OWNERSHIP_RESOLUTION_FAILED')
  const walk = errors.filter((error) => error.code !== 'OWNERSHIP_RESOLUTION_FAILED')
  return [
    scan?.truncated,
    walk.length ? `${walk.length} scan location${walk.length === 1 ? '' : 's'} could not be read (${walk.map((error) => error.code).join(', ')})` : null,
    ownership.length ? `${ownership.length} file${ownership.length === 1 ? '' : 's'} remain visible but unexplained because producer ownership could not be resolved` : null,
  ].filter(Boolean).join('; ') + '.'
}

export const scanFailureTitle = (scan) => {
  const errors = Array.isArray(scan?.errors) ? scan.errors : []
  const ownershipOnly = !scan?.truncated
    && errors.length > 0
    && errors.every((error) => error.code === 'OWNERSHIP_RESOLUTION_FAILED')
  return ownershipOnly ? 'Artifact ownership is incomplete. ' : 'This list is incomplete. '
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
      el(ctx, 'b', { text: scanFailureTitle(scan) }),
      scanFailureSummary(scan),
    ]) : null,
    !scan.ran ? el(ctx, 'div', { cls: 'callout amber' }, [el(ctx, 'b', { text: 'Declared only. ' }), scan.reason]) : null,
    el(ctx, 'div', { cls: 'filt-bar', id: 'artfilters' }, [
      el(ctx, 'span', { cls: 'lbl', text: 'origin' }),
      ...ORIGINS.map((origin) => el(ctx, 'button', {
        cls: 'chip', type: 'button',
        'aria-pressed': String(ctx.state.artifactFilter.includes(origin)),
        title: ORIGIN_TAG[origin].title,
        text: ORIGIN_TAG[origin].label + ' ' + totals[ORIGIN_TAG[origin].countKey],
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

function artifactRow(ctx, view, artifact, onAnnotate) {
  const origin = ORIGIN_TAG[artifact.origin] || ORIGIN_TAG.undeclared
  const attributed = [...new Set(artifact.touched_by.map((touch) => touch.key))]
  return el(ctx, 'tr', {}, [
    el(ctx, 'td', {}, [annotateButton(ctx, view.run, {
      kind: 'artifact', ref: artifact.path, label: artifact.rel_path || artifact.name,
    }, onAnnotate)]),
    el(ctx, 'td', {}, [artifactAnchor(ctx, view.run, artifact.path, artifact.rel_path || artifact.name, {
      openPath: artifact.open_path,
      servedPath: artifact.served_path,
      identitySha256: artifact.identity_sha256,
      servedSha256: artifact.served_sha256,
      relocated: artifact.artifact_state === 'relocated',
    })]),
    el(ctx, 'td', {}, [tag(ctx, origin.label, origin.cls)]),
    el(ctx, 'td', { cls: 'muted', text: attributed.join(', ') || '—' }),
    el(ctx, 'td', { cls: 'num nowrap', text: bytes(ctx, artifact.bytes) }),
    el(ctx, 'td', {}, [artifactStateTag(ctx, artifact)]),
    el(ctx, 'td', { cls: 'muted', text: artifactExplanationText(ctx, artifact) }),
  ])
}

function artifactTable(ctx, body) {
  return el(ctx, 'table', { cls: 'bounded-table artifact-table' }, [
    el(ctx, 'colgroup', {}, [
      el(ctx, 'col', { cls: 'col-annotate' }),
      el(ctx, 'col', { cls: 'col-path' }),
      el(ctx, 'col', { cls: 'col-origin' }),
      el(ctx, 'col', { cls: 'col-touched' }),
      el(ctx, 'col', { cls: 'col-bytes' }),
      el(ctx, 'col', { cls: 'col-state' }),
      el(ctx, 'col', { cls: 'col-impact' }),
    ]),
    el(ctx, 'thead', {}, [el(ctx, 'tr', {}, [
      el(ctx, 'th', { text: '' }), el(ctx, 'th', { text: 'Path' }), el(ctx, 'th', { text: 'Origin' }), el(ctx, 'th', { text: 'Touched by' }),
      el(ctx, 'th', { cls: 'num', text: 'Bytes' }), el(ctx, 'th', { text: 'On disk' }), el(ctx, 'th', { text: 'Absence / impact' }),
    ])]),
    body,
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
  for (const artifact of shown) body.appendChild(artifactRow(ctx, view, artifact, onAnnotate))
  box.appendChild(artifactTable(ctx, body))
  $(ctx, 'artcount').textContent = shown.length + ' of ' + view.artifact_totals.total + ' shown'
    + (view.artifact_scan.ran ? '' : ' (declared ledger only)')
}
