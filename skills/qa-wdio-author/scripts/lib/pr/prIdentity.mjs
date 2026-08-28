// PURE: PR identity from the approved automation contract.

function present(value) {
  return String(value ?? '').trim()
}

function objectsCell(objects) {
  const names = Array.isArray(objects)
    ? objects.map((name) => String(name).trim()).filter(Boolean)
    : []
  return names.length === 0 ? 'none' : names.join(', ')
}

export function renderPrBody(contract) {
  const title = present(contract?.pr?.title)
  const cases = Array.isArray(contract?.selected_cases) ? contract.selected_cases : []
  const rows = cases.map((item) => (
    `| ${[present(item?.id), present(item?.purpose), objectsCell(item?.objects)].join(' | ')} |`
  ))
  return [
    title,
    '',
    '## Automation coverage',
    '',
    '| id | purpose | objects |',
    '|---|---|---|',
    ...rows,
  ].join('\n') + '\n'
}

export function prIdentity(contract) {
  const title = present(contract?.pr?.title)
  return {
    repository: present(contract?.pr?.repository) || present(contract?.repository),
    base: present(contract?.pr?.base) || present(contract?.base),
    head: present(contract?.head),
    title,
    body: renderPrBody(contract),
  }
}
