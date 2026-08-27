import {
  browserCommand, reportInitialDetectionCode, reportPostApplyReadyCode,
  reportReadinessArmCode, reportSteadyReadyCode,
} from '../commands.mjs'

function reportOpen({ objects, inputs, screenshots, browser }) {
  return `## Report Scenario

From Library home, open the exact report "${objects.reportAuthoring.name}". Run this executable 60-second wait for either the initial prompt or the ready consumption grid; branch only after it reports the matching surface. If it reports the prompt, enter \`${inputs.numberValue}\`, select the calendar date represented by \`${inputs.datetimeValue}\` through the calendar icon, enter hour, minute, and second through their time inputs, and apply. Record localized consumption UI and exact result-grid datetime and number values:
\`\`\`bash
${browserCommand(browser, `run-code "${reportInitialDetectionCode()}"`)}
\`\`\`
If the detection output is \`initial prompt\`, fill the values, run the labeled arm command immediately before clicking the localized Apply ref, then run the labeled post-Apply readiness command. If it is \`ready consumption grid\`, do not arm or answer a prompt; run only the labeled steady readiness command. Do not take 06 until the command for the detected branch completes.
\`\`\`bash
# INITIAL-PROMPT ONLY: arm immediately before clicking Apply.
${browserCommand(browser, `run-code "${reportReadinessArmCode()}"`)}
# INITIAL-PROMPT ONLY: click the localized Apply ref, then run post-Apply readiness.
${browserCommand(browser, `run-code "${reportPostApplyReadyCode()}"`)}
# READY-CONSUMPTION-GRID ONLY: steady readiness.
${browserCommand(browser, `run-code "${reportSteadyReadyCode()}"`)}
\`\`\`
\`\`\`bash
${screenshots['06-report-view.png']}
\`\`\``
}

function authoringPanels({ screenshots }) {
  return `Before each of the following report screenshots, take a fresh snapshot, identify the target's surface-specific locator, then wait on it with \`locator.waitFor({ state: 'visible' })\`; do not capture until that wait resolves. Report authoring: identify a surface-specific locator from a fresh snapshot, then await locator.waitFor({ state: 'visible' }) before the checkpoint screenshot.

From the report consumption toolbar, choose the localized Edit action, verify authoring mode, record localized editor UI, and capture:
\`\`\`bash
${screenshots['07-report-authoring.png']}
\`\`\`
Filter panel: identify a surface-specific locator from a fresh snapshot, then await locator.waitFor({ state: 'visible' }) before the checkpoint screenshot. Format panel: identify a surface-specific locator from a fresh snapshot, then await locator.waitFor({ state: 'visible' }) before the checkpoint screenshot. Theme panel: identify a surface-specific locator from a fresh snapshot, then await locator.waitFor({ state: 'visible' }) before the checkpoint screenshot.

Open the Filter panel, Format panel, and Theme panel in order. For Filter, record the Filter panel metric value in addition to localized strings. Capture each visible panel:
\`\`\`bash
${screenshots['08-report-filter-panel.png']}
${screenshots['09-report-format-panel.png']}
${screenshots['10-report-theme-panel.png']}
\`\`\``
}

function resumeResults({ screenshots, browser }) {
  return `Resume prompt: identify a surface-specific locator from a fresh snapshot, then await locator.waitFor({ state: 'visible' }) before the checkpoint screenshot. Trigger Resume Data Retrieval. Wait for the prompt answer dialog; record localized OOTB UI plus exact date/time and number defaults. Capture:
\`\`\`bash
${screenshots['11-report-prompt-dialog.png']}
\`\`\`
After 11, run the arm command immediately before clicking the localized Apply action without changing defaults; then run post-Apply readiness before recording values or taking the result screenshot:
\`\`\`bash
${browserCommand(browser, `run-code "${reportReadinessArmCode()}"`)}
# Click the localized Apply ref, then run this post-Apply readiness command.
${browserCommand(browser, `run-code "${reportPostApplyReadyCode()}"`)}
\`\`\`
result grid: identify a surface-specific locator from a fresh snapshot, then await locator.waitFor({ state: 'visible' }) before the checkpoint screenshot. Record exact datetime and number values, and capture:
\`\`\`bash
${screenshots['12-report-result-grid.png']}
\`\`\`
Return to Library home, verify real home content, and capture:
\`\`\`bash
${screenshots['13-library-returned.png']}
\`\`\``
}

export function reportSection(context) {
  return [reportOpen(context), authoringPanels(context), resumeResults(context)].join('\n\n')
}
