const configuredKinds = (value, policy, key) => Object.entries({
  automation: key === 'accountId' ? policy?.automationAccountIds : policy?.automationDisplayNames,
  integration: key === 'accountId' ? policy?.integrationAccountIds : policy?.integrationDisplayNames,
}).filter(([, values]) => values?.includes(value)).map(([kind]) => kind)

const unambiguousKind = (kinds) => kinds.length === 1 ? kinds[0] : null

const configuredAccountKind = (author, policy) => typeof author?.accountId === 'string'
  ? unambiguousKind(configuredKinds(author.accountId, policy, 'accountId'))
  : null

const missingAccountId = (author) => author?.accountId == null || author.accountId === ''

const configuredDisplayKind = (author, policy) => !missingAccountId(author) || author?.accountType === 'app' ||
  typeof author?.displayName !== 'string'
  ? null
  : unambiguousKind(configuredKinds(author.displayName, policy, 'displayName'))

export const classifyAuthor = (author, policy) => configuredAccountKind(author, policy) ??
  configuredDisplayKind(author, policy) ?? (author?.accountType === 'atlassian' ? 'human' : 'unknown')
