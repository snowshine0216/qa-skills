// Shot plan for the page (SPEC-report-render "Card" .shots and "Safety"). Pure.
// Which cases get .shots, their Spectre sets (from evidence, reasons from run.json
// gather.spectre), embedded data URIs (PNG/JPEG bytes only), lightbox ids, and the 25 MB
// page cap: lightbox copies are dropped first by role (every baseline, then test, diff last:
// the diff is what a reviewer opens), each role from the last card back; then thumbs.
// The thumb embeds the image's `.thumb.jpg` copy (made at gather, T10a), the original when the
// copy is missing or invalid; the lightbox embeds the smaller of its `.view.jpg` copy and the
// original (each only with a PNG/JPEG signature).
import { derivativePath } from '../media/derivatives.mjs'
import { MIME, imageType } from '../media/imageType.mjs'

export const PAGE_CAP_BYTES = 25 * 1024 * 1024
const ROLES = Object.freeze(['baseline', 'test', 'diff'])
const IMAGE_KIND = /^spectre-(baseline|test|diff)$/

const hasMismatch = (kase) => kase.signals.some((s) => s.id === 'screenshot-mismatch')
export const needsShots = (kase) => hasMismatch(kase) || kase.decision?.class === 'IMAGE'

const evidenceSets = (kase) =>
  kase.evidence.reduce((sets, e) => {
    if (e.kind === 'spectre-run') return [...sets, { url: e.url, images: [] }]
    const m = IMAGE_KIND.exec(e.kind)
    if (!m || sets.length === 0) return sets
    const last = sets.at(-1)
    return [...sets.slice(0, -1), { ...last, images: [...last.images, { role: m[1], path: e.path, url: e.url }] }]
  }, [])

/** A case's Spectre sets: `{ url, images: [{ role, path, url }], reason }`. */
export const shotSets = (kase, records) => {
  const mine = records.filter((r) => r.caseId === kase.caseId && r.reason)
  const fromEvidence = evidenceSets(kase).map((s) => ({ ...s, reason: mine.find((r) => r.url === s.url)?.reason ?? null }))
  const seen = new Set(fromEvidence.map((s) => s.url))
  const unread = mine.filter((r) => !seen.has(r.url)).map((r) => ({ url: r.url, images: [], reason: r.reason }))
  const sets = [...fromEvidence, ...unread]
  return sets.length > 0 ? sets : [{ url: null, images: [], reason: 'no Spectre link in the console' }]
}

const dataUri = (buf) => {
  const type = buf ? imageType(buf) : null
  return type ? `data:${MIME[type]};base64,${buf.toString('base64')}` : null
}

const smaller = (a, b) => (a && b ? (a.length <= b.length ? a : b) : a ?? b)

const embed = (images, id) => (img) => {
  const buf = images[img.path]
  const original = dataUri(buf)
  const uri = dataUri(images[derivativePath(img.path, 'thumb')]) ?? original
  const viewUri = smaller(dataUri(images[derivativePath(img.path, 'view')]), original)
  const why = !buf ? 'file not readable' : 'not a PNG or JPEG file'
  return { role: img.role, id: `${id}_${img.role}`, uri, viewUri, note: uri ? null : `${img.role} image not embedded (${why})`, drop: null }
}

const caseEntry = (cardId, images, records) => (kase, ci) => ({
  caseId: kase.caseId,
  tcId: kase.tcId,
  sets: shotSets(kase, records).map((set, si) => ({ ...set, images: set.images.map(embed(images, `${cardId}_${ci + 1}_${si + 1}`)) })),
})

/**
 * @param cards render cards (cards.mjs)
 * @param {{ images: Record<string, Buffer>, spectre: object[] }} sources image bytes by evidence path; run.json gather.spectre
 * @returns {Map<string, object[]>} cardId → case entries with sets
 */
export const planShots = (cards, { images = {}, spectre = [] } = {}) =>
  new Map(cards.flatMap((card) => {
    const entries = card.cases.filter(needsShots).map(caseEntry(card.id, images, spectre))
    return entries.length > 0 ? [[card.id, entries]] : []
  }))

const mapImages = (plan, fn) =>
  new Map([...plan].map(([cardId, entries]) => [cardId, entries.map((e) => ({
    ...e, sets: e.sets.map((s) => ({ ...s, images: s.images.map((img) => fn(img, cardId)) })),
  }))]))

const embedded = (plan) =>
  [...plan.values()].flatMap((entries) => entries.flatMap((e) => e.sets.flatMap((s) => s.images.filter((i) => i.uri))))

// Bytes one image adds to the page: the figure (thumb) and the lightbox, each carrying the
// data URI (markup sizes from shots.mjs, rounded up). Notes added by drops are covered by a
// margin per set and per image.
const THUMB_MARKUP = 96
const LIGHTBOX_MARKUP = 64
const NOTE_MARGIN_PER_SET = 256
const NOTE_MARGIN_PER_IMAGE = 64
export const thumbCost = (img) => img.uri.length + THUMB_MARKUP + img.id.length + 2 * img.role.length
export const lightboxCost = (img) => (img.viewUri ?? img.uri).length + LIGHTBOX_MARKUP + img.id.length + img.role.length

const allSets = (plan) => [...plan.values()].flatMap((entries) => entries.flatMap((e) => e.sets))

/** Headroom for the drop notes. */
export const noteMargin = (plan) => allSets(plan).length * NOTE_MARGIN_PER_SET + embedded(plan).length * NOTE_MARGIN_PER_IMAGE

/** The plan reduced to the Spectre labels: the page rendered with it is the base to measure. */
export const bareShots = (plan) =>
  new Map([...plan].map(([cardId, entries]) => [cardId, entries.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, images: [], reason: null })) }))]))

/** Every embedded image dropped (thumb level). */
export const dropAll = (plan) => mapImages(plan, (img) => (img.uri ? { ...img, drop: 'thumb' } : img))

const dropUntil = (items, start, level, cost) =>
  items.toReversed().reduce((acc, img) => (acc.over <= 0 ? acc : { over: acc.over - cost(img), ids: new Map(acc.ids).set(img.id, level) }), start)

// Lightbox copies by role, ROLES order (baseline first, diff last), each role from the last card back.
const dropLightboxes = (items, start) =>
  ROLES.reduce((acc, role) => dropUntil(items.filter((img) => img.role === role), acc, 'lightbox', lightboxCost), start)

/** Plan with drops so that baseBytes (bareShots page) + the embedded images fit `cap`. */
export const capShots = (plan, baseBytes, cap = PAGE_CAP_BYTES) => {
  const items = embedded(plan)
  const margin = noteMargin(plan)
  const total = baseBytes + margin + items.reduce((n, img) => n + thumbCost(img) + lightboxCost(img), 0)
  const afterLightbox = dropLightboxes(items, { over: total - cap, ids: new Map() })
  const afterThumb = dropUntil(items, afterLightbox, 'thumb', thumbCost)
  return mapImages(plan, (img) => (afterThumb.ids.has(img.id) ? { ...img, drop: afterThumb.ids.get(img.id) } : img))
}

const setComplete = (set) => !set.reason && ROLES.every((role) => set.images.some((i) => i.role === role && i.uri))

/** quality.visualCases / visualCasesWithShots (all three images, embedded or dropped by the cap with a note). */
export const visualStats = (cases, plan) => {
  const entries = new Map([...plan.values()].flat().map((e) => [e.caseId, e]))
  const visual = cases.filter(hasMismatch)
  const withShots = visual.filter((k) => entries.get(k.caseId)?.sets.every(setComplete))
  return { visualCases: visual.length, visualCasesWithShots: withShots.length }
}
