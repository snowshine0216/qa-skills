// "Expired known issues" (SPEC-rule-engine registry): active registry entries past their
// reviewBy no longer match; the page lists them so they are reviewed, not trusted
// forever. Nothing is rendered when none expired. Pure.
import { esc } from './escape.mjs'

const item = (e) => `${esc(e.id)} (review by ${esc(e.reviewBy)}): ${esc(e.note)}`

/** @param {{ id, note, reviewBy }[]} expired */
export const renderExpiredKnown = (expired = []) =>
  expired.length === 0 ? '' : `<p class="muted"><b>Expired known issues.</b> ${expired.map(item).join('; ')}</p>`
