export function sourceUsable(snapshot, sourceId, complete = false) {
  const source = snapshot.sources?.find(item => item.sourceId === sourceId)
  return source?.authoritative === true && (complete ? source.status === 'complete' :
    ['complete', 'partial'].includes(source.status))
}

export function mappingUsable(snapshot) {
  const mapping = snapshot.mapping
  return mapping?.authoritative === true && mapping.frozen === true && Boolean(mapping.id && mapping.version) &&
    sourceUsable(snapshot, mapping.sourceId) && mapping.products && mapping.statuses
}

export const category = (mapping, statusId) => ['done', 'new', 'indeterminate'].includes(mapping.statuses?.[statusId]) ?
  mapping.statuses[statusId] : null
