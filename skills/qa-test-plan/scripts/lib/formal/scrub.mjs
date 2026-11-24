// What a formal record may hold about a path or a free-text value. Pure. No record holds a credential, a cookie,
// a URL query string or a local home path (formal-records spec, item 7).
import { isAbsolute, relative, sep } from 'node:path';

// A path inside the main checkout, relative to it with forward slashes; anything else (or the root itself) is null.
export function recordPath(path, root) {
  if (!path || !root) return null;
  const rel = relative(root, path);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null;
  return rel.split(sep).join('/');
}

const CREDENTIAL = /\b(password|passwd|pwd|token|secret|api[_-]?key|authorization|session(?:id)?|cookie)\s*([=:])\s*(?!<redacted>)[^\s;&,]+/gi;
const COOKIE = /\b(cookie|set-cookie)\s*:\s*[^\n]*?(?=\s+\w+\s*[=:]|$)/gi;
const QUERY = /(\bhttps?:\/\/[^\s?#'"]+)[?#][^\s'"]*/gi;
// A query string on anything else (a path, a bare host): "?key=value..." up to the next space.
const BARE_QUERY = /\?[\w.-]+=[^\s'"]*/g;

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A free-text value with query strings, credential pairs and the home folder taken out.
export function scrubText(text, { home } = {}) {
  if (text === null || text === undefined) return null;
  const noHome = home ? String(text).replace(new RegExp(escapeRegExp(home), 'g'), '~') : String(text);
  return noHome.replace(QUERY, '$1').replace(BARE_QUERY, '')
    .replace(COOKIE, (_, name) => `${name}: <redacted>`)
    .replace(CREDENTIAL, (_, name, mark) => `${name}${mark}<redacted>`);
}

// A folder-safe name: letters, digits, dot, underscore and dash; runs of anything else become one dash.
export const slug = text => String(text).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
