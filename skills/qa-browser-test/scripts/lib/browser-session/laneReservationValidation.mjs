const normalized = (value) => String(value ?? '').trim().toLowerCase()
const unitId = (unit) => unit?.id ?? unit?.unit_id

function assertUnique(seen, value, label) {
  if (seen.has(value)) throw new Error(`inventory account reservation has duplicate ${label} '${value}'`)
  seen.add(value)
}

export function assertValidLaneReservations({ reservations = [], runnableUnits = [], maxLanes }) {
  const seenLanes = new Set()
  const seenUnits = new Set()
  const seenUsers = new Set()
  for (const reservation of reservations) {
    const lane = reservation?.lane
    const username = normalized(reservation?.username)
    const reservedUnit = reservation?.unit_id
    if (!Number.isInteger(lane) || lane < 1 || lane > maxLanes) {
      throw new Error(`inventory account reservation lane '${String(lane)}' is outside 1..${maxLanes}`)
    }
    if (!username) throw new Error(`inventory account reservation for lane ${lane} has a blank username`)
    if (!reservedUnit || unitId(runnableUnits[lane - 1]) !== reservedUnit) {
      throw new Error(`inventory account reservation for lane ${lane} does not match its exact unit`)
    }
    assertUnique(seenLanes, lane, 'lane')
    assertUnique(seenUnits, reservedUnit, 'unit')
    assertUnique(seenUsers, username, 'normalized username')
  }
}
