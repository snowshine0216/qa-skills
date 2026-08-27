// PURE: PR identity from the approved automation contract.

function present(value) {
  return String(value ?? '').trim()
}

export function prIdentity(contract) {
  const title = present(contract?.pr?.title)
  return {
    repository: present(contract?.pr?.repository) || present(contract?.repository),
    base: present(contract?.pr?.base) || present(contract?.base),
    head: present(contract?.head),
    title,
    body: title ? `${title}\n` : '',
  }
}
