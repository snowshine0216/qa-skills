(() => {
const escapeText = text => text.replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

function jsonText(value, absent = 'unavailable') {
  if (value === undefined) return absent
  if (typeof value === 'string') return value
  const encoded = JSON.stringify(value)
  return encoded === undefined ? absent : encoded
}

const html = (value, absent) => escapeText(jsonText(value, absent))
const record = value => value != null && typeof value === 'object' && !Array.isArray(value)
const primitiveText = value => typeof value === 'string' && value.length > 0

globalThis.qaCalendarJsonDisplay = { html, jsonText, primitiveText, record }
})()
