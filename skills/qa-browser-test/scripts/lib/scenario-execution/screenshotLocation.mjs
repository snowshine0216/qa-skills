import { scenarioOutputBlock } from './scenarioOutputContract.mjs'
import { unitRelativePaths } from '../unit-commit/unitContainer.mjs'
import { ERROR_CODES } from '../defect-detection/errorCodes.mjs'

// Pure: the "## Screenshot Location" prompt block — where a unit writes its screenshots,
// and what to do when playwright-cli refuses the destination.
//
// Lifted out of unitPromptBlocks.mjs (2026-07-30) rather than grown in place: that module
// sat at 164 of its 200-line budget and does NOT appear in test-support/qbt-ratchet/
// baseline.json, so crossing 200 would be a fresh violation — and the ratchet has no
// accept path for one.
//
// Two promises were removed, both measured false by a real qa-scenario-executor dispatched
// with a prompt from the current buildScenarioPrompt:
//
//   1. The block named `$QA_BROWSER_SCREENSHOT_DIR`. A Claude-runtime dispatch never sets
//      it — buildScenarioManifest carries the value in `requests[].dispatch.env`, but
//      SKILL.md's dispatch contract forwards `task` verbatim and the Agent tool takes no
//      env, so nothing carries it across. `printenv` printed nothing and exited 1 on the
//      executor's FIRST Bash call and again on a separate later one, which rules out the
//      "exports don't persist between calls" reading: there was no value to persist.
//      The directory is rendered literally now, derived by the caller from the same run
//      dir + run-relative prefix scenarioOutputBlock uses, so the two cannot disagree.
//   2. The block said `cd "$QA_BROWSER_SCREENSHOT_DIR"` would keep relative filenames
//      inside the unit folder. With the var unset that is a SILENT no-op — `cd ""` exits 0
//      and does not move — so it left the shell at the repo root, which is exactly the
//      escape it was added to prevent. Measured: `cd_exit=0`, `pwd_after=<repo root>`.
//
// The allowed-roots sandbox is named rather than promised away. Its roots derive from the
// cwd of the process that OPENED the session (see
// skills/strategy-test/interaction-skills/screenshots.md), which qa-browser-test does not
// choose and cannot widen — so "pass the full absolute path" was only ever true while the
// run dir happened to sit inside them.
export function screenshotBlock(screenshotsDir) {
  if (typeof screenshotsDir !== 'string' || screenshotsDir.length === 0) {
    throw new Error('screenshotLocation.screenshotBlock: screenshotsDir (absolute path) is required')
  }
  return `## Screenshot Location

Write every screenshot into this directory, naming each one with a 3-digit prefix and a kebab-case slug. Create it once, then capture and **assert every file**:

\`\`\`bash
mkdir -p "${screenshotsDir}"
playwright-cli screenshot --filename="${screenshotsDir}/001-login.png"
test -f "${screenshotsDir}/001-login.png" || echo "REFUSED — use the fallback below"
\`\`\`

Pass that absolute path on every call. Do not pass a relative filename — it resolves against whatever directory your shell happens to be in, which is not this one. (playwright-cli echoes a \`path:\` relative to the session owner's directory even when you passed an absolute one. That is cosmetic; the file is where you sent it, and \`test -f\` is the authority.)

**\`--filename\` is sandboxed, and this path may be refused.** playwright-cli allows only the working directory of the process that OPENED the session, plus \`<that directory>/.playwright-cli\`. That is not your working directory and not necessarily this run directory. When the destination falls outside, NO file is written and the command prints:

\`\`\`
Error: File access denied: <path> is outside allowed roots. Allowed roots: <root>/.playwright-cli, <root>
\`\`\`

**and still exits 0.** That is measured, and it is why the \`test -f\` above is not optional: \`|| …\`, \`set -e\` and \`$?\` all read the refusal as a success, so a run can cite a PNG that was never written. \`2>/dev/null\` additionally hides the only signal there is — never use it here.

When the assert fires, take a root from the error text, capture into it, and move the file yourself:

\`\`\`bash
playwright-cli screenshot --filename="<allowed-root>/.playwright-cli/001-login.png"
mv "<allowed-root>/.playwright-cli/001-login.png" "${screenshotsDir}/001-login.png"
test -f "${screenshotsDir}/001-login.png" || echo "SCREENSHOT LOST — 001-login"
\`\`\`

Move it yourself — do NOT leave it for the orchestrator's audit sweep. It reaches only the run-dir root and the repo root, so a file parked under \`.playwright-cli\` is never collected at all; it RENUMBERS everything it does move; and it repairs the new name into \`errors[].screenshot\` alone, for run-dir-root strays alone. A renumbered file you cited in \`verification[].screenshots\` or \`check_results[].screenshots\` is left dangling, and under parallel lanes the repo-root half of the sweep does not run at all.`
}

// Pure: the two prompt sections that must agree about ONE screenshots directory — the
// Output contract, which tells the executor the shape to CITE, and the block above, which
// tells it where to WRITE. They are assembled here, from a single `unitRelativePaths`
// expression, because two blocks naming two directories is not hypothetical: PR #532 fixed
// exactly that (`<runDir>/screenshots/<id>/`, which does not exist, beside the real one),
// and the pair was reunited here when it would otherwise have grown scenarioRunner.mjs
// past its ratchet.
//
// No `outputDir` means there is no absolute location to name, so BOTH blocks stay silent
// together rather than one inventing a path — scenarioOutputBlock already omits its own
// directory note on that branch, and screenshotBlock refuses an empty directory outright.
//
// `c3Enabled` passes straight through to the output contract's `defect_candidates[]`
// section: the field is rendered exactly when the C3 read loop that fills it is, so no
// prompt ever asks for a channel it gave the executor no way to read.
export function outputAndScreenshotBlocks({ scenarioId, outputDir, c3Enabled = false }) {
  const prefix = unitRelativePaths('scenario', scenarioId).screenshotsDir
  const output = scenarioOutputBlock({
    scenarioId,
    outputDir,
    errorCodes: ERROR_CODES,
    screenshotPathPrefix: prefix,
    defectCandidates: c3Enabled,
  })
  if (!outputDir) return `${output}\n`
  return `${output}\n\n${screenshotBlock(`${outputDir}/${prefix}`)}\n`
}
