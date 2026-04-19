/**
 * failureReport.mjs — pure markdown rendering for exhausted-retry failures.
 *
 * Input: { phaseId, featureId, maxRounds, rounds: [{round, ok, validators}] }
 * Output: markdown string with three sections — Why failed (per-round),
 *         How to enhance (deduped suggestions), Artifacts (paths for audit).
 */
import { getHint } from './enhancementHints.mjs'

function renderRound({ round, validators }) {
  const failed = (validators || []).filter((v) => !v.ok)
  if (failed.length === 0) return `### Round ${round}\n- (no failures recorded)\n`
  const bullets = failed.map((v) => {
    const first = (v.failures || [])[0] || getHint(v.name).why_summary
    return `- ${v.name}: ${first}`
  }).join('\n')
  return `### Round ${round}\n${bullets}\n`
}

function collectSuggestions(rounds) {
  const seen = new Set()
  const ordered = []
  for (const r of rounds) {
    for (const v of r.validators || []) {
      if (v.ok || seen.has(v.name)) continue
      seen.add(v.name)
      ordered.push({ name: v.name, hint: getHint(v.name) })
    }
  }
  return ordered
}

export function renderFailureReport({ phaseId, featureId, maxRounds, rounds }) {
  const roundSection = rounds.map(renderRound).join('\n')
  const suggestions = collectSuggestions(rounds)
  const howBullets = suggestions.map(({ name, hint }) =>
    `- (from \`${name}\`) ${hint.enhancement_suggestion}`
  ).join('\n')
  const draftLines = rounds.map((r) => `- drafts/qa_plan_${phaseId}_r${r.round}.md`).join('\n')
  const phaseTitle = phaseId.charAt(0).toUpperCase() + phaseId.slice(1)
  const roundWord = maxRounds === 1 ? 'round' : 'rounds'
  return [
    `# ${phaseTitle} failure report — \`${featureId}\``,
    '',
    `All ${maxRounds} ${roundWord} failed post-validation. Benchmark marked red for this phase.`,
    '',
    '## Why failed',
    roundSection,
    '## How to enhance',
    howBullets || '- (no suggestions — inspect drafts manually)',
    '',
    '## Artifacts',
    draftLines,
    `- context/${phaseId}_round_feedback.md (from final round)`,
    `- eval/${phaseId}.json (rounds[] for programmatic inspection)`,
    '',
  ].join('\n')
}
