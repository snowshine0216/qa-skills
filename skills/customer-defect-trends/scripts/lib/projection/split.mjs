export function matchesSplit(record, split) {
  if (split == null) return true
  return record[split.kind] === split.side
}

const countSide = (records, field, side) =>
  records.filter((record) => record[field] === side).length

export function splitCounts(records) {
  return {
    escalated: {
      yes: countSide(records, 'escalated', true),
      no: countSide(records, 'escalated', false),
    },
    regression: {
      yes: countSide(records, 'regression', true),
      no: countSide(records, 'regression', false),
    },
  }
}
