// `.shots` for one case entry of the shot plan (shotPlan.mjs), as in the ref: the Spectre
// link only in `.lbl`, baseline/test/diff `figure` thumbs (the `.thumb.jpg` copy), a
// CSS-:target lightbox `a.lb#<id>` per image (the `.view.jpg` copy), no JavaScript. Drops, missing images and non-image files are
// noted in a further `.lbl`, the Spectre link kept. Pure; all escaped.
import { esc, link } from './escape.mjs'

const CAP_NOTE = 'dropped to fit the 25 MB page; open them in Spectre.'

// `suite/runs/N#test_ID` as in the ref; the whole URL when it has no /suites/ part.
const linkText = (url) => {
  const i = url.indexOf('/suites/')
  return i < 0 ? url : url.slice(i + '/suites/'.length)
}

const label = (set, hosts) => (set.url ? `<div class="lbl">Spectre: ${link(set.url, linkText(set.url), hosts)}</div>` : '')
const note = (text) => `<div class="lbl">${esc(text)}</div>`

const figure = (img) => {
  const thumb = `<img class="thumb" src="${img.uri}" alt="${esc(img.role)}">`
  if (img.drop === 'lightbox') return `<figure>${thumb}<figcaption>${esc(img.role)}</figcaption></figure>`
  const id = esc(img.id)
  return `<figure><a href="#${id}">${thumb}</a><figcaption>${esc(img.role)}</figcaption></figure>` +
    `<a href="#_" class="lb" id="${id}"><img src="${img.viewUri ?? img.uri}" alt="${esc(img.role)} full"></a>`
}

const roles = (images, level) => images.filter((i) => i.drop === level).map((i) => i.role).join(', ')

const notes = (set) => {
  const lightbox = roles(set.images, 'lightbox')
  const thumb = roles(set.images, 'thumb')
  return [
    ...set.images.filter((i) => i.note).map((i) => i.note),
    ...(lightbox ? [`Larger views of ${lightbox} ${CAP_NOTE}`] : []),
    ...(thumb ? [`Thumbnails and larger views of ${thumb} ${CAP_NOTE}`] : []),
    ...(set.reason ? [`Spectre images missing (${set.reason})`] : []),
  ]
}

// Data URIs come from shotPlan (base64 of signature-checked bytes): nothing to escape in them.
const renderSet = (set, hosts) => [
  '<div class="shots">',
  label(set, hosts),
  ...set.images.filter((i) => i.uri && i.drop !== 'thumb').map(figure),
  ...notes(set).map(note),
  '</div>',
].join('')

/** @param entry one case entry `{ caseId, tcId, sets }`; @param hosts the link allowlist */
export const renderShots = (entry, hosts) => entry.sets.map((set) => renderSet(set, hosts)).join('')
