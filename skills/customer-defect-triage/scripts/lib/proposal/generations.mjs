const accountIdOf = (row) => row?.accountId ?? (typeof row === 'string' ? row : null)

export const generationKey = (row) =>
  `${row?.issueKey ?? ''}\0${row?.lifecycleGeneration ?? ''}\0${row?.asOfCutoff ?? ''}`

const withinCutoff = (processor, asOfCutoff) => {
  const observed = processor?.firstProcessedAt ?? processor?.lastProcessedAt
  return !observed || !asOfCutoff || Date.parse(observed) <= Date.parse(asOfCutoff)
}

export const processorsOf = (row) => (row?.processedBy ?? []).filter((processor) =>
  accountIdOf(processor) && withinCutoff(processor, row.asOfCutoff))

export const distinctAccounts = (processors) => [...new Set(processors.map(accountIdOf).filter(Boolean))]

const mergedStatus = (accounts, rows) => {
  if (accounts.length > 0) return 'complete'
  if (rows.every((row) => row.processingEvidenceStatus === 'complete')) return 'complete'
  return rows.find((row) => row.processingEvidenceStatus)?.processingEvidenceStatus ?? 'unresolved'
}

export const mergeGeneration = (rows) => {
  const accounts = distinctAccounts(rows.flatMap(processorsOf))
  return {
    ...rows[0],
    processedBy: accounts.map((accountId) => ({ accountId })),
    processingEvidenceStatus: mergedStatus(accounts, rows),
  }
}
