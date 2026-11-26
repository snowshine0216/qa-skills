// The test login a new Jira ticket carries (SPEC-duplicates-and-login L1, SPEC-actions F4 amended 2026-11-23), pure:
//   loginLine           "Login: <user> / <password>" from the case's account.user and account.password only (the
//                       spec's login, or the console's CI password standing in for it: derived:account.ciPassword);
//                       never ciPassword / webServerPassword as such. Empty password → "(no password)", unresolved or
//                       missing → "(password not known)", no resolved user → null (no line).
//   withLoginParagraph  the create payload's ADF description with that line as one literal paragraph at the end of the
//                       Environment section (right before the composed Evidence heading). A paragraph node, not
//                       markdown, so the password is sent verbatim (markdownToAdf would read *, _ and ` as marks).
//   passwordSecrets     that password as the create call's extra secret (redacted before the error text is cut).
//   withoutPassword     a text the attempt records (a refused create's Jira error) with that password as [redacted]
//                       (a second net behind passwordSecrets).
// Added at send time only (file/createPayload.mjs), after ticket.json and the composed bodies passed the secret checks;
// nothing `run.sh file` writes or prints holds it.
const textOf = (field) => (field != null && Object.hasOwn(field, 'value') && typeof field.value === 'string' ? field.value : null)

const passwordPart = (field) => {
  const password = textOf(field)
  if (password === null) return ' (password not known)'
  return password === '' ? ' (no password)' : ` / ${password}`
}

/** @returns {string | null} */
export const loginLine = (account) => {
  const user = textOf(account?.user)
  return user ? `Login: ${user}${passwordPart(account.password)}` : null
}

/** The account's non-empty password as a secrets list ([] when none): jiraIo redacts it before its 300-char cut. */
export const passwordSecrets = (account) => {
  const password = textOf(account?.password)
  return password ? [password] : []
}

/** The text with every occurrence of the account's non-empty password replaced by [redacted]. */
export const withoutPassword = (text, account) => {
  const password = textOf(account?.password)
  return password ? text.replaceAll(password, '[redacted]') : text
}

const isEvidenceHeading = (node) =>
  node?.type === 'heading' && (node.content ?? []).map((c) => c.text ?? '').join('') === 'Evidence'

const lastIndex = (list, test) => list.reduce((found, item, i) => (test(item) ? i : found), -1)

/** A new ADF doc with the line inserted (appended when no Evidence heading); the doc itself when line is null. */
export const withLoginParagraph = (adf, line) => {
  if (!line) return adf
  const paragraph = { type: 'paragraph', content: [{ type: 'text', text: line }] }
  const at = lastIndex(adf.content, isEvidenceHeading)
  const slot = at === -1 ? adf.content.length : at
  return { ...adf, content: [...adf.content.slice(0, slot), paragraph, ...adf.content.slice(slot)] }
}

/** D7: the account with a password from the credential store when its own is not resolved (stored: string | null). */
export const withStoredPassword = (account, stored) => {
  if (!account || textOf(account.password) !== null || typeof stored !== 'string' || stored === '') return account
  return { ...account, password: { value: stored, source: 'derived:account.ciPassword', secret: true } }
}
