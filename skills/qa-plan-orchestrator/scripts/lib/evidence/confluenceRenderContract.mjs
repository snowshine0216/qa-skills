// PURE: how to tell a Confluence page that was fetched as MARKDOWN from one
// that came back as a TEXT RENDER, and the fetch protocol that prevents the
// second.
//
// P1.1 from the 2026-07-28 BCIN-8194 pilot: `confluence read` collapses fenced
// code blocks. The design doc's TypeScript interfaces came back as bare tokens
// like `typescriptwide1800` — the language tag, the word `wide`, and the block's
// pixel width, concatenated, with the entire body of the block gone. Every
// internal-state contract the design doc expressed as code was silently
// unavailable to the contract extractor, and nothing in the run said so: the
// artifact was present, sizeable, and wrong.
//
// The pipeline could not prevent it because nothing ever specified the fetch.
// phase1ArtifactRequirements' confluence branch says what to WRITE, exhaustively,
// and says nothing about HOW TO FETCH; sourceFamilyPolicy maps the family to the
// `confluence` skill and stops. The agent picked the render mode, and the
// default text render is lossy.
//
// The signature is kept HERE, next to the protocol text that quotes it, so the
// rule an agent is given and the rule a test asserts cannot drift apart.

/**
 * The text-render signature: a line that is nothing but a language tag, the
 * literal `wide`, and a pixel width. Anchored per-line and to the whole line —
 * `typescriptwide1800` appearing mid-sentence in prose ABOUT this defect (this
 * repo's own docs do exactly that) is not evidence of a bad fetch.
 */
export const TEXT_RENDER_SIGNATURE = /^(typescript|tsx|jsx?|json|bash|java|python|xml|sql)wide\d+$/m

/** Pure: does this body carry proof that it came back as a text render? */
export function isTextRenderArtifact(body) {
  return TEXT_RENDER_SIGNATURE.test(String(body ?? ''))
}

/**
 * The protocol prepended to the confluence family's artifact requirements, and
 * mirrored into `skills/confluence/SKILL.md`. Written as instruction text
 * rather than assembled from fragments so what the agent reads is reviewable
 * as one paragraph.
 */
export const CONFLUENCE_FETCH_PROTOCOL = `Fetch protocol (read this before writing anything):

   — Fetch the page with \`--format markdown\`. The default text render is LOSSY: it collapses every fenced code block to a single token like \`typescriptwide1800\` (language tag + "wide" + the block's pixel width) and DISCARDS the block's contents. A design doc's internal-state contracts are usually the code blocks, so a text render silently removes exactly the material Category C exists to extract.
   — Then verify what came back. If any line of the fetched body matches \`${TEXT_RENDER_SIGNATURE.source}\`, the fetch was a text render: REJECT it, do not write it to disk, and re-fetch with \`--format markdown\`. A present-but-collapsed artifact is worse than a failed fetch, because nothing downstream can tell it apart from a design doc that genuinely had no code in it.
   — If the re-fetch still comes back collapsed, say so plainly at the top of the artifact — one line beginning \`FETCH_DEGRADED:\` naming the page and what was lost — rather than writing the collapsed body as though it were the design.`
