// Pure: build the transient-error and single-retry guidance block.
// Injected into every Stage 6 scenario prompt so executors never have to
// rediscover the over-drive / back-pressure error set.
//
// Full recipe lives in:
//   skills/strategy-test/interaction-skills/waits.md
//   skills/strategy-test/domain-skills/library/selector-catalog.md
export function transientErrorsBlock() {
  return `## Transient errors — over-drive / back-pressure symptoms

The mstrmojo dashboard editor is sensitive to over-driving. Pace **every browser action 2–4s apart**. The errors below are Envoy/Istio gateway back-pressure or editor self-protection, **NOT real test failures**:

| Error text | Source |
|---|---|
| \`no healthy upstream\` | Envoy/Istio gateway — transient (seen on Copy-To, Duplicate ops) |
| \`Document model load timeout\` | Editor model overloaded by too-fast requests |
| \`An error has occurred\` | Generic mstrmojo alert — often transient on first attempt |
| \`This session may have timed out or the connection is down\` | Over-drive alert; editor self-heals after dismiss |

### Single-retry recipe (for any of the above)

1. Dismiss the alert: click its OK button (\`.mstrmojo-Button\` with text \`OK\` — use \`[id^=mojoAlert]\` to scope to the dialog).
2. Wait **8–10s** for the editor to self-heal.
3. Re-probe the widget inventory / page state.
4. Retry the action **once**.
5. **Do NOT reload** — a reload discards unsaved edits and is not needed; the editor self-heals after dismiss+pause.

If the error persists after one retry, record it as a real finding (not a transient) and continue.

> See \`skills/strategy-test/interaction-skills/waits.md\` (§ "Library dashboard editor — pacing, navigation, and transient alerts") and \`skills/strategy-test/domain-skills/library/selector-catalog.md\` (§ "Transient server errors during Copy/Duplicate") for the full recipe.`
}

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
