// The judge input's `context` (SPEC-judgment "Frozen judge input"). Pure. Each case's
// adapter sections are prefixed with its TC id; a section repeated verbatim for a later
// case (a shared helper body) becomes a pointer; the total text (titles + bodies, UTF-8)
// stays within the cap, the budget split evenly between the cluster's cases.

export const CONTEXT_CAP_BYTES = 60 * 1024
export const CUT_MARKER = '\n… (cut: context cap)'

const bytes = (s) => Buffer.byteLength(s, 'utf8')
const MIN_CUT_BODY = 64

/** The longest prefix of `text` within `max` UTF-8 bytes. */
export const cutToBytes = (text, max) => {
  if (bytes(text) <= max) return text
  const over = bytes(text) - max
  return cutToBytes(text.slice(0, text.length - Math.max(1, Math.floor(over / 4))), max)
}

const prefixed = (cases, sectionsOf) => cases.flatMap((kase) =>
  sectionsOf(kase).map((s) => ({ tcId: kase.tcId, key: `${s.title}\u0000${s.body}`, title: `${kase.tcId} · ${s.title}`, body: s.body })))

const deduped = (sections) => sections.reduce((acc, s) => {
  const first = acc.seen[s.key]
  if (first && first !== s.tcId) return { ...acc, out: [...acc.out, { ...s, body: `(same as ${first})` }] }
  return { seen: { ...acc.seen, [s.key]: first ?? s.tcId }, out: [...acc.out, s] }
}, { seen: {}, out: [] }).out

// Keep sections in order while they fit; cut the first one that does not; drop the rest.
const fitCase = (sections, budget) => sections.reduce((acc, s) => {
  const cost = bytes(s.title) + bytes(s.body)
  if (cost <= acc.left) return { left: acc.left - cost, out: [...acc.out, s] }
  const room = acc.left - bytes(s.title) - bytes(CUT_MARKER)
  if (room < MIN_CUT_BODY) return { left: 0, out: acc.out }
  return { left: 0, out: [...acc.out, { ...s, body: `${cutToBytes(s.body, room)}${CUT_MARKER}` }] }
}, { left: budget, out: [] }).out

const byCase = (sections) => sections.reduce((acc, s) => ({ ...acc, [s.tcId]: [...(acc[s.tcId] ?? []), s] }), {})

/**
 * @param cases the cluster's cases (full form; sectionsOf decides what is shown)
 * @param sectionsOf (kase) => [{ title, body }]
 * @returns {{ title, body }[]}
 */
export const clusterContext = (cases, sectionsOf, cap = CONTEXT_CAP_BYTES) => {
  if (cases.length === 0) return []
  const budget = Math.floor(cap / cases.length)
  const groups = byCase(deduped(prefixed(cases, sectionsOf)))
  return cases.flatMap((kase) => fitCase(groups[kase.tcId] ?? [], budget)).map(({ title, body }) => Object.freeze({ title, body }))
}
