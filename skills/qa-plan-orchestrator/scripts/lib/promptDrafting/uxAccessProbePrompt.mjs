// Batch-5: UX_MARKER_SNIPPET + buildUxAccessProbePrompt moved out of promptBuilders.mjs
// verbatim -- buildUxAccessProbePrompt was already 49 lines (under the 50-line limit); this
// is a pure module-size split, not a function split. Consumed by uxEvidence/uxAccessProbe.mjs
// and refineUxGate.mjs (both import from this physical home, not through promptBuilders.mjs).

// The marker-extraction snippet the probe agent evaluates in the page. It only READS the
// three fields uxPreflight.mjs's evaluateAuthMarkers scores — the agent never decides
// "authenticated" itself, so the pure decision core stays the single judge.
//
// bodyText is sent WHOLE, deliberately. evaluateAuthMarkers ORs three markers, and
// `bodyText.includes('Log in to Figma to continue')` is the backstop for a wall that
// neither bounces the path nor renders an email input (SSO-only / in-page modal).
// Truncating it would silently drop that backstop and let such a wall score as
// authenticated — a plan built from a login wall.
export const UX_MARKER_SNIPPET =
  "() => { const q = (s) => !!document.querySelector(s); return { pathname: location.pathname, hasEmailInput: q('input[type=email]'), bodyText: (document.body?.innerText || '') } }"

const accessTiersFor = tier => tier === 'browser'
  ? `Tier 1 and Tier 2 are DISABLED for this run (FQPO_UX_TIER=browser). Skip straight to Tier 3.`
  : `Tier 1 — use the authenticated Codex in-app browser (preferred; it retains the user's authorization):
   a. Select the integrated in-app browser and navigate to the Figma URL. Reuse its existing session; do not ask the operator to log in again.
   b. Evaluate the marker snippet below on that page and report with \`"tier": "in_app"\`.
   c. If the in-app browser is unavailable, cannot reach the page, or shows a login wall, abandon Tier 1 immediately and continue to Tier 2. Do not retry it.

Tier 2 — reuse the operator's already-authenticated Chrome (fallback):
   a. \`list_connected_browsers\`. If it errors, returns nothing, or no browser is connected, abandon Tier 2 immediately and go to Tier 3. Call it AT MOST ONCE — do not retry, and do not wait on it a second time.
   b. \`select_browser\` / \`switch_browser\` onto a connected browser, then \`navigate\` to the Figma URL.
   c. Evaluate the marker snippet below (\`javascript_tool\`) and report with \`"tier": "mcp"\`.`

// Pure. Prompt for the phase-0.5 / refine UX access probe subagent (ADR 0026). Prefer the
// Codex in-app browser because it retains the operator's authorization; external Chrome and
// a headed persistent Playwright profile remain ordered fallbacks. The orchestrator itself
// attaches no debug port — that transport is retired by ADR 0026 §1.
export function buildUxAccessProbePrompt({ figmaUrl, outputPath, profileDir, tier = 'auto' }) {
  return `Role: UX access probe for QA plan phase 0.5 (ADR 0026).

Figma URL: ${figmaUrl}
Write your result to: ${outputPath}

Your ONLY job is to report whether that URL currently renders an authenticated Figma page. You do
not capture frames, and you do not judge authentication — you report raw markers and a separate
deterministic gate scores them.

${accessTiersFor(tier)}

Tier 3 — open a browser for a manual login (last fallback):
   a. Run:
      playwright-cli -s=qa-ux open '${figmaUrl}' --headed --persistent --profile='${profileDir}'
      The persistent profile is what makes an operator login survive into the next run, so pass it
      exactly as written. The window must be headed — the operator has to be able to type in it.
   b. Evaluate the marker snippet: playwright-cli -s=qa-ux --raw eval "${UX_MARKER_SNIPPET}"
   c. Report with \`"tier": "browser"\`.

Result format — a single JSON object, exactly this shape:
{"tier":"in_app"|"mcp"|"browser","reached":true|false,"pathname":"<location.pathname>","hasEmailInput":true|false,"bodyText":"<body text verbatim>","failure":null|"<one-line cause>"}

Emit that JSON BOTH ways, identically:
  1. write it to ${outputPath}, and
  2. make it your entire final response — the JSON object alone, no prose, no code fence,
     no file path, no commentary before or after.
Both, because the orchestrator writes your response over ${outputPath}; a response that is
prose (or a path) destroys the file you just wrote and the gate then reports that the design
was never reached, even when you reached it fine.

Rules:
- \`reached\` is true only when you actually evaluated the snippet ON the page. If neither tier got
  you to a page at all, emit \`"reached": false\` with a one-line \`failure\` naming the true cause.
- A login wall IS a reached page: report its real markers with \`"reached": true\` and \`failure: null\`.
  Do not translate it into a failure, and do not try to log in — the operator does that.
- Copy \`bodyText\` verbatim from the snippet's output; do not shorten or summarize it. A wall is
  sometimes detectable only by its body text.
- Never invent \`pathname\` or \`bodyText\`, and never report a page you did not load. An unauthenticated
  page is not evidence; reporting one as authenticated silently corrupts the whole plan.
- Do not capture screenshots or frames here. That is phase 1's job, after this gate passes.`
}
