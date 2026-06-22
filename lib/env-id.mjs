// Pure: derive a stable env id (first host label) from an environment URL.
// Used by ≥2 skills (strategy-object-inventory + consumers) so it lives in lib/.

export function envIdFromUrl(url) {
  if (typeof url !== 'string' || url.trim() === '') {
    throw new Error('envIdFromUrl: url must be a non-empty string')
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`
  let host
  try {
    host = new URL(withScheme).hostname
  } catch {
    throw new Error(`envIdFromUrl: could not parse url '${url}'`)
  }
  if (!host) throw new Error(`envIdFromUrl: no host in url '${url}'`)
  return host.split('.')[0].toLowerCase()
}
