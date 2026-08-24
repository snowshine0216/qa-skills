function preamble({ locale, dashboard, inputs, outputDir, configPath, sessionName }) {
  return `You are a browser automation agent using the playwright-cli skill and CLI.
Complete the following steps exactly in order. Use only the named session \`${sessionName}\` for this locale.

## Context
- Locale: ${locale.locale} (${locale.language})
- Library URL: ${locale.url}
- Username: ${locale.user}
- Password: ${locale.pass}
- Dashboard name: ${dashboard.name}
- Dashboard ID: ${dashboard.id}
- Screenshot output dir: ${outputDir}/screenshots
- Extracted output file: ${outputDir}/extracted-output.json
- Session name: ${sessionName}
- Playwright config: ${configPath}

## Input values to type into prompts
- Prompt 1 — Number/value: ${inputs.numberValue}
- Prompt 2 — Datetime: ${inputs.datetimeValue}
- Prompt 2 reprompt — Datetime: ${inputs.datetimeValue2}

## Mandatory failure routing
Any failed command, timeout, missing exact object, calendar-control failure, unavailable target surface, or other blocked condition must record \`BLOCKED: <stage>: <reason>\`, skip all remaining browser interactions, and jump directly to \`### MANDATORY CLEANUP\`. Never stop, return, or report before running mandatory cleanup.

## Steps`
}

function loginAndHome({ locale, outputDir, configPath, pw }) {
  return `### STEP 1 — Login
\`\`\`bash
${pw} open "${locale.url}" --config=${configPath} --headed
${pw} resize 1920 1080
${pw} run-code "async page => await page.waitForLoadState('networkidle')"
${pw} snapshot
\`\`\`
Fill the username field with "${locale.user}" and the password field with "${locale.pass}", then click the login/submit button.
Wait until the Library home page loads.

### STEP 2 — Library home page snapshot and UI string capture
Wait for the page to fully load. Do NOT take the screenshot until actual page content is visible (navigation bar, dashboard cards, or menu items — not just a loading spinner).
\`\`\`bash
${pw} run-code "async page => { await page.waitForLoadState('networkidle'); await page.waitForTimeout(5000) }"
${pw} snapshot
\`\`\`
If the snapshot shows only a loading spinner, blank page, or "(no interactive elements)", wait another 3 seconds and snapshot again before proceeding:
\`\`\`bash
${pw} run-code "async page => await page.waitForTimeout(3000)"
${pw} snapshot
\`\`\`
Once the Library home content is confirmed visible:
\`\`\`bash
${pw} screenshot --filename=${outputDir}/screenshots/01-library-home.png
\`\`\`
From the snapshot, read and record these OOTB UI strings (ignore dashboard/document names and usernames — those are user-defined):
- Page heading (e.g. "Library")
- Sidebar toggle button label (e.g. "Show Sidebar")
- Sort button label (e.g. "Sort By: Date Viewed")
- Create button label (e.g. "Create New")
- Favorites section heading (e.g. "Favorites (5)")
- Home section heading (e.g. "Home (233)")
- "Viewed" label on cards (e.g. "Viewed")
Also note any datetime shown on the home page and its format.`
}

function dashboardDiscovery({ dashboard, outputDir, pw }) {
  return `### STEP 3 — Discover dashboard URL and open it
First inspect the current Home page links:
\`\`\`bash
${pw} snapshot
\`\`\`
An exact Home match requires both: its title exactly equals "${dashboard.name}", and its URL contains the configured object ID "${dashboard.id}" in the path \`/app/<folderID>/${dashboard.id}\`. For a candidate exact-title link, read its real URL with \`${pw} eval "el => el.href" <ref-for-exact-dashboard-link>\`. If that exact link is present, use its URL and skip the fallback below.

If the exact link is absent from Home, use the Home Global Search combobox with the exact dashboard name:
\`\`\`bash
${pw} fill <ref-for-home-global-search-combobox> "${dashboard.name}"
${pw} press <ref-for-home-global-search-combobox> Enter
${pw} snapshot
# If search readiness is not met, repeat these two commands, up to 10 attempts total.
${pw} run-code "async page => await page.waitForTimeout(1000)"
${pw} snapshot
\`\`\`
Poll for up to 10 attempts. Search is ready only when the snapshot is not blank, the loading spinner is absent, and the full Global Search results are visible. In those full results, accept only a link whose title exactly equals "${dashboard.name}" and whose URL, read with \`${pw} eval "el => el.href" <ref-for-exact-dashboard-link>\`, contains the configured object ID "${dashboard.id}" in \`/app/<folderID>/${dashboard.id}\`.

If search readiness or that exact title-and-ID link is still absent after 10 attempts, report the run as blocked, record the reason, and jump directly to \`### MANDATORY CLEANUP\`. Do not open a similarly named or partial match.

Open only the exact Home or Global Search match:
\`\`\`bash
${pw} goto "<exact matched dashboard URL>"
${pw} run-code "async page => { await page.waitForLoadState('networkidle'); await page.waitForTimeout(3000) }"
${pw} snapshot
\`\`\`
The prompt dialog should appear. Take the snapshot:
\`\`\`bash
${pw} screenshot --filename=${outputDir}/screenshots/02-prompt-empty.png
\`\`\`
From the snapshot, read and record these OOTB prompt dialog UI strings (ignore prompt names like "Cost", "Date", "Day" — those are user-defined):
- Dialog title (e.g. "Prompt")
- Index panel label (e.g. "Index")
- Apply button label (e.g. "Apply")
- Cancel button label (e.g. "Cancel")
- View summary toggle label (e.g. "View summary")
- Available list label (e.g. "Available:")
- Selected list label (e.g. "Selected:")
- Match case checkbox label (e.g. "Match case")
- Operator dropdown value (e.g. "Greater than or equal to")`
}

function promptList({ locale, outputDir, pw }) {
  return `### STEP 4 — Observe Prompt 3 element list datetime format
Click the last item in the Index panel (the "Day" prompt entry) to scroll the dialog to Prompt 3, making the Available listbox fully visible:
\`\`\`bash
${pw} click <ref-for-index-3-day>
${pw} run-code "async page => await page.waitForTimeout(1000)"
${pw} snapshot
${pw} screenshot --filename=${outputDir}/screenshots/02b-prompt3-list.png
\`\`\`
Read the datetime values shown in Prompt 3's "Available:" listbox.
Note the **exact format** of those datetime values — the expected format is \`${locale.datetimeFormat1}\`.
Do NOT select or click any element from the list. Confirm the Selected box shows "(none)".`
}

export function startSection(context) {
  return [preamble(context), loginAndHome(context), dashboardDiscovery(context), promptList(context)].join('\n\n')
}
