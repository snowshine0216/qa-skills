import { loud } from '../core/api.mjs'
import { el, tag } from '../core/dom.mjs'
import { stamp } from '../core/format.mjs'

export const SEVERITY_TONE = { blocker: 'red', error: 'amber', note: 'plum' }

export function annotationTag(ctx, tally) {
  if (!tally || !tally.total) return null
  const label = tally.total + ' note' + (tally.total === 1 ? '' : 's')
  const detail = ['blocker', 'error', 'note'].filter((key) => tally[key]).map((key) => tally[key] + ' ' + key).join(' · ')
  return el(ctx, 'span', { title: detail }, [tag(ctx, label, SEVERITY_TONE[tally.max_severity] || null)])
}

export function annotationTargetLabel(ctx, record) {
  const target = record.target || {}
  if (!target.kind || target.kind === 'run') return 'whole run'
  return target.kind + (target.label ? ' · ' + target.label : target.ref ? ' · ' + target.ref : '')
}

export function annotationLocationText(ctx, record) {
  if (!record.storage_path) return 'physical location not recorded'
  return record.storage_path + (record.storage_line ? ' · line ' + record.storage_line : '')
}

export function digestRow(ctx, record, onOpenRun) {
  return el(ctx, 'div', { cls: 'anno' }, [
    el(ctx, 'div', { cls: 'anno-hd' }, [
      tag(ctx, record.severity, SEVERITY_TONE[record.severity] || null),
      el(ctx, 'a', {
        cls: 'anno-run',
        href: '#' + record.skill + '/' + record.feature + '/' + record.run_id,
        title: record.skill + ' / ' + record.run_id,
        on: { click: (event) => {
          event.preventDefault()
          loud(ctx, () => onOpenRun(record.skill, record.feature, record.run_id))()
        } },
      }, [record.feature + ' · ' + record.skill]),
      el(ctx, 'span', { cls: 'fainter', text: annotationTargetLabel(ctx, record) }),
      el(ctx, 'span', { cls: 'anno-meta', text: stamp(ctx, record.created_at) + ' · ' + (record.author || 'unknown')
        + (record.revisions > 1 ? ' · corrected ' + (record.revisions - 1) + '×' : '') }),
    ]),
    el(ctx, 'div', { cls: 'anno-body', text: record.body }),
    el(ctx, 'div', { cls: 'fainter', text: record.run_id }),
    el(ctx, 'div', { cls: 'fainter', text: 'Physical: ' + annotationLocationText(ctx, record) }),
  ])
}

const digestErrorPanel = (ctx) => el(ctx, 'div', { cls: 'sect' }, [
  el(ctx, 'div', { cls: 'sect-hd' }, [el(ctx, 'h2', { text: 'Annotations' })]),
  el(ctx, 'div', { cls: 'callout red' }, [
    el(ctx, 'b', { text: 'The annotation store could not be read. ' }),
    'This panel is empty because the request failed, not because nothing has been annotated: ' + ctx.state.digestError,
  ]),
])

const digestCount = (digest) => digest.total === 0
  ? 'nothing annotated yet'
  : digest.total + ' annotation' + (digest.total === 1 ? '' : 's') + ' · '
    + digest.runs_annotated + ' run' + (digest.runs_annotated === 1 ? '' : 's') + ' · '
    + digest.features_annotated + ' feature key' + (digest.features_annotated === 1 ? '' : 's') + ' · '
    + ['blocker', 'error', 'note'].filter((key) => digest.by_severity[key]).map((key) => digest.by_severity[key] + ' ' + key).join(' · ')

const digestDamage = (ctx, digest) => {
  const damaged = digest.unparsable_lines > 0 || (digest.unreadable && digest.unreadable.length > 0)
  if (!damaged) return null
  return el(ctx, 'div', { cls: 'callout amber' }, [
    el(ctx, 'b', { text: 'This total is short. ' }),
    (digest.unparsable_lines > 0 ? digest.unparsable_lines + ' line(s) could not be parsed. ' : '')
    + ((digest.unreadable || []).length > 0
      ? digest.unreadable.length + ' run file(s) could not be read: '
        + digest.unreadable.map((row) => row.feature + '/' + row.run_id + ' (' + row.error + ')').join(', ')
      : ''),
  ])
}

const emptyDigest = (ctx) => el(ctx, 'div', { cls: 'callout' }, [
  el(ctx, 'b', { text: 'No annotations yet. ' }),
  'Open a run and use its Annotations card. They are stored outside every run directory, under '
  + 'output/.annotations, so annotating a run never changes the evidence this page measures.',
])

export function annotationPanel(ctx, onOpenRun) {
  // A failed fetch is stated, not swallowed. An absent panel and an empty store
  // look identical, and only one of them means the tool stopped working.
  if (ctx.state.digestError) return digestErrorPanel(ctx)
  const digest = ctx.state.digest
  if (!digest) return null
  return el(ctx, 'div', { cls: 'sect' }, [
    el(ctx, 'div', { cls: 'sect-hd' }, [
      el(ctx, 'h2', { text: 'Annotations' }),
      el(ctx, 'span', { cls: 'cnt', text: digestCount(digest) }),
    ]),
    digestDamage(ctx, digest),
    digest.total === 0
      ? emptyDigest(ctx)
      : el(ctx, 'div', { cls: 'anno-list' }, digest.entries.map((row) => digestRow(ctx, row, onOpenRun))),
  ])
}
