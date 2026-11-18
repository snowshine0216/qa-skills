// Evidence viewer (SPEC-data-accuracy §4.7). Pure. A text file renders as an empty <pre> that the
// controller fills with textContent, so no file content is ever parsed as HTML (and Markdown is
// never turned into HTML). Images go through GET /api/evidence-file. A relative image link in the
// text is listed under it, resolved against the file's folder and never above its root folder.
import { esc } from '../format.js';

const IMAGE = /\.(png|jpe?g|webp)$/i;
const IMAGE_CAP = 12;
const MESSAGES = { 403: 'Not allowed', 404: 'Not found', 413: 'Too large' };
// ![alt](<target with spaces> "title") or ![alt](target "title")
const MD_IMAGE = /!\[[^\]\n]*\]\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+"[^"\n]*")?\s*\)/g;
// A scheme (http:, data:), a backslash, a percent escape, a query or fragment: not a plain relative path.
const UNSAFE_LINK = /^[a-z][a-z0-9+.-]*:|\\|%|[?#]/i;

export const evidenceFileUrl = (path) => `/api/evidence-file?path=${encodeURIComponent(path)}`;
export const isImagePath = (path) => IMAGE.test(String(path ?? ''));
const nameOf = (path) => String(path).split('/').at(-1);

// The step that keeps a segment stack inside its root folder (index 0); null once it would leave.
const step = (stack, segment) => {
  if (stack === null || segment === '' || segment === '.') return stack;
  if (segment !== '..') return [...stack, segment];
  return stack.length > 1 ? stack.slice(0, -1) : null;
};

// filePath: 'qa-test-run/…/audit/cases/TC-32.md'; link: '../../evidence/a.png' → a normalized path
// under the same root folder, or null.
export const resolveRelative = (filePath, link) => {
  const target = String(link ?? '').trim();
  if (!target || target.startsWith('/') || UNSAFE_LINK.test(target)) return null;
  const folder = String(filePath).split('/').slice(0, -1);
  if (!folder.length) return null;
  const stack = target.split('/').reduce(step, folder);
  return stack && stack.length > 1 ? stack.join('/') : null;
};

export const markdownImages = (filePath, text) => [...String(text ?? '').matchAll(MD_IMAGE)]
  .map((m) => resolveRelative(filePath, m[1] ?? m[2]))
  .filter((p) => p && isImagePath(p))
  .filter((p, i, all) => all.indexOf(p) === i);

const image = (path) => `<figure class="evidence-figure"><img class="evidence-image" src="${esc(evidenceFileUrl(path))}" alt="${esc(nameOf(path))}" loading="lazy" data-evidence-img>
    <figcaption class="note mono">${esc(nameOf(path))}</figcaption></figure>`;

const linkedImages = (paths) => {
  if (!paths.length) return '';
  const more = paths.length > IMAGE_CAP ? `<p class="note">${paths.length - IMAGE_CAP} more images are linked in this file.</p>` : '';
  return `<div class="evidence-linked"><p class="note">Images linked in this file:</p>${paths.slice(0, IMAGE_CAP).map(image).join('')}${more}</div>`;
};

const failure = (status) => `<p class="note evidence-error" role="status">${esc(MESSAGES[status] ?? 'Could not open this file')}</p>`;

// result: { status, text? } from fetchEvidenceText (images need no fetch: { status: 200 }).
export const viewerHtml = (path, result) => {
  if (result?.status !== 200) return failure(result?.status);
  if (isImagePath(path)) return image(path);
  return `<pre class="evidence-text" data-evidence-text></pre>${linkedImages(markdownImages(path, result.text))}`;
};
