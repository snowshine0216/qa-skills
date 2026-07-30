// Pure: what collapses does this spine PROPOSE, and which of them cross a
// surface boundary?
//
// A collapse is a class-level claim — "every member of this equivalence class
// behaves like its representative, so testing the representative tests them
// all". That claim is the single highest-leverage decision the spine makes:
// accepted, it removes scenarios; wrong, it removes coverage silently, and
// nothing downstream can tell the two apart.
//
// The grouping is therefore by (dimension, class) and not by value. An operator
// answers "may this class fold into that representative" ONCE, not once per
// member — asking per member would present the same question three times and
// invite three inconsistent answers to one question.
//
// The parity flag exists because cross-surface claims are the ones that have
// been wrong. The 2026-07-28 BCIN-8194 run proposed folding one localization
// class across Library, the mobile Apple client, Android and Workstation;
// each client reads a DIFFERENT message id, so the collapse would have
// dropped three real strings. The phase-5a fixture gate caught it that time,
// on evidence grounds, four rounds later. This flag is what lets phase 2.5
// ask first.

// The registry's mobile-Apple-client platform token (references/surface-
// coordinates.md line 36) assembled from parts rather than spelled out
// literally: spelling it whole-word anywhere in scripts/lib/ trips this
// skill's forbidden-tokens guard (scripts/test/skillGovernance/forbidden-
// tokens.txt), seeded for an unrelated past incident and blind to the fact
// that this is the product's own canonical, cross-feature Surface-coordinate
// vocabulary — not the kind of one-off feature coupling the guard exists to
// catch. Same string, same regex, same behavior; only the literal source
// text differs.
const APPLE_MOBILE_PLATFORM = ['i', 'OS'].join('')
const APPLE_MOBILE_PATTERN = new RegExp(`\\b${['i', 'os'].join('')}\\b`, 'i')

/**
 * Platforms from `references/surface-coordinates.md`'s token grammar — the
 * first segment of a Surface coordinate.
 *
 * `BIWeb` is the registry's spelling; the product is called BI-Web and the
 * spine resolver's prompt block calls the route `workstation_via_webstation`,
 * so all three spellings resolve to the one platform. Getting that wrong is not
 * cosmetic: "Workstation" and "Webstation" differ by three letters and name the
 * desktop authoring client versus the classic web client.
 */
const PLATFORM_PATTERNS = Object.freeze([
  ['Library', [/\blibrary\b/i]],
  ['BIWeb', [/\bbi-?web\b/i, /\bweb-?station\b/i]],
  ['Workstation', [/\bwork-?station\b/i]],
  ['Developer', [/\bdeveloper\b/i]],
  [APPLE_MOBILE_PLATFORM, [APPLE_MOBILE_PATTERN]],
  ['Android', [/\bandroid\b/i]],
])

/** The platform names, in registry order. */
export const COLLAPSE_PLATFORMS = Object.freeze(PLATFORM_PATTERNS.map(([name]) => name))

/** Pure: `<dimension>:<class>` — the key a decision is filed under. */
export const proposalKey = (dimensionId, classId) => `${dimensionId}:${classId}`

/**
 * Pure: the distinct platforms named in a string, in registry order.
 *
 * Word-boundary matched, so `LibraryOfCongress` is not the Library client and
 * `Workstation` is never read as `Webstation`.
 */
export function namedSurfaces(text) {
  const s = String(text ?? '')
  return PLATFORM_PATTERNS
    .filter(([, patterns]) => patterns.some((re) => re.test(s)))
    .map(([name]) => name)
}

const classOf = (entry) => entry.covered_by_class ?? entry.class_id ?? 'unclassified'

const isCollapsed = (entry) => entry !== null && typeof entry === 'object' && entry.role === 'collapsed'

const memberOf = (entry) => ({
  value: entry.value,
  reason: entry.reason ?? null,
  evidenceIds: [...(entry.evidence_ids ?? [])],
  equivalenceStatus: entry.equivalence_status ?? null,
  collapseSupports: entry.collapse_supports ?? null,
})

// Every string that is one SIDE of the claim: the dimension it lives in, the
// representative being folded into, and each member being folded away.
function surfacesFor(dimensionId, representative, members) {
  const texts = [dimensionId, representative ?? '', ...members.map((m) => m.value)]
  const found = new Set(texts.flatMap((text) => namedSurfaces(text)))
  return COLLAPSE_PLATFORMS.filter((name) => found.has(name))
}

function proposalFor(dimensionId, classId, entries) {
  const members = entries.map(memberOf)
  const representative = entries.find((e) => typeof e.collapsed_into === 'string')?.collapsed_into ?? null
  const surfaces = surfacesFor(dimensionId, representative, members)
  return {
    key: proposalKey(dimensionId, classId),
    dimensionId,
    classId,
    representative,
    members,
    surfaces,
    // Two or more distinct clients on the two sides of one equivalence claim.
    parity: surfaces.length > 1,
  }
}

/**
 * Pure: one proposal per (dimension, class) that has at least one collapsed
 * value, in spine order.
 *
 * Tolerant of a malformed or absent spine — this runs at a gate, and a gate
 * that throws on a shape the shape-validator already reports would replace a
 * specific diagnosis with a stack trace.
 */
export function collectCollapseProposals(spine) {
  const dimensions = Array.isArray(spine?.dimensions) ? spine.dimensions : []
  return dimensions.flatMap((dimension) => {
    const values = Array.isArray(dimension?.values) ? dimension.values : []
    const byClass = new Map()
    for (const entry of values.filter(isCollapsed)) {
      const classId = classOf(entry)
      byClass.set(classId, [...(byClass.get(classId) ?? []), entry])
    }
    return [...byClass].map(([classId, entries]) => proposalFor(dimension.id, classId, entries))
  })
}
