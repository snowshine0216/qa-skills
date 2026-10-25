const expected = ['ai-verify-pass', 'ai-verify-failed', 'ai-verify-blocked', 'qa-plans', 'fix-outcomes', 'rca-stages']
export function dailyHealth(collection) {
  const unavailable = expected.filter(id => !collection.sources.some(source => source.id === id)).map(id => {
    const held = ['fix-outcomes', 'rca-stages'].includes(id)
    const gap = { code: held ? 'source-contract-unavailable' : 'source-not-selected', sourceId: id,
      message: held ? 'Daily outcome source contract is not installed; counts unavailable.' : 'Source not selected for this run; counts unavailable.' }
    return { id, state: 'unavailable', reason: gap.message, gaps: [gap] }
  })
  return { sources: [...collection.sources, ...unavailable], gaps: [...collection.gaps, ...unavailable.flatMap(source => source.gaps)] }
}
