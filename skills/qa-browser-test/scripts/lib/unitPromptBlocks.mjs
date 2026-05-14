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
