export function buildPreamble({ runDir } = {}) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('strategyTestPreamble.buildPreamble: runDir must be a non-empty string')
  }
  return `## Preflight (do this first)

1. Invoke \`Skill({skill:"strategy-test"})\`. This loads the topic map.
2. Read only the files your task touches — \`domain-skills/*\`, \`interaction-skills/*\`,
   \`workflows/*\` under \`skills/strategy-test/\`. Do NOT read the whole tree.
3. STRATEGY_TEST_RUN_DIR = ${runDir}
4. When you discover a durable finding, save it via Bash:
   \`bin/strategy-test-run capture-finding "${runDir}" --from-file <finding.json> --json\`
   The finding JSON must satisfy \`lib/strategy-test/findingSchema.mjs\` (required keys:
   captured_at, type, surface, proposed_destination, evidence, finding, snippet, why).
   Stages 2-5 typically discover nothing; Stage 6 is the active capture point.
`
}
