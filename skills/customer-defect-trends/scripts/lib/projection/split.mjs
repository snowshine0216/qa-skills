const isDone = (record) => record.statusCategory === 'done'

export function matchesSplit(record, split) {
  if (split == null) return true
  if (split.kind === 'done') return isDone(record) === split.side
  return record[split.kind] === split.side
}

const countSide = (records, field, side) =>
  records.filter((record) => record[field] === side).length

const countDone = (records, side) =>
  records.filter((record) => isDone(record) === side).length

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
    done: {
      yes: countDone(records, true),
      no: countDone(records, false),
    },
  }
}
