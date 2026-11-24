// What a formal record may hold about a path or a free-text value. Pure. No record holds a credential, a cookie,
// a URL query string or a local home path (formal-records spec, item 7). The scorecard's formal reader runs
// scrubText again on the free text it shows (harness-scorecard readers/formal/records.mjs).
import { isAbsolute, relative, sep } from 'node:path';

// A path inside the main checkout, relative to it with forward slashes; anything else (or the root itself) is null.
export function recordPath(path, root) {
  if (!path || !root) return null;
  const rel = relative(root, path);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null;
  return rel.split(sep).join('/');
}

// A credential name anywhere inside a word or header name (authtoken, identityToken, JSESSIONID, X-MSTR-AuthToken).
const NAME = String.raw`[\w-]*?(?:password|passwd|pwd|token|secret|api[_-]?key|authorization|session(?:id)?|cookie)[\w-]*`;
// key = value, key: value, "key":"value": the key may be quoted, the value quoted (spaces allowed) or bare.
const CREDENTIAL = new RegExp(String.raw`(["']?)(${NAME})\1\s*([=:])\s*("[^"]*"|'[^']*'|(?!<redacted>)[^\s;&,}"']+)`, 'gi');
// Authorization: Bearer <token> (the scheme and the token are one value).
const AUTH_SCHEME = /\b((?:proxy-)?authorization)(["']?\s*[:=]\s*["']?)(?:bearer|basic|token|digest|negotiate)\s+[^\s"',;]+/gi;
const COOKIE = /\b(cookie|set-cookie)\s*:\s*[^\n]*?(?=\s+\w+\s*[=:]|$)/gi;
// scheme://user:pass@host → scheme://host
const USERINFO = /\b([a-z][\w+.-]*:\/\/)[^\s/?#@'"]+@/gi;
const QUERY = /(\bhttps?:\/\/[^\s?#'"]+)[?#][^\s'"]*/gi;
// A query string on anything else (a path, a bare host): "?key=value..." up to the next space.
const BARE_QUERY = /\?[\w.-]+=[^\s'"]*/g;
// Any local home folder (not only this machine's): /Users/<name>, /home/<name>, C:\Users\<name>, at a word start.
const ANY_HOME = /(?<=^|[\s"'(=])(?:\/Users\/|\/home\/|[A-Za-z]:\\Users\\)[^\\/\s"')]+/g;

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const redactValue = value => (/^["']/.test(value) ? `${value[0]}<redacted>${value[0]}` : '<redacted>');
const redactPair = (_, quote, name, mark, value) => `${quote}${name}${quote}${mark}${redactValue(value)}`;

// A free-text value with URL userinfo, query strings, credential pairs and home folders taken out.
export function scrubText(text, { home } = {}) {
  if (text === null || text === undefined) return null;
  const noHome = home ? String(text).replace(new RegExp(escapeRegExp(home), 'g'), '~') : String(text);
  return noHome.replace(ANY_HOME, '~').replace(USERINFO, '$1').replace(QUERY, '$1').replace(BARE_QUERY, '')
    .replace(AUTH_SCHEME, (_, name, mark) => `${name}${mark.replace(/["'\s]+$/, ' ').replace(/^\s+/, '')}<redacted>`)
    .replace(COOKIE, (_, name) => `${name}: <redacted>`)
    .replace(CREDENTIAL, redactPair);
}

// A folder-safe name: letters, digits, dot, underscore and dash; runs of anything else become one dash.
export const slug = text => String(text).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
