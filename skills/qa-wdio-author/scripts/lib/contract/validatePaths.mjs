import { CONTRACT_PATH_ROOT } from './schema.mjs'

const WDIO_DIR = 'tests/wdio'

function isEmptyOrDot(segment) {
  return segment === '' || segment === '.' || segment === '..'
}

export function relativePathError(path, field) {
  if (typeof path !== 'string' || path === '') {
    return `${field} must be a repo-relative posix path`
  }
  if (path.includes('\\') || path.startsWith('/') || path.startsWith('./')) {
    return `${field} must be a repo-relative posix path`
  }
  const segments = path.split('/')
  if (segments.some(isEmptyOrDot)) return `${field} must be a repo-relative posix path`
  if (path === WDIO_DIR) return `${field} must include a file segment`
  return null
}

export function wdioPathError(path, field) {
  const relative = relativePathError(path, field)
  if (relative) return relative
  if (!path.startsWith(CONTRACT_PATH_ROOT)) return `${field} must stay under tests/wdio/`
  return null
}

export function declaredPathError(path, field) {
  return relativePathError(path, field)
}
