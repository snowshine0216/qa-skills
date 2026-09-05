const historiesFrom = (changelog) => {
  if (Array.isArray(changelog)) return changelog
  if (Array.isArray(changelog?.histories)) return changelog.histories
  if (Array.isArray(changelog?.values)) return changelog.values
  return []
}

const isStatusToDone = (item) => item?.field === 'status' && item?.toString === 'Done'

export function firstToDoneAt({ statusCategory, changelog, resolutiondate } = {}) {
  const histories = historiesFrom(changelog)
  for (const history of histories) {
    const items = Array.isArray(history?.items) ? history.items : []
    if (items.some(isStatusToDone)) return history.created
  }
  if (statusCategory === 'done' && resolutiondate) return resolutiondate
  return null
}
