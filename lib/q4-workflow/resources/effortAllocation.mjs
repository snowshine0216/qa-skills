import { identityOf } from './contract.mjs'

export function allocateEffort(entries, declarations, viewId) {
  const issues = entries.filter(entry => entry.shared && !declarations.some(item => item.identity === identityOf(entry)))
    .map(entry => 'Missing effort allocation: ' + identityOf(entry))
  const counted = entries.map(entry => {
    if (!viewId) return entry
    const share = declarations.find(item => item.identity === identityOf(entry))?.shares.find(item => item.viewId === viewId)?.share
    const minutes = share === undefined ? { state: 'unknown', reason: 'No declared effort allocation for view ' + viewId } :
      entry.minutes.state === 'known' ? { ...entry.minutes, value: entry.minutes.value * share } : entry.minutes
    return { ...entry, minutes }
  })
  return { counted, issues }
}
