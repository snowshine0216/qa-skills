import { calendarSelectionCode } from '../calendar.mjs'

function initialResults({ locale, outputDir, pw }) {
  return `### STEP 6 — Capture result WITH filter panel open and record UI strings
Inspect the current snapshot instead of assuming the Filter panel is already open. If the Filter panel is closed (for example, only the Filters bar is visible), open it and immediately inspect the updated snapshot:
\`\`\`bash
${pw} snapshot
${pw} click <ref-for-filters-bar>
${pw} snapshot
\`\`\`
Whether it was already open or you just opened it, poll with \`${pw} snapshot\` for up to 10 attempts, waiting 1 second between attempts, until the Filter panel title and its qualifier/date content are visible:
\`\`\`bash
${pw} snapshot
# If the real panel content is not visible, repeat these two commands, up to 10 attempts total.
${pw} run-code "async page => await page.waitForTimeout(1000)"
${pw} snapshot
\`\`\`
A shell, empty panel, loading indicator, or Filters bar alone is not valid panel content. If the real content cannot be confirmed after 10 attempts, report the run as blocked, record the panel reason, and jump directly to \`### MANDATORY CLEANUP\`; do not take screenshots or extract Filter panel values.

Only after the panel content is confirmed, take the full screenshot with the Filter panel visible:
\`\`\`bash
${pw} screenshot --filename=${outputDir}/screenshots/04-result-full.png
\`\`\`
From the snapshot, read and record these OOTB dashboard page UI strings (ignore column headers like "Year", "Day", "Cost", "Revenue" — those are user-defined metric/attribute names):
- Filters bar label (e.g. "FILTERS (1)")
- Filter panel title (e.g. "Filter Data")
- Add filters button label (e.g. "Add Filters")
- Clear all button label (e.g. "Clear All Filters")
- Filter qualifier word (e.g. "After" in "After 5/15/2022")
- Re-Prompt button label (e.g. "Re-Prompt")
- View all link label (e.g. "View all")
Also read the **first data row** from each of the two grids (the row immediately after the column headers):
- Grid 1 first row Date value (Day column) — record the exact text as displayed
- Grid 1 first row Cost value — record the exact text as displayed
- Grid 2 first row Date value (Day column) — record the exact text as displayed
Also note:
- The datetime format shown in the Filter panel (e.g. "After 5/15/2022 9:01:15 PM" — what format is the datetime?)
- The datetime values shown in the result grid (Day column format) — expected \`${locale.datetimeFormat1}\`
- The number values shown in the result grid (Cost/Revenue column format)

Then scroll to focus on the data grid values and take a close-up:
\`\`\`bash
${pw} screenshot --filename=${outputDir}/screenshots/05-result-closeup.png
\`\`\``
}

function repromptInput({ locale, inputs, outputDir, pw }) {
  return `### STEP 7 — Re-Prompt with new datetime value
Click the Re-Prompt button to open the prompt dialog again:
\`\`\`bash
${pw} click <ref-for-reprompt-button>
${pw} run-code "async page => await page.waitForLoadState('networkidle')"
${pw} run-code "async page => await page.waitForTimeout(3000)"
${pw} snapshot
\`\`\`
For Prompt 2, click the calendar icon through the same verified scoped calendar surface and select May 16, 2022. Do not type the date into the date textbox. Then fill the separate hour input, minute input, and second input with \`21\`, \`01\`, and \`15\` respectively. The resulting logical datetime must equal \`${inputs.datetimeValue2}\`:
\`\`\`bash
${pw} run-code "${calendarSelectionCode({ day: 16, locale: locale.locale })}"
${pw} fill <ref-for-prompt2-hour-input> "21"
${pw} fill <ref-for-prompt2-minute-input> "01"
${pw} fill <ref-for-prompt2-second-input> "15"
${pw} snapshot
${pw} eval "el => el.value" <ref-for-prompt2-hour-input>
${pw} eval "el => el.value" <ref-for-prompt2-minute-input>
${pw} eval "el => el.value" <ref-for-prompt2-second-input>
\`\`\`
If the calendar command fails, record \`BLOCKED: reprompt calendar: <reason>\` and jump directly to \`### MANDATORY CLEANUP\`.
Read back the three reprompt time inputs and confirm hour = "21", minute = "01", and second = "15". If any value mismatches, retry the entire three-field \`fill\` sequence exactly once using the current refs, then snapshot and read back all three fields again with the same \`eval "el => el.value"\` commands. If any value still mismatches after that single retry, report the run as blocked and do not click Apply; record the reason and jump directly to \`### MANDATORY CLEANUP\`.

Only after the exact readback is confirmed:
\`\`\`bash
${pw} screenshot --filename=${outputDir}/screenshots/06-reprompt-filled.png
\`\`\`
Click the Apply/Run button to submit the reprompt:
\`\`\`bash
${pw} click <ref-for-apply-button>
\`\`\``
}

function repromptResults({ locale, outputDir, pw }) {
  return `### REPROMPT RESULT READINESS
Do not use a fixed delay as evidence that the reprompt result is ready. Poll with \`${pw} snapshot\` for up to 10 attempts, waiting 1 second between attempts:
\`\`\`bash
${pw} snapshot
# If the readiness conditions below are not met, repeat these two commands, up to 10 attempts total.
${pw} run-code "async page => await page.waitForTimeout(1000)"
${pw} snapshot
\`\`\`
The reprompt result is ready only when the snapshot is not blank, the loading spinner is absent, and either a first non-empty data row in a real result grid or the Re-Prompt button is visible. If these conditions are not met after 10 attempts, report the run as blocked, record the readiness reason, and jump directly to \`### MANDATORY CLEANUP\`. Do not take 07-reprompt-result.png or extract loading/blank content as valid reprompt results.

Only after readiness is confirmed:
\`\`\`bash
${pw} screenshot --filename=${outputDir}/screenshots/07-reprompt-result.png
\`\`\`
After the dashboard reloads, read the **first data row** from the result grid:
- First row Date value (Day column) — record the exact text as displayed (expected format \`${locale.datetimeFormat1}\`)
- First row Cost value — record the exact text as displayed
Record whether the reprompt completed successfully (dashboard reloaded with new results).`
}

export function resultsSection(context) {
  return [initialResults(context), repromptInput(context), repromptResults(context)].join('\n\n')
}
