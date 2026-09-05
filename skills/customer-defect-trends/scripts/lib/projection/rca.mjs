import { RCA_CLASSES } from '../record/schema.mjs'
import { splitCounts } from './split.mjs'

const unlabeledRate = (unlabeled, n) => (n === 0 ? 0 : unlabeled / n)

const classOrder = new Map(RCA_CLASSES.map((name, index) => [name, index]))

const byCountThenClassOrder = (left, right) =>
  right.count - left.count || classOrder.get(left.rcaClass) - classOrder.get(right.rcaClass)

const rowForClass = (records, rcaClass) => {
  const members = records.filter((record) => record.rcaClass === rcaClass)
  return {
    rcaClass,
    count: members.length,
    splits: splitCounts(members),
  }
}

export function projectRca(records) {
  const n = records.length
  const unlabeled = records.filter((record) => record.rcaClass === null).length
  return {
    labeled: n - unlabeled,
    unlabeled,
    unlabeledRate: unlabeledRate(unlabeled, n),
    rows: RCA_CLASSES.map((rcaClass) => rowForClass(records, rcaClass)).toSorted(byCountThenClassOrder),
  }
}
