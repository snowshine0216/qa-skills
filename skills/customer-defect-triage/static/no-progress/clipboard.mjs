const restoreFocus = (active, selection) => {
  if (!active?.isConnected) return
  active.focus({ preventScroll: true })
  if (selection) active.setSelectionRange(...selection)
}

const copyDuringGesture = (text, document) => {
  const active = document.activeElement
  const selection = typeof active?.selectionStart === 'number'
    ? [active.selectionStart, active.selectionEnd, active.selectionDirection] : null
  const ranges = [...Array(document.getSelection()?.rangeCount ?? 0).keys()]
    .map((index) => document.getSelection().getRangeAt(index).cloneRange())
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.readOnly = true
  textarea.tabIndex = -1
  textarea.setAttribute('aria-hidden', 'true')
  textarea.className = 'np-copy-buffer'
  document.body.append(textarea)
  try {
    textarea.select()
    return document.execCommand?.('copy') === true
  } catch {
    return false
  } finally {
    textarea.remove()
    restoreFocus(active, selection)
    const selected = document.getSelection()
    selected?.removeAllRanges()
    ranges.forEach((range) => selected?.addRange(range))
  }
}

// Run the HTTP-compatible copy synchronously while the user gesture is active.
export const copyJql = async (text, { document, navigator, clipboardTimeoutMs = 1500 }) => {
  if (copyDuringGesture(text, document)) return true
  if (!navigator?.clipboard?.writeText) return false
  let timer
  try {
    return await Promise.race([
      Promise.resolve(navigator.clipboard.writeText(text)).then(() => true, () => false),
      new Promise((resolve) => { timer = setTimeout(() => resolve(false), clipboardTimeoutMs) }),
    ])
  } catch { return false }
  finally { clearTimeout(timer) }
}
