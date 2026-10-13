const binding = JSON.parse(document.querySelector('meta[name="fc-fixture"]').content)
const byId = id => document.getElementById(id)
const blocked = ['blocked', 'fail-block'].includes(binding.mode)
byId('apply-filter').disabled = blocked
byId('prerequisite').textContent = blocked ? 'Filter data unavailable' : 'Synthetic data ready'
byId('submit').addEventListener('click', () => {
  byId('prompt-result').textContent = ['fail', 'fail-block'].includes(binding.mode) ?
    'Prompt failed: synthetic regression' : 'Prompt accepted: ' + byId('prompt').value
})
byId('apply-filter').addEventListener('click', () => {
  byId('rows').textContent = 'Rows: ' + byId('filter').value
})
byId('reset').addEventListener('click', () => { byId('rows').textContent = 'Rows: North, South' })
