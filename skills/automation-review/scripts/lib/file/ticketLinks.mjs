// Links and mentions in the agent-written ticket text (security M5), pure. The text is written after the approval from
// product-shaped input (page text, console lines), so it may only link to the case's own hosts and may not notify
// anyone:
//   linkHosts(kase)        the Jira host, the case's Library host (its resolved baseUrl) and its Jenkins build host
//   linksOutside(text, hosts) a URL (any scheme://, a bare www. host, javascript: / data: / file: / mailto:) pointing
//                          outside `hosts`; the host is compared without user info and port
//   mentionsAccount(text)  a Jira mention: [~accountid:…], [~user] or an @name of an account
import { JIRA_BROWSE } from '../render/actions.mjs'

const URL_AUTHORITY = /\b([a-z][a-z0-9+.-]*):\/\/([^\s/?#)\]|"'<>]*)/gi
const BARE_WWW = /(?<![\w.@/-])(www\.[a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi
const BAD_SCHEME = /\b(?:javascript|data|vbscript|file|mailto):/i
const WIKI_MENTION = /\[~[^\]]*\]/
const AT_MENTION = /(?<![\w.@/+-])@[A-Za-z][\w.-]*\b(?![\w/])/

const hostOf = (url) => {
  try {
    return new URL(url).hostname.toLowerCase() || null
  } catch {
    return null
  }
}

const authorityHost = (authority) => authority.slice(authority.lastIndexOf('@') + 1).replace(/:\d*$/, '').toLowerCase()

/** The hosts a ticket may link to, first the Jira host. */
export const linkHosts = (kase) => {
  const library = typeof kase?.baseUrl?.value === 'string' ? hostOf(kase.baseUrl.value) : null
  const jenkins = typeof kase?.build?.url === 'string' ? hostOf(kase.build.url) : null
  return [...new Set([hostOf(JIRA_BROWSE), library, jenkins].filter(Boolean))]
}

const schemeLinksOut = (text, allowed) => [...text.matchAll(URL_AUTHORITY)]
  .some(([, scheme, authority]) => !['http', 'https'].includes(scheme.toLowerCase()) || !allowed.has(authorityHost(authority)))

/** True when the text links outside `hosts` (lower-case host names). */
export const linksOutside = (text, hosts) => {
  const allowed = new Set(hosts.map((h) => h.toLowerCase()))
  if (BAD_SCHEME.test(text) || schemeLinksOut(text, allowed)) return true
  return [...text.matchAll(BARE_WWW)].some(([, host]) => !allowed.has(host.toLowerCase()))
}

/** True when the text mentions a Jira account. */
export const mentionsAccount = (text) => WIKI_MENTION.test(text) || AT_MENTION.test(text)
