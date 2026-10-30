(() => {
const equal = (left, right) => {
  const canonical = value => value && typeof value === 'object' ? JSON.stringify(Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))) : value
  return canonical(left) === canonical(right)
}
function render(document, record, value) {
  const script = record.kind === 'job-outcome'
  const select = document.getElementById('correction-value')
  const options = script ? [['fixed','Fixed claim'],['not-fixed','Not fixed'],['blocked','Blocked']] :
    [['ai-verify-pass','Passed'],['ai-verify-failed','Failed'],['ai-verify-blocked','Blocked']]
  select.innerHTML = options.map(([key,label]) => `<option value="${key}">${label}</option>`).join('')
  select.value = script ? value?.outcome ?? '' : value
  document.getElementById('script-fields').hidden = !script
  if (!script) return
  for (const key of ['class','reason','note']) document.getElementById(`script-${key}`).value = value?.[key] ?? ''
}
function read(document, record) {
  if (record?.kind !== 'job-outcome') return document.getElementById('correction-value').value
  return { outcome: document.getElementById('correction-value').value,
    ...Object.fromEntries(['class','reason','note'].map(key => [key, document.getElementById(`script-${key}`).value])) }
}
globalThis.qaScriptControls = { render, read, equal }
})()
