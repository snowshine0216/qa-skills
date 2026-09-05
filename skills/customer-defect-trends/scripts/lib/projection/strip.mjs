const unlabeledRate = (unlabeled, population) =>
  population === 0 ? 0 : unlabeled / population

const listUnlabeled = (record, field) => record[field].length === 0

const rcaUnlabeled = (record) => record.rcaClass === null

const tier = (records, isUnlabeled) => {
  const population = records.length
  const unlabeled = records.filter(isUnlabeled).length
  return {
    labeled: population - unlabeled,
    unlabeled,
    unlabeledRate: unlabeledRate(unlabeled, population),
  }
}

export function projectStrip(records) {
  return {
    population: records.length,
    stillOpen: records.filter((record) => record.statusCategory !== 'done').length,
    unlabeled: {
      deliverySurface: tier(records, (record) => listUnlabeled(record, 'deliverySurface')),
      capability: tier(records, (record) => listUnlabeled(record, 'capability')),
      rcaClass: tier(records, rcaUnlabeled),
    },
  }
}
