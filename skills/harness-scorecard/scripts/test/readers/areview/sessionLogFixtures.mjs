// Scheduled-session fixtures copied in shape from output/automation-review/logs/sessions/*.json (a
// `claude -p --output-format json` result) and registry/schedule-log.jsonl lines (2026-11-19).
export const SECRET = 'do-not-leak result text'

const modelUsage = (input, output, cacheRead, cacheCreation, costUSD) => ({
  inputTokens: input, outputTokens: output, cacheReadInputTokens: cacheRead, cacheCreationInputTokens: cacheCreation,
  webSearchRequests: 0, costUSD, contextWindow: 1000000, maxOutputTokens: 128000, thinkingTokens: 10,
  cacheCreationEphemeral5mInputTokens: 0, cacheCreationEphemeral1hInputTokens: cacheCreation, provider: 'firstParty', costBasis: 'list',
})

// opus 1.0 + sonnet 2.0 = $3.00 by default; tokens: input 30, output 300, cacheRead 3000, cacheCreation 30000.
export const sessionJson = ({ sessionId, cost = 3, isError = false, durationMs = 219556, apiMs = 536650 } = {}) => ({
  duration_api_ms: apiMs, stop_reason: 'end_turn', session_id: sessionId, total_cost_usd: cost,
  usage: { input_tokens: 10, cache_creation_input_tokens: 10000, cache_read_input_tokens: 1000, output_tokens: 100, service_tier: 'standard' },
  modelUsage: {
    'claude-opus-5-5': modelUsage(10, 100, 1000, 10000, 1),
    'claude-sonnet-5-5': modelUsage(20, 200, 2000, 20000, 2),
  },
  permission_denials: [], terminal_reason: 'completed',
  subagent_stats: { spawned: 20, completed: 20, failed: 0, by_type: { 'automation-review-judge': 19, 'automation-review-synth': 1 } },
  is_error: isError, num_turns: 27, subtype: isError ? 'error_during_execution' : 'success', result: SECRET,
  type: 'result', duration_ms: durationMs, uuid: '895f25a0-24dc-4b81-b5ad-4f4c1124a2b7',
})

export const scheduleLine = ({ runId = 'afternoon:2026-11-19', session, startedAt, endedAt, state = 'handed-off', extra = {} }) => ({
  slot: '2026-11-18T05:30:00Z', profile: 'afternoon', runId, session, startedAt, endedAt, state, exitCode: 0, ...extra,
})

// The file name scheduled.sh writes: <profile>-<UTC yyyymmddThhmmssZ>-<letter>.json.
export const logName = (startedAt, letter, profile = 'afternoon') => `${profile}-${startedAt.replace(/[-:]/g, '')}-${letter}.json`
