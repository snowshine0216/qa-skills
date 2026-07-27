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
