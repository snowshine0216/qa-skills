const blades = [
  ['Favorite', '14-library-favorite.png'], ['Recent', '15-library-recent.png'],
  ['Snapshots', '16-library-snapshots.png'], ['Bookmarks', '17-library-bookmarks.png'],
  ['Insights', '18-library-insights.png'], ['Subscriptions', '19-library-subscriptions.png'],
  ['Cards', '20-library-cards.png'], ['Browse Folders', '21-library-browse-folders.png'],
]

function bladeSteps(screenshots) {
  return blades.map(([name, image]) => `- Switch to the localized ${name} blade, wait for its content, record its OOTB UI strings, and capture:\n  ${screenshots[image]}`).join('\n')
}

export function librarySection({ objects, screenshots }) {
  return `## Library Home and toolbar

Starting from Library home, visit every blade below with a fresh snapshot. The English names identify the target; select each localized control by current ref or stable feature id.
${bladeSteps(screenshots)}

Return home, find and open "${objects.libraryToolbar.name}", record localized consumption chrome, and capture:
\`\`\`bash
${screenshots['22-bookmark-share-dashboard.png']}
\`\`\`
Open the toolbar bookmark list and record its localized OOTB strings. Record the exact bookmark date as displayed in \`bookmarkDatetimeObservation\`. If the UI also displays a time, record it too; preserve the complete visible value as bookmark datetime evidence, then capture:
\`\`\`bash
${screenshots['23-toolbar-bookmark-list.png']}
\`\`\`
Close it, open the toolbar Share list, record every localized OOTB item, and capture:
\`\`\`bash
${screenshots['24-toolbar-share-list.png']}
\`\`\`
Return to Library home, verify real home content, and capture:
\`\`\`bash
${screenshots['25-library-final.png']}
\`\`\``
}
