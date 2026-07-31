// skills/qa-artifact-map/scripts/lib/buildSummarizerPrompt.mjs
//
// Pure: build the task text for the qa-artifact-map-summarizer subagent. Embeds
// the narrative JSON output schema (matching render.mjs's expected
// {root_cause_by_file, cross_run_observations, retry_ceiling_flags} shape) and
// every non-`final`-status row already computed by classify.mjs/status.mjs,
// plus a focused pointer subset (halt markers, *_round_feedback.md files,
// .rejected-* archived attempts) — no separate file-discovery logic here.
import { basename } from 'node:path'

const schema = (inputDigest) => `{
  "input_digest": "${inputDigest}",
  "root_cause_by_file": { "<relPath>": "<1-3 sentence root-cause note>" },
  "cross_run_observations": ["<free-text pattern observed across the whole run>"],
  "retry_ceiling_flags": ["<relPath or note about a round/attempt count approaching or hitting a retry ceiling>"]
}`

const HALT_RE = /^halt_.*\.md$/
const ROUND_FEEDBACK_RE = /_round_feedback\.md$/
const REJECTED_RE = /\.rejected-\d{8}_\d{6}Z$/

const isNonFinal = (row) => row.status !== 'final'
const isHalt = (row) => HALT_RE.test(basename(row.relPath))
const isRoundFeedback = (row) => ROUND_FEEDBACK_RE.test(basename(row.relPath))
const isRejected = (row) => REJECTED_RE.test(basename(row.relPath))

function rowLine(row) {
  return `- ${JSON.stringify({ relPath: row.relPath, status: row.status, stage: row.stageId, type: row.typeLabel })}`
}

function section(title, rows) {
  return [
    `## ${title} (${rows.length})`,
    rows.length ? rows.map(rowLine).join('\n') : '(none)',
  ]
}

export function buildSummarizerPrompt({ issueKey, target, classifiedRows, outputFile, inputDigest }) {
  const rows = Array.isArray(classifiedRows) ? classifiedRows : []
  const nonFinal = rows.filter(isNonFinal)
  const haltFiles = rows.filter(isHalt)
  const roundFeedbackFiles = rows.filter(isRoundFeedback)
  const rejectedFiles = rows.filter(isRejected)

  return [
    `# Task: emit a narrative JSON summarizing run health for ${JSON.stringify(issueKey)} (target: ${JSON.stringify(target?.id ?? 'unknown')})`,
    ``,
    ...section('Non-final-status artifacts', nonFinal),
    ``,
    ...section('Halt markers', haltFiles),
    ``,
    ...section('Round-feedback files', roundFeedbackFiles),
    ``,
    ...section('Rejected attempts', rejectedFiles),
    ``,
    `## Required output schema`,
    schema(inputDigest),
    ``,
    `## Output rules`,
    `- Write the narrative JSON to ${JSON.stringify(outputFile)} — JSON only, no commentary, no markdown fences, no chain-of-thought outside the JSON body.`,
    `- input_digest: copy the exact digest shown in the required schema; do not recalculate or modify it.`,
    `- root_cause_by_file: one entry per non-final-status artifact above whose likely cause you can infer from its filename/type/status; do not force an entry for every row if you have nothing useful to add.`,
    `- cross_run_observations: free-text bullets noting patterns across the whole run (e.g. repeated halts in the same phase/stage).`,
    `- retry_ceiling_flags: call out any artifact whose round/attempt number suggests it hit (or is approaching) a retry ceiling.`,
    `- Do not invent relPath values not present in the sections above.`,
  ].join('\n')
}
