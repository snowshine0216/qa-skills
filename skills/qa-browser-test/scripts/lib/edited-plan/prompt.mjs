import { join } from 'node:path'
import { buildPreamble } from '../browser-session/strategyTestPreamble.mjs'
import { shellQuote } from '../browser-session/sessionOwnerDir.mjs'
import { redactText } from './redaction.mjs'
import { executionIssuesBlock } from '../execution-findings/prompt.mjs'
import { executionResumeBlock } from '../execution-findings/resumePrompt.mjs'

function outputContract({ unit, outputFile, citationPrefix }) {
  return `## Result contract

Write JSON only to \`${outputFile}\`:

\`\`\`json
{
  "scenario_id": "${unit.id}",
  "execution_mode": "edited_plan",
  "status": "pass|fail|blocked",
  "verification": [
    {"step": "<exact authored Check text>", "expected": "<expected behavior>",
     "observed": "<what you observed>", "status": "pass|fail|blocked",
     "evidence": ["<specific observation>"], "screenshots": ["${citationPrefix}/NNN-slug.png"]}
  ],
  "notes": "<optional>"
}
\`\`\`

Include exactly ${unit.checks.length} verification row(s), one per authored check in order. Every row needs a concrete observed value and evidence or screenshot. Overall precedence is fail > blocked > pass. Never report pass with a partial verification list.`
}

function browserSession({ session, configPath, sessionOwnerDir }) {
  return `## Browser session

Use the named session \`${session}\`. Before browser work, run:

\`\`\`bash
cd -- ${shellQuote(sessionOwnerDir)}
if ! playwright-cli list 2>/dev/null | grep -qE '^[[:space:]]*-[[:space:]]+${session}:'; then
  playwright-cli -s='${session}' --config=${shellQuote(configPath)} open
fi
export PLAYWRIGHT_CLI_SESSION='${session}'
\`\`\`

Use that session only and do not close it.`
}

function credentialsBlock(path, defines) {
  if (!path || !defines) return `## Credentials

The session should already be authenticated. If it shows expired authentication, report blocked because no verified QA_LANE_1 credential source was prepared.`
  return `## Credentials

Observe the current URL, username and role in the browser before recording them. Configured QA_LANE_1 credentials do not establish the logged-in user. Reuse the existing session unless authentication has actually expired. Then source \`${path}\` and use \`QA_LANE_1_USER\` / \`QA_LANE_1_PASS\` in the same shell call. Never print or serialize their values; make at most one login attempt.`
}

function requiredReading() {
  return `## Required reading

Read these before browser work: \`skills/playwright-cli/SKILL.md\`, \`skills/strategy-test/SKILL.md\`, \`skills/strategy-test/interaction-skills/login.md\`, \`skills/strategy-test/interaction-skills/waits.md\`, \`skills/strategy-test/interaction-skills/named-session.md\`, \`skills/strategy-test/domain-skills/library/report-authoring.md\`, and \`skills/strategy-test/domain-skills/library/report-editor.md\`.`
}

export function buildEditedPlanPrompt(opts) {
  const { unit, runDir, sourceSnapshot, sourceDigest, attempt, outputFile, session,
    credentialsFile, credentialsDefineLane1, secrets, sessionOwnerDir, strategyRunDir } = opts
  const shard = opts.shard.replace(/\.md$/, '')
  const stagingDir = join(sessionOwnerDir, '.playwright-cli', unit.id, `edited-plan-${shard}-attempt-${attempt}`)
  const citationPrefix = `scenarios/${unit.id}/edited-plan/shards/${shard}/attempts/${attempt}/screenshots`
  const configPath = join(runDir, 'context', 'playwright.config.json')
  return `${buildPreamble({ runDir: strategyRunDir })}
${requiredReading()}

${browserSession({ session, configPath, sessionOwnerDir })}

${credentialsBlock(credentialsFile, credentialsDefineLane1 === true)}

## Operator-authorized edited-plan mode

Execute the actual H3 unit below from the hand-edited shard. Its concrete Setup and Checks are the execution authority. Do not validate or regenerate the frozen manifest, call mark-check for obsolete check IDs, or claim the frozen coverage contract passed. Follow Save As clone instructions literally and never edit a named shared source fixture. If title, Fixture, Depends on, Notes, or other descriptive metadata conflict with concrete Setup/Checks, follow Setup/Checks and record the conflict in observations; stale metadata alone does not block the unit. Observe the current account in the shared session; its configured credential source is not evidence of an authenticated username. Reuse that session unless the browser actually shows expired authentication.

- Source snapshot: \`${sourceSnapshot}\`
- Source SHA-256: \`${sourceDigest}\`
- Attempt: ${attempt}

## Authored unit

${redactText(unit.body, secrets)}

## Screenshot Location

Before any playwright command, run \`cd -- ${shellQuote(sessionOwnerDir)}\` so the live named session stays owned by the coordinator checkout. Create \`${stagingDir}\`. Capture with \`playwright-cli screenshot --filename=${shellQuote(`${stagingDir}/001-slug.png`)}\` using sequential names. Cite each capture in JSON as \`${citationPrefix}/001-slug.png\`.

${executionResumeBlock({ handoff: opts.executionHandoff, unitId: unit.id })}${executionIssuesBlock({
  runDir, scenario: unit, generation: attempt, mode: 'edited_plan',
  scratchDir: join(outputFile, '..', 'scratch'), credentialsFile,
  context: { source_revision: sourceDigest, source_shard: opts.shard },
  observationPrefix: `${opts.shard}:${unit.id}:${sourceDigest}:${attempt}`,
})}
${outputContract({ unit, outputFile, citationPrefix })}
`
}
