import { bind } from '../core/context.mjs'
import { el, tag } from '../core/dom.mjs'
import { dur, stamp, lifecycleSourceLabel, timingSourceLabel } from '../core/format.mjs'
import { annotateButton } from './annotations-popover.mjs'
import { annotationRow } from './annotations.mjs'

export const DISPOSITION_STYLE = {
  not_run: { cls: 'notrun', dot: 'skip', pill: 'not run', pillCls: null },
  closed_clean: { cls: 'clean', dot: 'ok', pill: 'closed', pillCls: 'green' },
  closed_recovered: { cls: 'recovered', dot: 'ok', pill: 'recovered', pillCls: 'green' },
  closed_with_recorded_errors: { cls: 'errored', dot: 'warn', pill: 'closed', pillCls: 'amber' },
  failed: { cls: 'failed', dot: 'bad', pill: 'failed', pillCls: 'red' },
  paused: { cls: 'errored', dot: 'warn', pill: 'paused', pillCls: 'amber' },
  halted: { cls: 'errored', dot: 'warn', pill: 'halted', pillCls: 'amber' },
  untraced: { cls: 'errored', dot: 'warn', pill: 'untraced', pillCls: 'amber' },
  skipped: { cls: 'notrun', dot: 'skip', pill: 'skipped', pillCls: null },
}

export const styleOf = (ctx, phase) => DISPOSITION_STYLE[phase.disposition] || DISPOSITION_STYLE.closed_clean

export function annotationsAt(ctx, kind, ref) {
  const store = ctx.state.annotations
  if (!store || !store.by_target) return []
  return store.by_target[kind + ':' + (ref === null || ref === undefined ? '' : ref)] || []
}

export function errorBlock(ctx, run, failure, onAnnotate) {
  const ref = failure.key + '@' + failure.ts
  const notes = annotationsAt(ctx, 'error', ref)
  return el(ctx, 'div', { cls: 'err' }, [
    el(ctx, 'div', { cls: 'err-hd' }, [
      annotateButton(ctx, run, { kind: 'error', ref, label: String(failure.error || '').slice(0, 60) }, onAnnotate),
      el(ctx, 'span', { cls: 'when', text: stamp(ctx, failure.ts) + '  ·  ' + failure.key }),
      el(ctx, 'span', { cls: 'spacer' }),
    ]),
    el(ctx, 'pre', { text: failure.error }),
    ...notes.map((note) => annotationRow(ctx, run, note, onAnnotate)),
  ])
}

export function gateFailureBlock(ctx, failure) {
  return el(ctx, 'div', { cls: 'err' }, [
    el(ctx, 'span', { cls: 'when', text: stamp(ctx, failure.ts) + '  ·  ' + failure.key }),
    el(ctx, 'div', {}, [tag(ctx, failure.gate, 'red')]),
    el(ctx, 'ul', {}, (failure.violations || []).map((violation) => el(ctx, 'li', { text: violation }))),
  ])
}

const attemptTimingSource = (ctx, attempt) => timingSourceLabel(ctx, attempt.timing_source)
const attemptLifecycleSource = (ctx, attempt) => lifecycleSourceLabel(ctx, attempt.lifecycle_source)

const attemptStandingBadge = (ctx, attempt, next) => {
  // The successor's OWN number, never `attempt + 1`. Attempt numbers come off
  // the cost tracker and a hand-edited report can carry a gap or a null, which
  // arithmetic turns into "re-spawned as attempt 1" (plausible and false) or
  // "attempt NaN". If there is no successor to name, the badge does not name one.
  const successor = next && typeof next.attempt === 'number' ? next.attempt : null
  return attempt.standing === 'final'
    ? tag(ctx, 'final attempt — this is the one that stood', 'green')
    : tag(ctx, successor === null ? 'superseded' : 'superseded — re-spawned as attempt ' + successor, 'amber')
}

const attemptHeader = (ctx, attempt, next) => el(ctx, 'div', { cls: 'att-hd' }, [
  el(ctx, 'span', { cls: 'key', text: 'attempt ' + attempt.attempt }),
  tag(ctx, attempt.outcome),
  attempt.lifecycle_source ? tag(ctx, attempt.lifecycle_source) : null,
  attemptStandingBadge(ctx, attempt, next),
  el(ctx, 'span', { cls: 'spacer' }),
  el(ctx, 'span', { cls: 'fainter', text: dur(ctx, attempt.duration_ms) + ' · ' + attemptTimingSource(ctx, attempt) }),
])

const attemptKv = (ctx, attempt) => el(ctx, 'dl', { cls: 'kv' }, [
  el(ctx, 'dt', { text: 'gates' }),
  el(ctx, 'dd', {}, [
    tag(ctx, attempt.gates.pass + ' pass', attempt.gates.pass > 0 ? 'green' : null),
    ' ',
    tag(ctx, attempt.gates.fail + ' fail', attempt.gates.fail > 0 ? 'red' : null),
    attempt.gates.not_yet_evaluated > 0 ? el(ctx, 'span', {}, [' ', tag(ctx, attempt.gates.not_yet_evaluated + ' not yet evaluated')]) : null,
  ]),
  el(ctx, 'dt', { text: 'steps' }),
  el(ctx, 'dd', { text: attempt.steps.ok + ' ok · ' + attempt.steps.failed + ' failed · ' + attempt.steps.skipped + ' skipped' }),
  el(ctx, 'dt', { text: 'artifacts' }),
  el(ctx, 'dd', { text: attempt.artifact_counts.declared_in + ' in · ' + attempt.artifact_counts.declared_out + ' out · ' + attempt.artifact_counts.missing_out + ' missing' }),
  el(ctx, 'dt', { text: 'llm calls' }),
  el(ctx, 'dd', { text: attempt.llm_calls.length ? attempt.llm_calls.map((call) => (call.agent_name || 'unnamed') + (call.model ? ' (' + call.model + ')' : '')).join(', ') : '—' }),
  el(ctx, 'dt', { text: 'started' }),
  el(ctx, 'dd', { text: stamp(ctx, attempt.opened_at) }),
  el(ctx, 'dt', { text: 'ended' }),
  el(ctx, 'dd', { text: stamp(ctx, attempt.ended_at) }),
  el(ctx, 'dt', { text: 'lifecycle source' }),
  el(ctx, 'dd', { text: attemptLifecycleSource(ctx, attempt) }),
  el(ctx, 'dt', { text: 'timing source' }),
  el(ctx, 'dd', { text: attemptTimingSource(ctx, attempt) }),
])

const attemptFailureBlocks = (ctx, run, attempt, onAnnotate) => [
  attempt.gate_failures.length ? el(ctx, 'div', { cls: 'blk' }, [
    el(ctx, 'h4', { text: 'gate failures on this attempt' }),
  ].concat(attempt.gate_failures.map(bind(ctx, gateFailureBlock)))) : null,
  attempt.failures.length ? el(ctx, 'div', { cls: 'blk' }, [
    el(ctx, 'h4', { text: 'errors recorded on this attempt' }),
  ].concat(attempt.failures.map((failure) => errorBlock(ctx, run, failure, onAnnotate)))) : null,
]

export function attemptBlock(ctx, run, phase, attempt, next, onAnnotate) {
  return el(ctx, 'div', { cls: 'att' + (attempt.standing === 'superseded' ? ' superseded' : '') }, [
    attemptHeader(ctx, attempt, next),
    el(ctx, 'div', { cls: 'att-bd' }, [
      attemptKv(ctx, attempt),
      ...attemptFailureBlocks(ctx, run, attempt, onAnnotate),
    ]),
  ])
}
