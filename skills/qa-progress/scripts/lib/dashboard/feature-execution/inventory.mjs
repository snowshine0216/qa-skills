import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { nativeInputs } from './inputs.mjs'
export function consumedInventory(entries) {
  return entries.map(({ text, ...entry }) => {
    if (entry.kind !== 'listing') return entry
    const matches = member => entry.path === '' ? /^[A-Z][A-Z0-9_]*-\d+$/.test(member.name) && member.type === 'directory' :
      entry.path.endsWith('/runs') ? member.type === 'directory' : /^I-\d+\.md$/.test(member.name)
    return { ...entry, names: entry.names.filter(matches) }
  }).sort((a, b) => `${a.path}:${a.kind}`.localeCompare(`${b.path}:${b.kind}`))
}
export function assertCapturedInventory(root, inventory) {
  if (canonicalJson(consumedInventory(nativeInputs(root))) !== canonicalJson(consumedInventory(inventory))) {
    throw new Error('FEATURE_CAPTURE_INVENTORY_MISMATCH')
  }
}
