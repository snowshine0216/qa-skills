// Class badge and card border color from the qa-review/v1 class table. Pure.
import { BADGE_COLORS, renderClassCell } from '../../../../../lib/qa-review/index.mjs'
import { esc } from './escape.mjs'

const colorsOf = (token) => BADGE_COLORS[token] ?? BADGE_COLORS['NOT ASSESSED']

/** Class cell text: the exact token; KNOWN → `KNOWN (<ref>)`. */
export const classCellText = (token, knownRef) => renderClassCell(token, knownRef) ?? String(token)

export const classColor = (token) => colorsOf(token).fg

export const badge = (token, knownRef) => {
  const { fg, bg } = colorsOf(token)
  return `<span class="badge" style="color:${fg};background:${bg};border-color:${fg}">${esc(classCellText(token, knownRef))}</span>`
}
