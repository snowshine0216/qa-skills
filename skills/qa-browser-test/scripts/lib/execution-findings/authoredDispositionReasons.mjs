import { isFenceDelimiter, isBlockTerminator, V2_HEADER_RE } from '../progress-tracking/progressGrammar.mjs'
import { parseStatusLine } from '../progress-tracking/progressStatusParsing.mjs'

// The progress parser retains the status enum, but deliberately omits its authored
// trailing explanation. Preserve that explanation without modifying progress bytes.
export function authoredDispositionReasons(text = '') {
  return text.split('\n').reduce((state, line) => {
    if (isFenceDelimiter(line)) return { ...state, fenced: !state.fenced }
    if (state.fenced) return state
    const anchor = line.match(/^<!--\s*(?:unit|sid):\s*(\S+)\s*-->$/)
    if (anchor) return { ...state, anchor: anchor[1], unit: anchor[1] }
    const header = line.match(V2_HEADER_RE)
    if (header) return { ...state, unit: state.anchor ?? header[1], anchor: null }
    if (isBlockTerminator(line)) return { ...state, unit: null, anchor: null }
    const raw = line.match(/^\*\*Status:\*\*\s*(.*)$/)?.[1]
    if (!state.unit || !raw || state.reasons[state.unit] || !parseStatusLine(raw)) return state
    return { ...state, reasons: { ...state.reasons, [state.unit]: raw } }
  }, { fenced: false, unit: null, anchor: null, reasons: {} }).reasons
}
