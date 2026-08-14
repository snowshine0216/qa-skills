import { dot, el, tag } from '../core/dom.mjs'
import { compactNum, dur, timingSourceLabel } from '../core/format.mjs'
import { agentOutputsBlock, executionModeBlock, llmBlock, paramsBlock, promptsBlock } from './agent-calls.mjs'
import { annotateButton } from './annotations-popover.mjs'
import { annotationRow } from './annotations.mjs'
import { fileList } from './artifact-links.mjs'
import { annotationsAt, attemptBlock, styleOf } from './attempt-detail.mjs'
import { wikiGenerationBlock } from './wiki-generation.mjs'
import { wikiRetrievalBlock } from './wiki-retrieval.mjs'

const phaseChips = (ctx, phase, style, notes) => [
  notes.length ? tag(ctx, '✎ ' + notes.length, notes.some((note) => note.severity !== 'note') ? 'red' : 'cyan') : null,
  el(ctx, 'span', { cls: 'fainter', text: phase.totals.attempts + (phase.totals.attempts === 1 ? ' attempt' : ' attempts') }),
  phase.recovery ? tag(ctx, phase.recovery.first_attempt.fail + ' → ' + phase.recovery.final_attempt.fail + ' gate failures', 'green') : null,
  phase.totals.errors_recorded > 0 ? tag(ctx, phase.totals.errors_recorded + ' recorded', 'amber') : null,
  phase.outstanding_count > 0 ? tag(ctx, phase.outstanding_count + ' outstanding', 'red') : null,
  tag(ctx, style.pill, style.pillCls),
].filter(Boolean)

const phaseTimingSourceLabel = (ctx, phase) => {
  const sources = phase.attempts.map((attempt) => attempt.timing_source)
  if (sources.length === 0 || sources.some((source) => !source || source === 'unavailable')) {
    return timingSourceLabel(ctx, null)
  }
  const recorded = [...new Set(sources)]
  return recorded.length === 1
    ? timingSourceLabel(ctx, recorded[0])
    : 'mixed sources: ' + recorded.map((source) => timingSourceLabel(ctx, source)).join(' + ')
}

const tokenHeadline = (ctx, phase) => {
  if (phase.llm_calls.length === 0) return '0 tokens'
  if (typeof phase.tokens_total !== 'number') return 'tokens unmeasured'
  if (phase.tokens_total === 0 && phase.unmeasured_call_count === 0) return 'tokens measured: 0'
  const lowerBound = compactNum(ctx, phase.tokens_total) + ' tokens'
  return phase.unmeasured_call_count > 0
    ? 'at least ' + lowerBound + ' · ' + phase.unmeasured_call_count
      + (phase.unmeasured_call_count === 1 ? ' call unmeasured' : ' calls unmeasured')
    : lowerBound
}

const phaseAccounting = (ctx, phase) => {
  const wall = typeof phase.wall_time_ms === 'number' ? 'wall ' + dur(ctx, phase.wall_time_ms) : 'wall time unmeasured'
  const source = typeof phase.wall_time_ms === 'number'
    ? phaseTimingSourceLabel(ctx, phase)
    : phase.wall_time_reason
  return el(ctx, 'span', { cls: 'fainter', title: phase.wall_time_reason || '' }, [
    ' · ' + wall + ' · ' + tokenHeadline(ctx, phase),
    source ? ' · ' + source : '',
  ])
}

const phaseHeader = (ctx, node, run, phase, style, notes, onAnnotate) => el(ctx, 'div', {
  cls: 'ph-hd',
  on: { click: () => node.classList.toggle('open') },
}, [
  annotateButton(ctx, run, { kind: 'phase', ref: phase.stage, label: phase.label }, onAnnotate),
  el(ctx, 'span', { cls: 'caret', text: '▶' }),
  el(ctx, 'span', { cls: 'nm', text: phase.label === phase.stage ? '' : phase.label }),
  el(ctx, 'span', { cls: 'stg' }, [dot(ctx, style.dot), phase.stage]),
  el(ctx, 'span', { cls: 'said' }, [phase.disposition_label, phaseAccounting(ctx, phase)]),
  el(ctx, 'span', { cls: 'chips' }, phaseChips(ctx, phase, style, notes)),
])

const recoveryNotice = (ctx, phase) => {
  if (!phase.recovery) return null
  const { recovery } = phase
  const firstFailing = phase.attempts.find((attempt) => attempt.had_failures)
  const text = 'Attempt ' + (firstFailing ? firstFailing.attempt : 1) + ' passed ' + recovery.first_attempt.pass
    + ' gates and failed ' + recovery.first_attempt.fail + '. The validators rejected it and the phase re-spawned; '
    + 'attempt ' + recovery.resolved_on_attempt + ' passed ' + recovery.final_attempt.pass + ' gates and failed '
    + recovery.final_attempt.fail + '. The ' + recovery.cleared_gate_failures + ' gate failures below belong to the '
    + 'superseded round and were cleared — a phase’s outcome is its last attempt’s, not its worst attempt’s.'
  return el(ctx, 'div', { cls: 'callout' }, [el(ctx, 'b', { text: 'This phase recovered. ' }), text])
}

const outstandingBlock = (ctx, phase) => phase.outstanding_count > 0 ? el(ctx, 'div', { cls: 'blk' }, [
  el(ctx, 'h4', { text: 'still outstanding at finalize — completeness violations' }),
  ...phase.outstanding.map((violation) => el(ctx, 'div', { cls: 'err out' }, [
    el(ctx, 'span', { cls: 'when', text: violation.type + '  ·  ' + violation.gate }),
    el(ctx, 'pre', { text: violation.detail }),
  ])),
]) : null

const phaseNotices = (ctx, run, phase, notes, onAnnotate) => [
  phase.note ? el(ctx, 'p', { cls: 'note', text: phase.note }) : null,
  ...notes.map((note) => annotationRow(ctx, run, note, onAnnotate)),
  phase.disposition === 'not_run' ? el(ctx, 'div', { cls: 'callout' }, [
    el(ctx, 'b', { text: 'Not run is not a failure. ' }), phase.not_run_reason,
  ]) : null,
  phase.disposition === 'not_reserved' ? el(ctx, 'div', { cls: 'callout' }, [
    el(ctx, 'b', { text: 'Not reserved. ' }), phase.not_reserved_reason,
  ]) : null,
  recoveryNotice(ctx, phase),
  phase.return_resolution ? el(ctx, 'div', { cls: 'callout' }, [
    el(ctx, 'b', { text: 'Return request resolved. ' }),
    phase.return_resolution.target + ' is a ' + phase.return_resolution.reason + '.',
  ]) : null,
  phase.closure_context?.mode === 'carried_evidence' ? el(ctx, 'div', { cls: 'callout' }, [
    el(ctx, 'b', { text: 'Closed using carried evidence. ' }),
    phase.closure_context.reason + (phase.closure_context.source_run_id ? ' Source run: ' + phase.closure_context.source_run_id + '.' : '.'),
  ]) : null,
  outstandingBlock(ctx, phase),
  phase.stage === 'phase0' ? wikiRetrievalBlock(ctx, run) : null,
  phase.stage === 'phase7' ? wikiGenerationBlock(ctx, run) : null,
].filter(Boolean)

const declaredCounts = (phase) => phase.attempts.reduce((totals, attempt) => ({
  in: totals.in + attempt.artifact_counts.declared_in,
  out: totals.out + attempt.artifact_counts.declared_out,
}), { in: 0, out: 0 })

const phaseIoBlock = (ctx, run, phase) => {
  const declared = declaredCounts(phase)
  return el(ctx, 'div', { cls: 'blk io' }, [
    el(ctx, 'div', {}, [
      el(ctx, 'h4', { text: 'inputs' }), paramsBlock(ctx, phase.invocation),
      el(ctx, 'h5', { cls: 'sub-h', text: 'files declared in' }),
      fileList(ctx, run, phase.artifacts.in, 'no input files declared', declared.in),
      promptsBlock(ctx, run, phase.prompts),
    ]),
    el(ctx, 'div', {}, [
      el(ctx, 'h4', { text: 'outputs' }),
      el(ctx, 'h5', { cls: 'sub-h', text: 'files declared out' }),
      fileList(ctx, run, phase.artifacts.out, 'no declared outputs', declared.out),
      agentOutputsBlock(ctx, run, phase.agent_outputs),
    ]),
  ])
}

const stepsBlock = (ctx, phase) => phase.steps.length ? el(ctx, 'div', { cls: 'blk' }, [
  el(ctx, 'h4', { text: 'steps that did not run to completion' }),
  el(ctx, 'ul', { cls: 'flist' }, phase.steps.map((step) => el(ctx, 'li', {}, [
    el(ctx, 'span', { cls: 'key', text: step.step }),
    tag(ctx, step.status, step.status === 'failed' ? 'red' : 'amber'),
    el(ctx, 'span', { cls: 'muted', text: step.sample_reason || step.outcome_code || 'no reason recorded' }),
  ]))),
]) : null

const attemptsBlock = (ctx, run, phase, onAnnotate) => phase.attempts.length ? el(ctx, 'div', { cls: 'blk' }, [
  el(ctx, 'h4', { text: 'attempts, oldest first' }),
  ...phase.attempts.map((attempt, position) => attemptBlock(ctx, run, phase, attempt, phase.attempts[position + 1], onAnnotate)),
]) : null

const phaseActivity = (ctx, run, phase, onAnnotate) => [
  stepsBlock(ctx, phase),
  attemptsBlock(ctx, run, phase, onAnnotate),
  executionModeBlock(ctx, phase),
  phase.llm_calls.length ? el(ctx, 'div', { cls: 'blk' }, [
    el(ctx, 'h4', { text: 'agent calls' }), llmBlock(ctx, run, phase.llm_calls),
  ]) : null,
].filter(Boolean)

export function phaseRow(ctx, run, phase, onAnnotate) {
  const style = styleOf(ctx, phase)
  const notes = annotationsAt(ctx, 'phase', phase.stage)
  const node = el(ctx, 'div', { cls: 'ph ' + style.cls, 'data-stage': phase.stage, 'data-disposition': phase.disposition })
  const body = el(ctx, 'div', { cls: 'ph-bd' }, [
    ...phaseNotices(ctx, run, phase, notes, onAnnotate),
    phaseIoBlock(ctx, run, phase),
    ...phaseActivity(ctx, run, phase, onAnnotate),
  ])
  node.append(phaseHeader(ctx, node, run, phase, style, notes, onAnnotate), body)
  return node
}
