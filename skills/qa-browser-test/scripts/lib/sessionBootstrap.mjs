// Pure: build the "## Browser session" prompt block. Subagents run this once at
// the start of every Stage 5 / Stage 6 unit to ensure the shared playwright-cli
// session is alive. After bootstrap, bare `playwright-cli <cmd>` targets the
// shared browser via PLAYWRIGHT_CLI_SESSION.

export function buildSessionBootstrapBlock({ headless = true } = {}) {
  const headedFlag = headless ? '' : ' --no-headless'
  return `## Browser session

This run shares ONE playwright-cli browser session across every scenario and object-creation step. The session name is provided in the env var \`$QA_BROWSER_PW_SESSION\`. Run this bootstrap **once** at the very start of your unit:

\`\`\`bash
# 0. Hard-fail if the orchestrator forgot to inject the session name — otherwise an
#    empty value below would silently bind every playwright-cli call to "" (an empty
#    grep -w match would also skip the open step), corrupting later commands.
: "\${QA_BROWSER_PW_SESSION:?QA_BROWSER_PW_SESSION must be set by the orchestrator (or exported manually for standalone runs)}"

# 1. Ensure the shared session is alive (first unit launches it; later units reuse it).
if ! playwright-cli list 2>/dev/null | grep -qw "$QA_BROWSER_PW_SESSION"; then
  playwright-cli -s="$QA_BROWSER_PW_SESSION" open${headedFlag}
fi

# 2. Bind every subsequent bare \`playwright-cli\` call in this shell to the shared session.
export PLAYWRIGHT_CLI_SESSION="$QA_BROWSER_PW_SESSION"
\`\`\`

After step 2, use \`playwright-cli\` commands exactly as the playwright-cli skill documents them — the \`-s=\` flag is implicit via the env var.

If you discover the session is logged out (login page appears mid-scenario), perform the login flow per \`skills/strategy-test/interaction-skills/login.md\` and continue. Do NOT close the session.

**Do NOT call \`playwright-cli attach --cdp=…\`** — CDP-attach mode is retired for this skill. The shared session replaces it.
`
}
