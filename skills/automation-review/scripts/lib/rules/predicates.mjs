// One pure function per predicate key of the closed vocabulary (SPEC-rule-engine).
// Each takes the rule's argument (regexes already compiled by loadPack) and the
// Case facts (caseFacts.mjs), and returns a boolean.

const hasAny = (ids, set) => ids.some((id) => set.has(id))

export const PREDICATES = Object.freeze({
  jobState: (states, f) => states.includes(f.jobState),
  signalsAny: (ids, f) => hasAny(ids, f.signalIds),
  signalsAll: (ids, f) => ids.every((id) => f.signalIds.has(id)),
  signalsNone: (ids, f) => !hasAny(ids, f.signalIds),
  retry: (values, f) => values.includes(f.retry),
  unresolvedAny: (keys, f) => keys.some((k) => Object.hasOwn(f.unresolved, k)),
  // Bounded input only: f.excerpt is capped at EXCERPT_MAX characters.
  messageMatches: (re, f) => re.test(f.excerpt),
  specMatches: (re, f) => f.spec !== null && re.test(f.spec),
  tcIn: (tcIds, f) => tcIds.includes(f.tcId),
})

/** Every predicate of `when` holds. `compiled` holds the rule's compiled regexes by key. */
export const matchesWhen = (when, compiled, facts) =>
  Object.entries(when).every(([key, arg]) => PREDICATES[key](compiled?.[key] ?? arg, facts))
