// JPEG copies of a Spectre image made for the page (T10a). Pure naming convention shared by
// the gather (downscale.mjs writes them) and the render (evidenceImages.mjs reads them): the
// copy sits next to the original as `<name>.thumb.jpg` / `<name>.view.jpg`. The copies are
// render inputs, not evidence: the qa-review/v1 evidence keeps the full-size original.

export const DERIVATIVES = Object.freeze({
  thumb: Object.freeze({ maxPx: 480, quality: 60 }),
  view: Object.freeze({ maxPx: 1000, quality: 60 }),
})

/** `a/b/baseline.png` + `thumb` → `a/b/baseline.thumb.jpg` (only the last segment's extension is replaced). */
export const derivativePath = (path, kind) => `${path.replace(/\.[^./]*$/, '')}.${kind}.jpg`
