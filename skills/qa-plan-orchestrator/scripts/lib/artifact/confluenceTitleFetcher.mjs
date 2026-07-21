/**
 * Extract the numeric page id from a standard Confluence page URL of the form:
 *   https://<host>/wiki/spaces/<space>/pages/<id>/<slug>
 *
 * Returns null for tinyui (/wiki/x/...) and non-Confluence URLs. Non-fatal.
 */
export function extractPageId(url) {
  if (!url || typeof url !== 'string') return null
  const match = url.match(/\/wiki\/spaces\/[^/]+\/pages\/(\d+)(?:\/|$)/)
  return match ? match[1] : null
}

/**
 * Fetch the Confluence page title for a given page URL. Non-fatal — returns null on any error.
 *
 * @param {string} url
 * @param {{ baseUrl?: string, email?: string, apiToken?: string }} env
 * @returns {Promise<string|null>}
 */
export async function fetchConfluencePageTitle(url, env) {
  const pageId = extractPageId(url)
  if (!pageId) return null
  if (!env?.baseUrl || !env?.email || !env?.apiToken) return null

  const apiUrl = `${env.baseUrl.replace(/\/$/, '')}/api/v2/pages/${pageId}`
  const auth = Buffer.from(`${env.email}:${env.apiToken}`).toString('base64')

  try {
    const res = await fetch(apiUrl, {
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: 'application/json',
      },
    })
    if (!res.ok) return null
    const body = await res.json()
    return typeof body?.title === 'string' && body.title.length > 0 ? body.title : null
  } catch {
    return null
  }
}
