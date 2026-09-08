export function goldenTwoByTwoRows() {
  const factorTrueEvents = Array.from({ length: 6 }, () => ({ factor: true, outcome: true }))
  const factorTrueNonEvents = Array.from({ length: 14 }, () => ({ factor: true, outcome: false }))
  const factorFalseEvents = Array.from({ length: 4 }, () => ({ factor: false, outcome: true }))
  const factorFalseNonEvents = Array.from({ length: 76 }, () => ({ factor: false, outcome: false }))
  return freezeContrastRows([
    ...factorTrueEvents,
    ...factorTrueNonEvents,
    ...factorFalseEvents,
    ...factorFalseNonEvents,
  ])
}

export function freezeContrastRows(rows) {
  return Object.freeze((rows ?? []).map((row) => Object.freeze({ ...row })))
}
