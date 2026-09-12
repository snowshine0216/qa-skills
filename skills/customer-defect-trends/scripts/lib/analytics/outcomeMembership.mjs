export const uniqueSorted = (ids) => [...new Set(ids.filter(Boolean))].sort()

export const membership = (ids) => {
  const sorted = uniqueSorted(ids)
  return { ids: sorted, count: sorted.length }
}
