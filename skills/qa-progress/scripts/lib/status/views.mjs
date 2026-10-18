import { attributionView } from '../attribution/view.mjs'
import { readIndexed } from '../ledger/index.mjs'

const VIEWS = {
  attribution: async store => attributionView((await readIndexed(store, 'findings'))
    .map(record => ({ ...record.snapshot, recordedAt: record.history[0].recordedAt }))),
}

export async function readViews(store, names = []) {
  if (!Array.isArray(names) || names.some(name => !VIEWS[name])) throw new Error('INVALID_REQUEST')
  let views = {}
  for (const name of names) views = { ...views, [name]: await VIEWS[name](store) }
  return views
}
