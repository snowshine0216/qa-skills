export function bindMapKeys(requirements) {
  const declared = Array.isArray(requirements) ? requirements : []
  return declared.map((item) => item.key)
}

function valueForKind(kind) {
  if (kind === 'object_id_name') return { id: '', name: '' }
  if (kind === 'string_array') return ['']
  return null
}

export function bindMapSkeleton(requirements) {
  const declared = Array.isArray(requirements) ? requirements : []
  return Object.fromEntries(
    declared.flatMap((item) => {
      const value = valueForKind(item.kind)
      return value == null ? [] : [[item.key, value]]
    }),
  )
}

export { bindMapSkeleton as bindSkeleton }
