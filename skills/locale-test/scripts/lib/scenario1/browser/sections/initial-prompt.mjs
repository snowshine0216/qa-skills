import { calendarSelectionCode } from '../calendar.mjs'

export function initialPromptSection({ locale, inputs, outputDir, pw }) {
  const screenshotDir = `${outputDir}/screenshots`
  return `### STEP 5 — Fill Prompt 1 and Prompt 2 only
Type the number value directly into Prompt 1. For Prompt 2, click the calendar icon through the verified scoped calendar surface below to select May 15, 2022. Do not type the date into the date textbox. Then fill the separate hour input, minute input, and second input with \`21\`, \`01\`, and \`15\` respectively. The resulting logical datetime must equal \`${inputs.datetimeValue}\`:
\`\`\`bash
${pw} fill <ref-for-prompt1-textbox> "${inputs.numberValue}"
${pw} run-code "${calendarSelectionCode({ day: 15, locale: locale.locale })}"
${pw} fill <ref-for-prompt2-hour-input> "21"
${pw} fill <ref-for-prompt2-minute-input> "01"
${pw} fill <ref-for-prompt2-second-input> "15"
${pw} snapshot
\`\`\`
If the calendar command fails, record \`BLOCKED: initial calendar: <reason>\` and jump directly to \`### MANDATORY CLEANUP\`.
Playwright \`fill\` clears each segmented field before entering its value. Read back the three time inputs with DOM value evaluation and confirm hour = "21", minute = "01", and second = "15":
\`\`\`bash
${pw} eval "el => el.value" <ref-for-prompt2-hour-input>
${pw} eval "el => el.value" <ref-for-prompt2-minute-input>
${pw} eval "el => el.value" <ref-for-prompt2-second-input>
\`\`\`
If any value mismatches, retry the entire three-field \`fill\` sequence exactly once using the current refs, then snapshot and read back all three fields again with the same \`eval "el => el.value"\` commands. If any value still mismatches after that single retry, report the run as blocked and do not click Apply; record the reason and jump directly to \`### MANDATORY CLEANUP\`.

Only after the exact readback is confirmed:
\`\`\`bash
${pw} screenshot --filename=${screenshotDir}/03-prompt-filled.png
\`\`\`
Then click the Apply/Run button to submit:
\`\`\`bash
${pw} click <ref-for-apply-button>
\`\`\`

### INITIAL RESULT READINESS
Do not use a fixed delay as evidence that the result is ready. Poll with \`${pw} snapshot\` for up to 10 attempts, waiting 1 second between attempts:
\`\`\`bash
${pw} snapshot
# If the readiness conditions below are not met, repeat these two commands, up to 10 attempts total.
${pw} run-code "async page => await page.waitForTimeout(1000)"
${pw} snapshot
\`\`\`
The result is ready only when the snapshot is not blank, the loading spinner is absent, and either a first non-empty data row in a real result grid or the Re-Prompt button is visible. Do not enter STEP 6 until these conditions are confirmed. If they are not met after 10 attempts, report the run as blocked, record the readiness reason, and jump directly to \`### MANDATORY CLEANUP\`; do not take result screenshots or extract loading/blank content as valid results.`
}
