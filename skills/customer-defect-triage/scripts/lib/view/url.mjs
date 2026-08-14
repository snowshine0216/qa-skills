const trimSlash = (value) => String(value ?? '').replace(/\/+$/, '')

export const issueUrl = (baseUrl, issueKey) =>
  `${trimSlash(baseUrl || 'https://microstrategy.atlassian.net')}/browse/${issueKey}`
