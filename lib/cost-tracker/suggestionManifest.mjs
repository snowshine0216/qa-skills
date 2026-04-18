// Pure: build a spawn manifest for the improvement-suggester agent.
// The agent reads cost_report.json + final_report.md + lessons_learned.md and
// writes improvement_suggestions.md in the canonical schema (see design spec).

export function buildSuggestionManifest({
  skillName = 'qa-browser-test', runId, costReportRelPath, finalReportRelPath, lessonsRelPath, outputRelPath,
}) {
  const task = `You are the improvement-suggester for ${skillName} run ${runId}.

## Inputs (read these before writing)

- \`${costReportRelPath}\` — per-stage durations + token counts (JSON)
- \`${finalReportRelPath}\` — human-readable run report
- \`${lessonsRelPath}\` — lessons captured from agent narratives

## Required output (write to ${outputRelPath})

A numbered list of improvement suggestions. Each entry is a level-2 heading:

\`\`\`
## 1. <short, imperative title>

<!-- suggestion-meta
category: <performance|reliability|prompt-quality|knowledge|infra>
severity: <minor|significant>
suggested_issue_title: <GitHub issue title, max 70 chars>
-->

**Finding:** <what the data shows>
**Evidence:** <cite specific cost_report rows / log lines>
**Suggestion:** <concrete action the team could take>
\`\`\`

## Ranking rules

- At most 10 suggestions.
- Prefer findings with a concrete metric (stage X took N ms; stage Y missed usage).
- Severity = \`significant\` if a fix would save >1 min per run OR reduce >5k tokens.
- Include one entry flagging any stage whose tokens_source is not_reported (category: prompt-quality).

## Usage reporting

At the very end of your output, append your own \`## Usage\` block with token counts.`
  return {
    requests: [
      {
        openclaw: {
          agentName: 'improvement-suggester',
          args: {
            label: 'improvement-suggester',
            task,
            output_file: outputRelPath,
            output_format: 'markdown',
          },
        },
      },
    ],
  }
}
