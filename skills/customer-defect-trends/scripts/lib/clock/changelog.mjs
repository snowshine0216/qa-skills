import { parseClock } from './parse.mjs'

export const isChangelogProvided = (changelog) => changelog !== undefined

export function historiesFrom(changelog) {
  if (Array.isArray(changelog)) return changelog
  if (Array.isArray(changelog?.histories)) return changelog.histories
  if (Array.isArray(changelog?.values)) return changelog.values
  return []
}

const statusItems = (history) => {
  const items = Array.isArray(history?.items) ? history.items : []
  return items.filter((item) => item?.field === 'status')
}

const eventFromItem = (history, index, item) => {
  const created = history?.created
  const ms = parseClock(created)
  if (ms === null) return null
  return {
    created,
    ms,
    index,
    fromString: item?.fromString ?? null,
    toString: item?.toString ?? null,
  }
}

export function statusEvents(changelog) {
  return historiesFrom(changelog)
    .flatMap((history, index) => statusItems(history)
      .map((item) => eventFromItem(history, index, item))
      .filter(Boolean))
    .toSorted((left, right) => left.ms - right.ms || left.index - right.index)
}
