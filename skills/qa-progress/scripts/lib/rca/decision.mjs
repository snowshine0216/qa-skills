// Resolution → short-RCA gate (spec R12, AC26–AC32). First capture, unverified
// workarounds and code-without-checks never draft; only saved+read-back verified paths do.
export function resolveDisposition(input) {
  if (input.path === 'unresolved' || (input.verification == null && input.path !== 'workaround' && input.path !== 'product-fix')) {
    return { disposition: 'awaiting-resolution', draft: false }
  }
  if (input.path === 'product-fix') {
    const verification = input.verification
    if (!verification || verification.verdict !== 'confirmed' || verification.saveStatus !== 'saved' || verification.readback !== true) {
      return { disposition: 'awaiting-verification-evidence', draft: false,
        claims: { jiraProxySupported: Boolean(input.jira || input.delivery), productFixed: false, customerRecovery: false } }
    }
    return { disposition: 'ready', draft: true, claims: { productFixed: true, customerRecovery: false } }
  }
  if (input.path === 'workaround') {
    const workaround = input.workaround ?? {}
    if (workaround.verified !== true || workaround.effective !== true) {
      return { disposition: 'pending-verification', draft: false,
        claims: { productFixed: false, customerRecovery: false } }
    }
  }
  const save = input.verification?.saveStatus
  if (save === 'failed' || save === 'uncertain' || input.verification?.readback !== true) {
    return { disposition: 'pending-export', draft: false, pendingExport: input.verification?.pendingExport ??
      { retryKey: `verify:${input.issueKey}`, event: { kind: 'workaround-verification', issueKey: input.issueKey } } }
  }
  if (!input.verification?.workId || !input.verification?.revisionId || !input.verification?.digest) {
    return { disposition: 'pending-export', draft: false }
  }
  return { disposition: 'ready', draft: true }
}
