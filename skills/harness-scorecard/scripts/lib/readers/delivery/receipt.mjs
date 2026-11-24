// The receipt of one release read (plan D2: `delivery@<release>`). Pure. Codes and counts only.
// 'error' = the population could not be read (no rows); 'partial' = any warning or quarantine.
export const deliveryReceipt = ({ sourceId, startedAt, finishedAt, itemsRead = 0, quarantine = [], warnings = [], error = null }) => ({
  sourceId,
  startedAt,
  finishedAt,
  status: error ? 'error' : quarantine.length || warnings.length ? 'partial' : 'ok',
  itemsRead,
  itemsExpected: null,
  quarantined: quarantine,
  warnings,
  error,
})

// A release receipt with the GitHub part added: more rows, quarantine and warnings. An error stays an error.
export const withGithub = (receipt, { itemsRead = 0, quarantine = [], warnings = [], finishedAt = receipt.finishedAt }) => {
  const quarantined = [...receipt.quarantined, ...quarantine]
  const allWarnings = [...receipt.warnings, ...warnings]
  const status = receipt.error ? 'error' : quarantined.length || allWarnings.length ? 'partial' : 'ok'
  return { ...receipt, finishedAt, status, itemsRead: receipt.itemsRead + itemsRead, quarantined, warnings: allWarnings }
}
