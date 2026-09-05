export const parseTokens = (text) =>
  String(text ?? '').split(',').map((part) => part.trim()).filter((part) => part.length > 0)

export const emptyForm = () => ({
  deliverySurface: '',
  capability: '',
  rcaClass: '',
  rcaGist: '',
})

const listText = (values) => (Array.isArray(values) && values.length > 0 ? values.join(', ') : '')

export function formFromItem(item) {
  const draft = item?.draft
  return {
    deliverySurface: listText(item?.deliverySurface) || listText(draft?.deliverySurface),
    capability: listText(item?.capability) || listText(draft?.capability),
    rcaClass: item?.rcaClass || draft?.rcaClass || '',
    rcaGist: item?.rcaGist || draft?.rcaGist || '',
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

export const initialOverlayState = () => ({
  queue: { attention: [], rest: [] },
  selectedKey: null,
  item: null,
  form: emptyForm(),
  error: null,
})

export const withQueue = (state, queue) => ({
  ...state,
  queue: {
    attention: [...(queue?.attention ?? [])],
    rest: [...(queue?.rest ?? [])],
  },
})

export const withItem = (state, item) => ({
  ...state,
  selectedKey: item?.key ?? null,
  item,
  form: formFromItem(item),
  error: null,
})

export const withForm = (state, form) => ({ ...state, form: { ...state.form, ...form } })

export const withError = (state, error) => ({ ...state, error })

export const firstQueueKey = (queue) =>
  queue?.attention?.[0]?.key ?? queue?.rest?.[0]?.key ?? null
