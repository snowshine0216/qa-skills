export function screenshotBlock() {
  return `## Screenshot Location

All screenshots MUST be written under \`$QA_BROWSER_SCREENSHOT_DIR\`. Before taking any screenshot, \`cd\` into that directory so relative filenames don't escape to the repo root:

\`\`\`bash
cd "$QA_BROWSER_SCREENSHOT_DIR"
\`\`\`

Then pass a 3-digit prefix and kebab-case slug as the filename:

\`\`\`
$QA_BROWSER_SCREENSHOT_DIR/001-login.png
$QA_BROWSER_SCREENSHOT_DIR/002-add-data.png
\`\`\`

Pass the full absolute path to every \`playwright-cli screenshot --filename=...\` call. Strays at the run-dir root will be swept into your unit's screenshots folder by the orchestrator's audit, but do NOT rely on the audit — write to \`$QA_BROWSER_SCREENSHOT_DIR\` directly.`
}

export function usageSidecarBlock(agentName = 'qa-object-creator') {
  return `## Usage Sidecar

As your **final filesystem action**, write \`$QA_BROWSER_USAGE_PATH\` with the JSON shape:

\`\`\`json
{
  "agent": "${agentName}",
  "object_name": "$QA_BROWSER_UNIT_ID",
  "input_tokens": <int>,
  "output_tokens": <int>,
  "cache_read_tokens": <int>,
  "cache_creation_tokens": <int>,
  "tool_uses": <int>,
  "duration_ms": <int>,
  "model": "<model id>"
}
\`\`\`

Use 0 for any field you cannot determine. Do NOT append a \`## Usage\` markdown block — the run usage aggregator reads the sidecar.`
}
