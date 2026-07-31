// Pure: build the strategy-test Preflight block prepended to every subagent prompt.
//
// Replaces the older wikiPromptHelpers preflight + WIKI_INJECTED marker. There is
// no machine-readable marker — discipline is enforced by the prompt contract and
// the orchestrator's existing output_file existence check on each spawn.
//
// Step 1 used to be `Skill({skill:"strategy-test"})`, which NO dispatched subagent can run:
// the Skill tool is absent under both `copilot` and `claude` runtimes. It was in all 31
// spawn manifests of the BCIN-8194 pilot and failed in every one — each executor then
// worked it out and read the file directly, which is now simply what the step says. Issue
// #475; `campaign_ed186046:master`'s own observations record the workaround verbatim.
//
// Step 4 used to hand every unit a BARE `capture-finding` call whose result nothing looked
// at, so a unit whose findings ALL failed to store still reported success and lost every
// one of them. The asserted form and the reasoning behind it live in
// ./captureFindingCommand.mjs, shared with the two Stage 6 blocks so there is one recipe
// rather than three that can drift.

import { captureFindingCommand, captureFindingContract } from './captureFindingCommand.mjs'

export function buildPreamble({ runDir } = {}) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('strategyTestPreamble.buildPreamble: runDir must be a non-empty string')
  }
  return `## Preflight (do this first)

1. Read \`skills/strategy-test/SKILL.md\`. Its Topic Map is the index into the tree below.
   Read it directly — dispatched subagents have no \`Skill\` tool, so invoking one only
   costs a failed call and its error round-trip.
2. Read only the files your task touches — \`domain-skills/*\`, \`interaction-skills/*\`,
   \`workflows/*\` under \`skills/strategy-test/\`. Do NOT read the whole tree.
3. STRATEGY_TEST_RUN_DIR = ${runDir}
4. When you discover a durable finding, save it via Bash — and CHECK that it stored:

\`\`\`bash
${captureFindingCommand({ runDir, findingPath: '<finding.json>' })}
\`\`\`

   The finding JSON must satisfy \`lib/strategy-test/findingSchema.mjs\` (required keys:
   captured_at, type, surface, proposed_destination, evidence, finding, snippet, why).
   Stage 6 is the primary capture point for test findings. Stage 5 (object creation)
   should still capture operational findings — new form selectors, iframe quirks, React
   input patterns — that improve the strategy-test skill for future runs.

${captureFindingContract()}
`
}
