const RELEASE_TOKEN = /^\d{2}\.\d{2}$/

export function isReleaseToken(value) {
  return typeof value === 'string' && RELEASE_TOKEN.test(value)
}

function requireReleaseToken(value) {
  if (!isReleaseToken(value)) {
    throw new Error(`invalid release token: ${value}`)
  }
  return value
}

function quoted(value) {
  return `"${value}"`
}

function quotedList(values) {
  return (Array.isArray(values) ? values : []).map(quoted).join(', ')
}

function accountIds(excludes) {
  return (Array.isArray(excludes) ? excludes : [])
    .map((row) => row?.accountId)
    .filter((id) => typeof id === 'string' && id !== '')
    .join(', ')
}

export function featureJql(release, config = {}) {
  const token = requireReleaseToken(release)
  const projects = quotedList(config.projects)
  const owners = accountIds(config.qaOwnerExclude)
  return [
    `${quoted(config.releaseField)} = ${token}`,
    `type = ${config.issueType}`,
    `project in (${projects})`,
    `${quoted(config.qaOwnerField)} not in (${owners})`,
  ].join(' AND ')
}
