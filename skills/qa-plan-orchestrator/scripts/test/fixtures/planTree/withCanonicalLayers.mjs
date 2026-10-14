// Test helper (ADR 0037 / #957): pad a minimal plan fixture so it passes the
// shared plan-tree check. Existing top layers keep their content; every
// missing canonical layer (and Platform) is added as an empty layer with a written reason,
// and the tree is emitted in canonical order. Unknown layers are kept, after
// the canonical and checklist layers, so tests about them still see them.
import { CANONICAL_TOP_LAYERS, UI_CHECKLIST_SECTIONS } from '../../../lib/layeringContracts/canonicalLayeringConstants.mjs'

const REASON = '    - Not applicable: test fixture does not exercise this layer\n'

// Pass { platform: false } to leave a missing Platform missing (tests of the
// missing-Platform gate).
export function withCanonicalLayers(markdown, { platform = true } = {}) {
  const lines = String(markdown).split('\n')
  const start = lines.findIndex((line) => /^[-*]\s+\S/.test(line))
  if (start < 0) return markdown
  const tail = lines.slice(start)
  const endRel = tail.findIndex((line) => /^#{1,6}\s/.test(line))
  const region = endRel < 0 ? tail : tail.slice(0, endRel)
  const after = endRel < 0 ? [] : tail.slice(endRel)
  const blocks = []
  for (const line of region) {
    if (/^[-*]\s+\S/.test(line)) blocks.push({ title: line.replace(/^[-*]\s+/, '').trim(), lines: [line] })
    else blocks.at(-1).lines.push(line)
  }
  const render = (block) => block.lines.join('\n').replace(/\n*$/, '\n')
  const byTitle = (title) => blocks.filter((b) => b.title === title)
  const known = [...CANONICAL_TOP_LAYERS, ...UI_CHECKLIST_SECTIONS]
  const body = [
    ...CANONICAL_TOP_LAYERS.map((title) => (byTitle(title).length ? byTitle(title).map(render).join('') : `- ${title}\n${REASON}`)),
    // Platform is required for a user-facing plan (BCIN-152); pad it like a layer.
    ...UI_CHECKLIST_SECTIONS.flatMap((title) => (byTitle(title).length ? byTitle(title).map(render) : title === 'Platform' && platform ? [`- Platform\n${REASON}`] : [])),
    ...blocks.filter((b) => !known.includes(b.title)).map(render),
  ].join('')
  return [...lines.slice(0, start), body + (after.length ? '\n' + after.join('\n') : '')].join('\n')
}
