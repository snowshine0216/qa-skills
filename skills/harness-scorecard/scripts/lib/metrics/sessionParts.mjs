// The parts of one session a function may pay, from a run-cost row's facts.session
// (SPEC-verify-areview-cost §4.8). Pure. Each part is { id, runs, tokens, usd, aiMs }: one per shared
// overlap group (shared.groups) and one per not-recorded run (notRecorded.byRun). A summary written
// before those lists existed reads its whole shared part, and its whole not-recorded part, as one
// part each, so old ledger rows split exactly as they did.
const legacyPart = (part) => (part?.runs?.length
  ? [{ id: part.runs.join(' + '), runs: part.runs, tokens: part.tokens ?? null, usd: part.usd ?? null, aiMs: part.aiMs ?? null }] : [])

export const sharedPartsOf = (summary) => summary?.shared?.groups ?? legacyPart(summary?.shared)
export const notRecordedPartsOf = (summary) => summary?.notRecorded?.byRun ?? legacyPart(summary?.notRecorded)

// Who a part belongs to for one function: 'mine' when every run in it is the function's; 'listed'
// when it touches the function's runs, or only runs no function owns (never dropped); else 'other'
// (another function's to pay or list). skillOf: run key → skill; own / owned: run-skill sets.
export const partClass = (part, { skillOf, own, owned }) => {
  const skills = part.runs.map((k) => skillOf.get(k))
  if (skills.every((s) => own.has(s))) return 'mine'
  if (skills.some((s) => own.has(s)) || skills.every((s) => !owned.has(s))) return 'listed'
  return 'other'
}
