export function serverErrorSection({ locale, outputDir, pw }) {
  const screenshotDir = `${outputDir}/screenshots`
  return `### STEP 8 — Open unpublished dashboard and capture server error message
Navigate back to the Library home page:
\`\`\`bash
${pw} goto "${locale.url}"
${pw} run-code "async page => await page.waitForLoadState('networkidle')"
${pw} run-code "async page => await page.waitForTimeout(3000)"
${pw} snapshot
\`\`\`
Use the Home Global Search combobox to run a full search for the exact dashboard name "D02_ServerMessage_Unpublish":
\`\`\`bash
${pw} fill <ref-for-home-global-search-combobox> "D02_ServerMessage_Unpublish"
${pw} press <ref-for-home-global-search-combobox> Enter
${pw} snapshot
# If search readiness is not met, repeat these two commands, up to 10 attempts total.
${pw} run-code "async page => await page.waitForTimeout(1000)"
${pw} snapshot
\`\`\`
Poll for up to 10 attempts. Search is ready only when the snapshot is not blank, the loading spinner is absent, and the full Global Search results are visible. Accept only a link whose title exactly equals "D02_ServerMessage_Unpublish" and whose URL, read with \`${pw} eval "el => el.href" <ref-for-exact-D02-link>\`, contains object ID "9749EEC68E414F5D2E9FC591B10F3323" in \`/app/<folderID>/9749EEC68E414F5D2E9FC591B10F3323\`.

If readiness or that exact title-and-ID link is absent after 10 attempts, report the run as blocked, record the search reason, and jump directly to \`### MANDATORY CLEANUP\`. Never choose a similar or partial match. Otherwise open only the exact URL:
\`\`\`bash
${pw} goto "<exact matched D02 dashboard URL>"
${pw} snapshot
\`\`\`
A Server Error dialog is expected to appear. Take a screenshot:
\`\`\`bash
${pw} screenshot --filename=${screenshotDir}/08-server-error.png
\`\`\`
Click the "Show details" button/link in the error dialog:
\`\`\`bash
${pw} click <ref-for-show-details>
${pw} run-code "async page => await page.waitForTimeout(1000)"
${pw} snapshot
${pw} screenshot --filename=${screenshotDir}/09-server-error-details.png
\`\`\`
Read and record:
- The full error message text as displayed (title + body + any detail text)
- The exact label of the "Show details" button/link as displayed`
}
