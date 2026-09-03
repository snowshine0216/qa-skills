function resumeCommand(resumeVerb, featureId) {
  if (resumeVerb === 'refine') return `--refine ${featureId}`
  return '--resume'
}

export function renderHaltMarkdown({
  packetPath,
  workbookPath = null,
  askedItemCount,
  resumeVerb = 'resume',
  featureId = null,
} = {}) {
  const lines = [
    'HALT_CLARIFICATION_UNRESOLVED',
    '',
    'HALT_REASON: clarification-unresolved',
    `asked_item_count: ${askedItemCount}`,
    `PACKET: ${packetPath}`,
  ]
  if (workbookPath) lines.push(`WORKBOOK: ${workbookPath}`)
  lines.push(
    '',
    'Fill the original named above. Do not create a parallel answers file.',
    '',
    `NEXT_ACTION: Fill the original named above, then ${resumeCommand(resumeVerb, featureId)}.`,
  )
  return `${lines.join('\n')}\n`
}
