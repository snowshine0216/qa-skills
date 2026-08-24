export function dashboardSection({ objects, screenshots }) {
  return `## Dashboard Authoring

Find the exact object "${objects.dashboardAuthoring.name}" in Library Home. If it is present in the Home list, right-click its \`.ant-dropdown-trigger\`, using a native \`contextmenu\` MouseEvent or full right-button pointer sequence when the row overlay intercepts pointer events. Capture the localized entry/menu evidence:
\`\`\`bash
${screenshots['02-dashboard-entry.png']}
\`\`\`
Choose the localized Edit action from the Library Home context menu. Do not hard-code an English label. If the object is absent from Home, use global search, open the exact result in consumption mode, select its tab if needed, and enter authoring via \`[data-feature-id="navbar-authoring-enter"]\`. Global-search rows have no Home context menu; this documented fallback is not a localization failure. Record which entry path was used.

Wait for Dashboard Authoring. Record localized authoring chrome. For grid 1, record the first visible datetime and metric value. For grid 2, only record the first visible datetime; grid 2 has no metric and must not be checked for number formatting. Capture:
\`\`\`bash
${screenshots['03-dashboard-authoring.png']}
\`\`\`
Open the Filter panel. Record its localized UI, the exact Day filter datetime, and the exact displayed Cost number. Capture:
\`\`\`bash
${screenshots['04-dashboard-filter-panel.png']}
\`\`\`
Click the date input icon—not the date text field—to open the Day date picker. Record localized header/actions/weekday labels and the exact date value, then capture and close without changing it:
\`\`\`bash
${screenshots['05-dashboard-date-picker.png']}
\`\`\`
Return to Library home, using a fresh snapshot after every action.`
}
