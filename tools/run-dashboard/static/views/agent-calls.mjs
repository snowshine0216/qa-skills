import { el, tag } from '../core/dom.mjs'
import {
  basename, bytes, dur, modelSourceLabel, num, receiptStatusLabel, timingSourceLabel, unmeasuredModelLabel,
} from '../core/format.mjs'
import { artifactAnchor } from './artifact-links.mjs'

export function paramsBlock(ctx, invocation) {
  if (!invocation || !invocation.measurable) {
    return el(ctx, 'div', {}, [
      el(ctx, 'h5', { cls: 'sub-h', text: 'parameters it was called with' }),
      el(ctx, 'p', { cls: 'none', text: (invocation && invocation.reason) || 'not recorded' }),
    ])
  }
  return el(ctx, 'div', {}, [
    el(ctx, 'h5', { cls: 'sub-h', text: 'parameters it was called with' }),
    el(ctx, 'p', { cls: 'entry', text: invocation.entry || '' }),
    el(ctx, 'dl', { cls: 'kv params' }, invocation.params.flatMap((param) => [
      el(ctx, 'dt', { text: param.key === 'executing_phase' ? 'executing phase'
        : param.key === 'state_phase_before_entry' ? 'state phase before entry' : param.key }),
      el(ctx, 'dd', { cls: 'val', text: param.value }),
    ])),
  ])
}

export function agentFileTable(ctx, run, rows) {
  const body = el(ctx, 'tbody')
  for (const row of rows) {
    body.appendChild(el(ctx, 'tr', {}, [
      el(ctx, 'td', { cls: 'agent', text: row.agent_name || 'unnamed' }),
      el(ctx, 'td', { cls: 'nowrap fainter', text: 'attempt ' + row.attempt }),
      el(ctx, 'td', {}, [
        artifactAnchor(ctx, run, row.path, basename(ctx, row.path)),
        typeof row.bytes === 'number' ? el(ctx, 'span', { cls: 'sz', text: bytes(ctx, row.bytes) }) : null,
      ]),
    ]))
  }
  return el(ctx, 'table', { cls: 'prompts' }, [
    el(ctx, 'thead', {}, [el(ctx, 'tr', {}, [
      el(ctx, 'th', { text: 'agent' }), el(ctx, 'th', { text: 'attempt' }), el(ctx, 'th', { text: 'file' }),
    ])]),
    body,
  ])
}

export function agentFileBlock(ctx, run, rows, heading) {
  if (!rows.length) return null
  return el(ctx, 'div', {}, [el(ctx, 'h5', { cls: 'sub-h', text: heading }), agentFileTable(ctx, run, rows)])
}

export function promptsBlock(ctx, run, prompts) {
  const rows = (prompts || []).flatMap((prompt) => [
    prompt.prompt_path
      ? { attempt: prompt.attempt, agent_name: prompt.agent_name, path: prompt.prompt_path, bytes: prompt.prompt_bytes }
      : null,
    prompt.manifest_path ? { attempt: prompt.attempt, agent_name: prompt.agent_name, path: prompt.manifest_path } : null,
  ].filter(Boolean))
  return agentFileBlock(ctx, run, rows, 'agent prompts dispatched from this phase')
}

export function agentOutputsBlock(ctx, run, outputs) {
  const rows = (outputs || [])
    .filter((output) => output.output_path)
    .map((output) => ({ attempt: output.attempt, agent_name: output.agent_name, path: output.output_path }))
  return agentFileBlock(ctx, run, rows, 'files subagents wrote back to this phase')
}

export function executionModeBlock(ctx, phase) {
  if (!phase.execution_mode) return null
  const steps = (phase.execution_steps || []).map((step) => el(ctx, 'li', {}, [
    el(ctx, 'span', { cls: 'key', text: step.name || 'unnamed step' }),
    step.counts ? el(ctx, 'span', { cls: 'muted', text: Object.entries(step.counts)
      .map(([name, value]) => name + ': ' + value).join(' · ') }) : null,
  ]))
  return el(ctx, 'div', { cls: 'blk' }, [
    el(ctx, 'h4', { text: 'execution mode' }),
    el(ctx, 'div', {}, [
      tag(ctx, phase.execution_mode, 'cyan'),
      phase.expected_llm_calls === null || phase.expected_llm_calls === undefined
        ? tag(ctx, 'LLM expectation not recorded', 'amber')
        : tag(ctx, phase.expected_llm_calls + ' LLM expected', phase.expected_llm_calls === 0 ? 'green' : null),
    ]),
    el(ctx, 'p', { cls: 'muted', text: phase.execution_mode_reason || 'no execution-mode reason recorded' }),
    steps.length ? el(ctx, 'ul', { cls: 'flist' }, steps) : null,
  ])
}

export function agentPathCell(ctx, run, path) {
  return path ? artifactAnchor(ctx, run, path, basename(ctx, path)) : el(ctx, 'span', { cls: 'fainter', text: '—' })
}

const measuredCell = (ctx, value, reason) => el(ctx, 'td', { cls: 'num' }, [
  value === null || value === undefined
    ? el(ctx, 'span', { cls: 'fainter', title: reason || '', text: 'unmeasured' })
    : el(ctx, 'span', { text: num(ctx, value) }),
])

const modelCell = (ctx, call) => call.model
  ? el(ctx, 'td', {}, [tag(ctx, call.model, 'cyan'), ' ', el(ctx, 'span', {
    cls: 'fainter', text: modelSourceLabel(ctx, call.model_source),
  }), receiptStatusLabel(ctx, call.receipt_status)
    ? el(ctx, 'span', { cls: 'fainter', text: ` · ${receiptStatusLabel(ctx, call.receipt_status)}` })
    : null])
  : el(ctx, 'td', {}, [el(ctx, 'span', {
    cls: 'fainter', title: call.model_reason || '',
    text: unmeasuredModelLabel(ctx, call.model_source, call.receipt_status),
  })])

const tokenCells = (ctx, call) => [
  measuredCell(ctx, call.tokens_input, call.tokens_reason),
  measuredCell(ctx, call.tokens_output, call.tokens_reason),
  measuredCell(ctx, call.tokens_total, call.tokens_reason),
  measuredCell(ctx, call.tokens_cache_read, call.tokens_reason),
  measuredCell(ctx, call.tokens_cache_creation, call.tokens_reason),
  el(ctx, 'td', {}, [call.token_source
    ? el(ctx, 'span', { text: call.token_source })
    : el(ctx, 'span', { cls: 'fainter', title: call.tokens_reason || '', text: 'unmeasured' })]),
]

const costCell = (ctx, call) => typeof call.cost_usd === 'number'
  ? el(ctx, 'td', { cls: 'num' }, [
    el(ctx, 'span', { text: '$' + call.cost_usd.toFixed(2) }),
    call.cost_status ? el(ctx, 'span', { cls: 'fainter', text: ' · ' + call.cost_status }) : null,
  ])
  : el(ctx, 'td', { cls: 'num' }, [el(ctx, 'span', {
    cls: 'fainter', title: call.cost_reason || '',
    text: call.cost_status === 'unavailable' ? 'unavailable' : '—',
  })])

const callHeaders = (ctx) => [
  el(ctx, 'th', { text: 'Attempt' }), el(ctx, 'th', { text: 'Agent' }), el(ctx, 'th', { text: 'Model' }),
  el(ctx, 'th', { cls: 'num', text: 'Input tokens' }), el(ctx, 'th', { cls: 'num', text: 'Output tokens' }),
  el(ctx, 'th', { cls: 'num', text: 'Input + output tokens' }), el(ctx, 'th', { cls: 'num', text: 'Cache read tokens' }),
  el(ctx, 'th', { cls: 'num', text: 'Cache creation tokens' }), el(ctx, 'th', { text: 'Token source' }),
  el(ctx, 'th', { cls: 'num', text: 'USD' }),
  el(ctx, 'th', { cls: 'num', text: 'Duration' }), el(ctx, 'th', { text: 'Lifecycle' }),
  el(ctx, 'th', { text: 'Prompt' }), el(ctx, 'th', { text: 'Manifest' }), el(ctx, 'th', { text: 'Output' }),
]

export function llmBlock(ctx, run, calls) {
  const body = el(ctx, 'tbody')
  for (const call of calls) {
    body.appendChild(el(ctx, 'tr', {}, [
      el(ctx, 'td', { cls: 'nowrap', text: 'attempt ' + call.attempt }),
      el(ctx, 'td', { text: call.agent_name || 'unnamed' }),
      modelCell(ctx, call),
      ...tokenCells(ctx, call),
      costCell(ctx, call),
      el(ctx, 'td', { cls: 'num nowrap', text: dur(ctx, call.duration_ms) + ' · ' + timingSourceLabel(ctx, call.timing_source) }),
      el(ctx, 'td', {}, [tag(ctx, call.lifecycle, call.lifecycle === 'dispatched' ? 'amber' : null)]),
      el(ctx, 'td', {}, [agentPathCell(ctx, run, call.prompt_path)]),
      el(ctx, 'td', {}, [agentPathCell(ctx, run, call.manifest_path)]),
      el(ctx, 'td', {}, [agentPathCell(ctx, run, call.output_path)]),
    ]))
  }
  return el(ctx, 'table', {}, [
    el(ctx, 'caption', { text: 'Input + output tokens total excludes cache read and cache creation usage.' }),
    el(ctx, 'thead', {}, [el(ctx, 'tr', {}, callHeaders(ctx))]),
    body,
  ])
}
