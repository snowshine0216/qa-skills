import { loud } from '../core/api.mjs'
import { $, clear, dot, el, tag } from '../core/dom.mjs'
import { bytes, num, stamp } from '../core/format.mjs'
import { statusTone } from '../core/status.mjs'
import { trialBadges, trialCoordinate } from './run-banners.mjs'
import { annotationTag } from './annotations-digest.mjs'

export function admissionCell(ctx, run) {
  if (run.admitted) return el(ctx, 'td', {}, [tag(ctx, 'admitted', 'green')])
  return el(ctx, 'td', { title: run.admission.reason || '' }, [
    tag(ctx, run.admission.label, run.admission.verdict === 'unstamped' ? null : 'amber'),
  ])
}

const timelineRow = (ctx, run, onOpen) => el(ctx, 'tr', {
  cls: 'clickable' + (run.admitted ? '' : ' unstamped'),
  on: { click: loud(ctx, () => onOpen(run.skill, run.feature, run.run_id)) },
}, [
  el(ctx, 'td', {}, [dot(ctx, run.gate_verdict === 'fail' || run.status === 'unknown' ? 'bad' : run.status === 'abandoned' ? 'warn' : 'ok')]),
  el(ctx, 'td', {}, [el(ctx, 'span', { cls: 'skill-badge', text: run.skill })]),
  el(ctx, 'td', { cls: 'key' }, [
    el(ctx, 'div', { cls: 'run-key-line' }, [run.run_id, annotationTag(ctx, run.annotations)]),
    trialCoordinate(run) ? el(ctx, 'div', { cls: 'trial-coordinate' }, [trialCoordinate(run), ...trialBadges(ctx, run).slice(0, 2)]) : null,
  ]),
  el(ctx, 'td', { cls: 'muted nowrap', text: stamp(ctx, run.started_at) }),
  el(ctx, 'td', { cls: 'muted nowrap', text: stamp(ctx, run.finalized_at) }),
  el(ctx, 'td', {}, [tag(ctx, run.status, statusTone(ctx, run.status))]),
  el(ctx, 'td', {}, run.indexed
    ? [tag(ctx, (run.gate_verdict || '?') + ' · ' + num(ctx, run.gate_violations) + 'v', run.gate_verdict === 'fail' ? 'red' : 'green')]
    : [tag(ctx, 'not indexed', 'amber')]),
  el(ctx, 'td', { cls: 'nowrap', text: run.version_label }),
  el(ctx, 'td', { cls: 'nowrap fainter', title: 'durable record size; ~100 KB budget, reported not enforced', text: bytes(ctx, run.durable_bytes) }),
  el(ctx, 'td', { cls: 'nowrap fainter', title: run.cohort_reason || '', text: run.cohort_key || '—' }),
  admissionCell(ctx, run),
])

const timelineHead = (ctx) => el(ctx, 'thead', {}, [el(ctx, 'tr', {}, [
  el(ctx, 'th', { style: 'width:20px' }), el(ctx, 'th', { text: 'Skill' }),
  el(ctx, 'th', { text: 'Run ID' }), el(ctx, 'th', { text: 'Started' }),
  el(ctx, 'th', { text: 'Finalized' }), el(ctx, 'th', { text: 'Status' }),
  el(ctx, 'th', { text: 'Completeness gate' }), el(ctx, 'th', { text: 'Version' }),
  el(ctx, 'th', { text: 'Record' }), el(ctx, 'th', { text: 'Cohort' }),
  el(ctx, 'th', { text: 'Metrics' }),
])])

const excludedNotice = (ctx, view) => {
  const excluded = view.runs.length - view.population
  if (!excluded) return null
  return el(ctx, 'div', { cls: 'callout' }, [
    el(ctx, 'b', { text: 'Listed, not aggregated. ' }),
    excluded + ' of these ' + view.run_count + ' runs predate the provenance stamp, so they carry no VERSION and no git sha. '
    + 'They are shown in full — status, gate verdict, violation count — and left out of the population above. The floor is '
    + 'forward-only: VERSION bumps several times a day and non-monotonically, so it cannot be reconstructed from git. '
    + 'They are also not grouped with each other: a shared absence of evidence is not a shared generator.',
  ])
}

export function renderL1(ctx, onOpen) {
  const view = ctx.state.timeline
  const root = $(ctx, 'L1')
  const body = el(ctx, 'tbody', {}, view.runs.map((run) => timelineRow(ctx, run, onOpen)))
  const tracks = (view.skills || [{ skill: view.skill, run_count: view.run_count, population: view.population }])
    .map((track) => track.skill + ' ' + track.population + '/' + track.run_count).join(' · ')
  clear(ctx, root)
  root.appendChild(el(ctx, 'div', { cls: 'sect' }, [
    el(ctx, 'div', { cls: 'sect-hd' }, [
      el(ctx, 'h2', { text: view.feature + ' · run timeline' }),
      el(ctx, 'span', { cls: 'cnt', text: view.run_count + ' runs across ' + (view.skills ? view.skills.length : 1) + ' skill'
        + (view.skills && view.skills.length !== 1 ? 's' : '') + ' · population by skill: ' + tracks }),
    ]),
    excludedNotice(ctx, view),
    el(ctx, 'div', { cls: 'tbl-wrap' }, [el(ctx, 'table', {}, [timelineHead(ctx), body])]),
  ]))
}
