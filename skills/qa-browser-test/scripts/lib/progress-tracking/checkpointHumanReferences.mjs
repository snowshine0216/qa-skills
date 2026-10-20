import { checkpointError } from '../test-plan/checkpointPresentation.mjs'

// Canonical Markdown is human presentation. Machine identities remain in the
// presentation sidecar, manifest, journal and structured dispatch bindings.
export function assertCheckpointHumanText(text, presentation) {
  if (!presentation) return
  const entry = presentation.entries.find((entry) => text.includes(entry.check_id))
  if (entry) throw checkpointError('CHECKPOINT_HUMAN_ID_FORBIDDEN', { unit_id: entry.unit_id, check_id: entry.check_id })
}

// Only exact known identities are replaced; arbitrary product object IDs stay
// untouched. Unit qualification disambiguates identical descriptions across units.
export function renderHumanCheckpointReferences(text, presentation) {
  const entries = new Map(presentation.entries.map((entry) => [entry.check_id, entry]))
  let replaced = 0
  const rendered = text.split('\n').map((line) => {
    const containsKnown = presentation.entries.some((entry) => line.includes(entry.check_id))
    if (containsKnown && /\bmark-check\b|["']check_id["']\s*:/.test(line)) {
      throw checkpointError('CHECKPOINT_HUMAN_COMMAND_BINDING_REQUIRED')
    }
    return line.replace(/(^|[^a-f0-9])`?([a-f0-9]{64})`?(?![a-f0-9])/g, (match, prefix, id) => {
      const entry = entries.get(id)
      if (!entry) return match
      replaced += 1
      return `${prefix}“${entry.text}” (${entry.unit_id})`
    })
  }).join('\n')
  assertCheckpointHumanText(rendered, presentation)
  return { text: rendered, replaced }
}
