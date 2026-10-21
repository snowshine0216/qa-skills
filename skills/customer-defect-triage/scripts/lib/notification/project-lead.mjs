const PROJECT_LEADS = Object.freeze({
  BCVE: 'yaolli',
  BCDA: 'yaolli',
  BCFR: 'yaolli',
  BCED: 'sxiong',
  BCIN: 'sxiong',
  BCSA: 'sxiong',
})

export const projectLeadName = (row) => {
  const projectKey = String(row?.issueKey ?? '').split('-')[0]
  return PROJECT_LEADS[projectKey] ?? null
}
