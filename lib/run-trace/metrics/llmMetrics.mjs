// LLM metrics — PURE.
//
// A token total is only ever summed over calls that MEASURED tokens, and the
// number of calls that did not is reported alongside it as its own metric. That
// is the only honest shape: a partial sum presented as a total silently
// understates cost, and refusing to sum at all throws away what was measured.
//
// The three states are kept apart deliberately:
//
//   no calls at all          measured(0) — the run made none, which is a fact
//   some calls measured      measured(sum) + llm_tokens_unmeasured_calls > 0
//   calls, none measured     unmeasurable — every call is a hole, so is the sum
//
// A `dispatched`-only call is the "LLM calls with no output" case: node emitted
// the manifest and exited, and no resumed process ever recorded a completion.
import { isUnmeasurable, measured, unmeasurable } from '../schema.mjs'

const ZERO = { input: 0, output: 0, total: 0 }
const TOKEN_SOURCES = new Set([
  'reported', 'exact', 'estimated', 'estimated_chars_div_4', 'estimated_backfill',
  'agent_reported', 'mixed', 'not_reported', 'none',
])

const numeric = (value) => (Number.isFinite(value) ? value : 0)

function measuredTokenCalls(calls) {
  return calls.filter((call) => call.tokens && !isUnmeasurable(call.tokens) && call.tokens.value)
}

function sumTokens(calls) {
  if (calls.length === 0) return { ...ZERO }
  return calls.reduce((total, call) => {
    const tokens = call.tokens.value
    const input = total.input + numeric(tokens.input)
    const output = total.output + numeric(tokens.output)
    return { input, output, total: input + output }
  }, { ...ZERO })
}

function tokenTotal(calls) {
  const measuredCalls = measuredTokenCalls(calls)
  if (calls.length === 0) return measured({ ...ZERO })
  if (measuredCalls.length === 0) {
    return unmeasurable(`${calls.length} llm call(s) recorded and none of them sourced a token count; `
      + 'summing them would report zero cost for calls that certainly cost something')
  }
  return measured(sumTokens(measuredCalls))
}

/**
 * Pure: where llm_tokens_total actually came from.
 *
 * The 2026-07-24 BCIN-8194 run reported 144,646 tokens against a harness-measured
 * ~2,579,769 — off by 17.8x, because every subagent's `## Usage` block came back
 * zeroed and the estimator can only see prompt and output BYTES, never the
 * subagent's real context. The per-call records were honest (`token_source:
 * estimated`); the aggregate was not, so the total read as measured.
 *
 * This travels beside the total precisely so no consumer can render one without
 * the other. `mixed` is deliberately its own value rather than collapsing to
 * `estimated`: a partly-reported total is a different (and more misleading)
 * object than a wholly-estimated one.
 */
function tokenSourceBadge(calls) {
  if (calls.length === 0) return measured('none')
  const sources = new Set(measuredTokenCalls(calls).map((call) => call.token_source).filter(Boolean))
  if (sources.size === 0) {
    return unmeasurable(`${calls.length} llm call(s) recorded and none of them sourced a token count; `
      + 'there is no total to badge')
  }
  const unknown = [...sources].filter((source) => !TOKEN_SOURCES.has(source))
  if (unknown.length > 0) {
    return unmeasurable(`token source label(s) are not allow-listed: ${unknown.join(', ')}`)
  }
  return measured(sources.size === 1 ? [...sources][0] : 'mixed')
}

export const LLM_METRICS = Object.freeze([
  {
    id: 'llm_calls_total',
    describe: 'distinct calls after folding the dispatch and completion halves by call_id',
    extract: ({ calls }) => measured(calls.length),
  },
  {
    id: 'llm_calls_without_output',
    describe: 'calls dispatched that no resumed process ever recorded a completion for',
    extract: ({ calls }) => measured(calls.filter((call) => call.lifecycle === 'dispatched').length),
  },
  {
    id: 'llm_tokens_total',
    describe: 'input/output/total summed over calls that measured tokens — never over ones that did not',
    extract: ({ calls }) => tokenTotal(calls),
  },
  {
    id: 'llm_tokens_source',
    describe: 'where llm_tokens_total came from — reported | estimated | mixed | none; never render the total without it',
    extract: ({ calls }) => tokenSourceBadge(calls),
  },
  {
    id: 'llm_tokens_unmeasured_calls',
    describe: 'how partial llm_tokens_total is: calls contributing nothing because nothing was sourced',
    extract: ({ calls }) => measured(calls.length - measuredTokenCalls(calls).length),
  },
  {
    id: 'llm_calls_with_declared_model',
    describe: 'calls whose model came from a .agent.md declaration rather than being inherited',
    extract: ({ calls }) => measured(calls.filter((call) => call.model_source === 'declared').length),
  },
])
