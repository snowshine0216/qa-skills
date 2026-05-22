// Pure: validate input paths exist. Required: plan, defects. Optional: ledger, knowledgeDir.
// AC-P0-2. OQ-6: re-validates on every --resume.
export function validateInputs(paths, fs) {
  const warnings = []
  if (!fs.existsSync(paths.planPath)) {
    return { ok: false, error: `Error: plan file not found at ${paths.planPath}` }
  }
  if (!fs.existsSync(paths.defectsPath)) {
    return { ok: false, error: `Error: defects report not found at ${paths.defectsPath}` }
  }
  if (!fs.existsSync(paths.ledgerPath)) {
    warnings.push(`coverage ledger not found at ${paths.ledgerPath} (optional)`)
  }
  if (!fs.existsSync(paths.knowledgeDir)) {
    warnings.push(`knowledge dir not found at ${paths.knowledgeDir} (day-0 reservoir is OK)`)
  }
  return { ok: true, warnings }
}
