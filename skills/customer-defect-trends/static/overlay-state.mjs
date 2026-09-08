export const parseTokens = (text) =>
  String(text ?? '').split(',').map((part) => part.trim()).filter((part) => part.length > 0)

export const emptyForm = () => ({
  deliverySurface: '',
  capability: '',
  rcaClass: '',
  rcaGist: '',
  note: '',
})

const listText = (values) => (Array.isArray(values) && values.length > 0 ? values.join(', ') : '')

const emptyTokens = (values) => !Array.isArray(values) || values.length === 0

export const draftMissing = (item) =>
  item != null
  && item.draft == null
  && emptyTokens(item.deliverySurface)
  && emptyTokens(item.capability)
  && item.rcaClass == null

export function formFromItem(item) {
  const draft = item?.draft
  return {
    deliverySurface: listText(item?.deliverySurface) || listText(draft?.deliverySurface),
    capability: listText(item?.capability) || listText(draft?.capability),
    rcaClass: item?.rcaClass || draft?.rcaClass || '',
    rcaGist: item?.rcaGist || draft?.rcaGist || '',
    note: '',
  }
}

export function overlayFromForm(form) {
  const overlay = {}
  if (String(form.deliverySurface ?? '').trim()) {
    overlay.deliverySurface = parseTokens(form.deliverySurface)
  }
  if (String(form.capability ?? '').trim()) {
    overlay.capability = parseTokens(form.capability)
  }
  if (form.rcaClass) {
    overlay.rcaClass = form.rcaClass
    overlay.rcaGist = form.rcaGist
  }
  return overlay
}

export const UNASSIGNED_CUSTOMER = 'Unassigned'

const customerNames = (item) => {
  const names = (item?.customers ?? []).filter((name) => typeof name === 'string' && name.length > 0)
  return names.length > 0 ? names : [UNASSIGNED_CUSTOMER]
}

export function groupItemsByCustomer(items) {
  const groups = new Map()
  for (const item of items ?? []) {
    for (const name of customerNames(item)) {
      groups.set(name, [...(groups.get(name) ?? []), item])
    }
  }
  return [...groups.entries()].map(([customer, grouped]) => ({
    customer,
    count: grouped.length,
    items: grouped,
  }))
}

export const hideRcaProposal = (state) =>
  state?.item?.blind === true && state?.blindRevealed !== true

export const isRefreshPaused = (state) =>
  state?.refreshStatus === 'awaiting_assessment'
  || (state?.refreshStatus != null && state?.fullRefreshComplete === false)

export const initialOverlayState = () => ({
  queue: { attention: [], rest: [] },
  selectedKey: null,
  item: null,
  form: emptyForm(),
  error: null,
  groupBy: true,
  blindRevealed: false,
  refreshStatus: null,
  fullRefreshComplete: true,
})

export const withGroupBy = (state, groupBy) => ({ ...state, groupBy: groupBy === true })

export const withQueue = (state, queue) => ({
  ...state,
  queue: {
    attention: [...(queue?.attention ?? [])],
    rest: [...(queue?.rest ?? [])],
  },
  refreshStatus: queue?.refreshStatus ?? null,
  fullRefreshComplete: queue?.fullRefreshComplete === true,
})

export const withItem = (state, item) => ({
  ...state,
  selectedKey: item?.key ?? null,
  item,
  form: formFromItem(item),
  error: null,
  blindRevealed: item?.key === state.selectedKey ? state.blindRevealed : false,
})

export const withBlindRevealed = (state, revealed) => ({
  ...state,
  blindRevealed: revealed === true,
})

export const withForm = (state, form) => ({ ...state, form: { ...state.form, ...form } })

export const withError = (state, error) => ({ ...state, error })

export const firstQueueKey = (queue) =>
  queue?.attention?.[0]?.key ?? queue?.rest?.[0]?.key ?? null
