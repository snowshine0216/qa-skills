// skills/qa-browser-test/scripts/lib/defect-detection/defectCandidateContract.mjs
// THE C3 LANDING ZONE: the one place that names the result-contract field a C3 executor
// emits into, the prose describing it, the example spliced into the result shape, and the
// reader that turns what an executor wrote back into ErrorSignal[]. Pure; no I/O.
//
// WHY IT EXISTS. The C3 block instructed the executor to "emit any surviving error as a
// product-defect candidate ... a console JS exception -> source:"console"; a network
// status>=400 or refused request -> source:"network"" — and the result contract the SAME
// prompt mandates had no such field and no candidate array. Repo-wide grep for
// `defect_candidate` returned zero production hits. So a CONFORMING executor could not
// emit what C3 asked for; the best move available was free-text `observations[]`, which
// is what two real dispatches (twelfth and thirteenth passes) actually did, correctly.
// Both were read as "no unexpected error existed"; the real cause was nowhere to put one.
//
// WHY NOT `errors[].code = "OTHER"`. That is the closed enum's escape hatch and it
// discards the CHANNEL, which is the single fact C3 exists to record — a console
// exception and a failed request are different findings with different owners, and
// `OTHER` calls them the same thing. It also puts a report-only observation into the
// array that decides a scenario's pass/fail, which C3 explicitly must not do.
//
// WHY THE ErrorSignal SHAPE, VERBATIM. `errorSignal.mjs` already defines
// {channel,level,url,status,message,ts}, and `errorChannel.mjs`'s dedup / allowlist /
// intermittency logic already consumes exactly that. Reusing it means the schema an
// executor is asked for and the schema the detection logic reads are ONE definition
// rather than two independent guesses that agree until the day they do not — which is
// how this channel came to be severed in the middle in the first place.
import { coerceErrorSignal, ERROR_SIGNAL_CHANNELS } from './errorSignal.mjs'

export const DEFECT_CANDIDATE_FIELD = 'defect_candidates'
export const DEFECT_CANDIDATE_CHANNELS = ERROR_SIGNAL_CHANNELS

const typeNameOf = (value) => (Array.isArray(value) ? 'array' : typeof value)
const failure = (candidateIndex, detail, code = 'DEFECT_CANDIDATE_MALFORMED') => ({
  code,
  candidate_index: candidateIndex,
  detail,
})

function inspectCandidate(raw, candidateIndex) {
  const source = raw?.source ?? raw?.channel
  if (raw?.source != null && raw?.channel != null && raw.source !== raw.channel) {
    return { candidate: null, signal: null, failure: failure(candidateIndex, 'source and channel disagree') }
  }
  if (!DEFECT_CANDIDATE_CHANNELS.includes(source)) {
    return {
      candidate: null,
      signal: null,
      failure: failure(candidateIndex, 'source/channel must be console or network'),
    }
  }
  const signal = coerceErrorSignal({ ...raw, channel: source })
  if (!signal) {
    return {
      candidate: null,
      signal: null,
      failure: failure(candidateIndex, 'candidate must carry a non-empty url or message'),
    }
  }
  return { candidate: { source, ...signal }, signal, failure: null }
}

/**
 * Pure: normalize valid raw entries and retain an attributable failure for every invalid
 * one. Absence is the legacy result shape and is not a failure.
 */
export function inspectDefectCandidates(result) {
  const raw = result?.[DEFECT_CANDIDATE_FIELD]
  if (raw === undefined || raw === null) {
    return { rawCount: 0, candidates: [], signals: [], failures: [] }
  }
  if (!Array.isArray(raw)) {
    return {
      rawCount: 0,
      candidates: [],
      signals: [],
      failures: [failure(
        null,
        `${DEFECT_CANDIDATE_FIELD} must be an array, got ${typeNameOf(raw)}`,
        'DEFECT_CANDIDATE_FIELD_MALFORMED',
      )],
    }
  }
  const inspected = raw.map(inspectCandidate)
  return {
    rawCount: raw.length,
    candidates: inspected.flatMap((entry) => entry.candidate ? [entry.candidate] : []),
    signals: inspected.flatMap((entry) => entry.signal ? [entry.signal] : []),
    failures: inspected.flatMap((entry) => entry.failure ? [entry.failure] : []),
  }
}

/**
 * Pure: every candidate an executor wrote, as ErrorSignal[]. Anything unusable is
 * omitted from this compatibility projection; Stage 8 uses inspectDefectCandidates so
 * the corresponding failure remains visible.
 */
export function readDefectCandidates(result) {
  return inspectDefectCandidates(result).signals
}

/** Pure: the prose defining the field, for the executor prompt's Output contract. */
export function defectCandidateContractProse() {
  return `\`${DEFECT_CANDIDATE_FIELD}\` is where the C3 error-channel loop above puts what it
found — one entry per surviving error, report-only, and NEVER a reason to fail a step. Each
entry carries \`source\` and \`channel\` with the same value
(\`${DEFECT_CANDIDATE_CHANNELS.join('\` or \`')}\` — where the failure was seen), \`level\`
(\`error\` or \`warning\`), \`url\`
(the request url, or the source url of a console error; \`""\` when there is none), \`status\`
(the HTTP status, or \`null\` for a console error and for a refused request), \`message\` and
\`ts\` (your capture-order index — any monotonic number is fine). Do NOT put these in
\`errors[]\`: that array decides the scenario's status and its closed \`code\` enum has nowhere
to record which channel saw the error. Emit every candidate; do not dedup, and do not judge
whether it is "really" a defect — dedup and triage happen once, downstream, at Stage 8/9.
An empty array is the right answer when the channels were quiet.`
}

/**
 * Pure: the `defect_candidates[]` example spliced into the result-shape JSON.
 *
 * BOTH channels are shown, deliberately. An example is what an executor copies — the
 * five unresolvable screenshot citations this contract's sibling block was rewritten to
 * fix all came from the one field that had no example — so showing only a console entry
 * would quietly teach that a 404 belongs somewhere else.
 */
export function defectCandidateShapeExample() {
  return `  "${DEFECT_CANDIDATE_FIELD}": [
    {
      "source": "network",
      "channel": "network",
      "level": "error",
      "url": "https://env.example/MicroStrategyLibrary/static/mstr-vi-react-105.js",
      "status": 404,
      "message": "Not Found",
      "ts": 12
    },
    {
      "source": "console",
      "channel": "console",
      "level": "error",
      "url": "",
      "status": null,
      "message": "TypeError: Cannot read properties of undefined (reading 'render')",
      "ts": 3
    }
  ],`
}
