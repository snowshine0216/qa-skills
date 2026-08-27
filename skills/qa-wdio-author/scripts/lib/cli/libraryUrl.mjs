const LIBRARY_PATH_MARK = 'MicroStrategyLibrary'

function asUrl(value) {
  try {
    return new URL(String(value ?? ''))
  } catch {
    throw new Error(`invalid Library URL: ${value}`)
  }
}

function assertHttpsLibraryUrl(url) {
  if (url.protocol !== 'https:') throw new Error('Library URL must use https')
  if (url.username || url.password) throw new Error('Library URL must not include userinfo')
  if (!url.pathname.includes(LIBRARY_PATH_MARK)) {
    throw new Error(`Library URL path must contain ${LIBRARY_PATH_MARK}`)
  }
}

export function canonicalizeLibraryUrl(value) {
  const url = asUrl(value)
  assertHttpsLibraryUrl(url)
  const pathname = url.pathname.endsWith('/') ? url.pathname : `${url.pathname}/`
  return `${url.origin}${pathname}`
}
