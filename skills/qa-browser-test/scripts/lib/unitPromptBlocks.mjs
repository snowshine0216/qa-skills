export function screenshotBlock() {
  return `## Screenshot Location

All screenshots MUST be written under \`$QA_BROWSER_SCREENSHOT_DIR\` with a 3-digit prefix and a kebab-case slug:

\`\`\`
$QA_BROWSER_SCREENSHOT_DIR/001-login.png
$QA_BROWSER_SCREENSHOT_DIR/002-add-data.png
\`\`\`

Pass the full absolute path to every \`playwright-cli screenshot --filename=...\` call. Strays at the run-dir root will be swept into your unit's screenshots folder by the orchestrator's audit, but do NOT rely on the audit — write to \`$QA_BROWSER_SCREENSHOT_DIR\` directly.`
}
