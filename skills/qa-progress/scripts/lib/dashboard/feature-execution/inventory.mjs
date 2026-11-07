import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { nativeInputs } from './inputs.mjs'
import { featureFolderMatcher } from './definition.mjs'
export function consumedInventory(entries, definition) {
  const featureFolder = featureFolderMatcher(definition)
  return entries.map(({ text, ...entry }) => {
    if (entry.kind !== 'listing') return entry
    const matches = member => entry.path === '' ? featureFolder(member.name) && member.type === 'directory' :
      entry.path.endsWith('/runs') ? member.type === 'directory' : /^I-\d+\.md$/.test(member.name)
    return { ...entry, names: entry.names.filter(matches) }
  }).sort((a, b) => `${a.path}:${a.kind}`.localeCompare(`${b.path}:${b.kind}`))
}
export function assertCapturedInventory(root, inventory, definition) {
  if (canonicalJson(consumedInventory(nativeInputs(root, definition), definition)) !== canonicalJson(consumedInventory(inventory, definition))) {
    throw new Error('FEATURE_CAPTURE_INVENTORY_MISMATCH')
  }
}
