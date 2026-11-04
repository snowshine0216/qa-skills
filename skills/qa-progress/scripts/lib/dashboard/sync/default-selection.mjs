// M1: a registered file source is pinned by SHA-256, so once those exact bytes are retained a re-read can add
// nothing. It stays registered (history) but is unticked in the default Sync set. Live provider capabilities and
// files not yet retained stay ticked.
const isCapability = descriptor => typeof descriptor.type === 'string' && descriptor.type.endsWith('-capability')

// Pure: catalog descriptors and retained {id, sha256} refs → each source's default Sync choice.
export function defaultSelection(descriptors, retained) {
  const kept = new Set(retained.map(ref => JSON.stringify([ref.id, ref.sha256])))
  return descriptors.map(descriptor => !isCapability(descriptor) && kept.has(JSON.stringify([descriptor.id, descriptor.sha256]))
    ? { id: descriptor.id, defaultSelected: false, reason: 'RETAINED_FILE' } : { id: descriptor.id, defaultSelected: true })
}
