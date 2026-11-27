// `claude -p --output-format json` result fixtures, shaped like the files scheduled.sh saves under
// output/automation-review/logs/sessions/ (the same keys; the result text is never read).
const modelUsage = (input, output, cacheRead, cacheCreation, costUSD) => ({
  inputTokens: input, outputTokens: output, cacheReadInputTokens: cacheRead, cacheCreationInputTokens: cacheCreation,
  webSearchRequests: 0, costUSD, contextWindow: 200000, maxOutputTokens: 32000, thinkingTokens: 0,
})

/** One scheduled session's JSON; override any field. */
export const sessionJson = (over = {}) => ({
  type: 'result', subtype: 'success', is_error: false, duration_ms: 219556, duration_api_ms: 536650, num_turns: 12,
  result: 'Session finished (free text, never read).', stop_reason: 'end_turn', session_id: 'sched-a-1',
  total_cost_usd: 3.16, usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 30, cache_creation_input_tokens: 40 },
  modelUsage: { 'claude-opus-5-5': modelUsage(100, 200, 300, 400, 2.5), 'claude-sonnet-5-5': modelUsage(1, 2, 3, 4, 0.66) },
  permission_denials: [], uuid: 'u-1',
  ...over,
})

/** The token total of the default fixture's modelUsage (both models, four fields each). */
export const FIXTURE_TOKEN_TOTAL = 100 + 200 + 300 + 400 + 1 + 2 + 3 + 4
