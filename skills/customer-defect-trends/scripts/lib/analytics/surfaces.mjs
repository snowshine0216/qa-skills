const uniqueSorted = (ids) => [...new Set(ids.filter(Boolean))].sort()

const surfacesOf = (row) => uniqueSorted(
  (Array.isArray(row?.surfaces) ? row.surfaces : [])
    .filter((surface) => typeof surface === 'string' && surface.length > 0),
)

const emptySurface = () => ({ familyIds: [], changeIds: [] })

function addId(bySurface, surface, key, id) {
  const current = bySurface[surface] ?? emptySurface()
  return {
    ...bySurface,
    [surface]: { ...current, [key]: [...current[key], id] },
  }
}

function finalizeBucket({ familyIds, changeIds }) {
  const families = uniqueSorted(familyIds)
  const changes = uniqueSorted(changeIds)
  return {
    familyCount: families.length,
    changeCount: changes.length,
    familyIds: families,
    changeIds: changes,
  }
}

function collect(rows, idKey, membershipKey) {
  return rows.reduce((state, row) => {
    const surfaces = surfacesOf(row)
    if (surfaces.length === 0) {
      return { ...state, unmapped: [...state.unmapped, row[idKey]] }
    }
    return {
      ...state,
      bySurface: surfaces.reduce(
        (bySurface, surface) => addId(bySurface, surface, membershipKey, row[idKey]),
        state.bySurface,
      ),
    }
  }, { bySurface: {}, unmapped: [] })
}

function mergeBySurface(familyState, changeState) {
  const names = uniqueSorted([
    ...Object.keys(familyState.bySurface),
    ...Object.keys(changeState.bySurface),
  ])
  return Object.fromEntries(names.map((surface) => [surface, finalizeBucket({
    familyIds: familyState.bySurface[surface]?.familyIds ?? [],
    changeIds: changeState.bySurface[surface]?.changeIds ?? [],
  })]))
}

export function reconcileSurfaceMemberships({ families, changes } = {}) {
  const familyList = Array.isArray(families) ? families : []
  const changeList = Array.isArray(changes) ? changes : []
  const familyState = collect(familyList, 'familyId', 'familyIds')
  const changeState = collect(changeList, 'changeId', 'changeIds')
  const familyIds = uniqueSorted(familyList.map((row) => row.familyId))
  const changeIds = uniqueSorted(changeList.map((row) => row.changeId))
  return {
    global: {
      familyCount: familyIds.length,
      changeCount: changeIds.length,
      familyIds,
      changeIds,
    },
    bySurface: mergeBySurface(familyState, changeState),
    unmapped: {
      familyIds: uniqueSorted(familyState.unmapped),
      changeIds: uniqueSorted(changeState.unmapped),
    },
  }
}
