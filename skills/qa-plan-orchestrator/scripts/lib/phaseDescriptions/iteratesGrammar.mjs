// The ADR-0018 byte-pinned declaration grammar, shared across NEW rendering sites so the
// exhaustive 4a/4b builders never re-type the literal (item 003, RD-Q4). Byte-identical to
// goldenOracle.md rubric v3 rule 3 — phase4Contract.matrix.test.mjs's canonicalGrammarLine()
// is the drift guard (a drift between drafter output and judge credit silently breaks the
// recall-credit loop, ADR 0018 zero-drift). Legacy phase4a.mjs keeps its own inline literal
// (byte-untouched, its snapshot test covers it); this constant is the sixth pinned site.
export const ITERATES_GRAMMAR_LINE = '- Iterates: <dimension-id> = <value>; <value>; …'
export const APPLIES_TO_GRAMMAR_LINE = '- Applies to: <Surface-coordinate>/<mode>; <Surface-coordinate>/<mode>; …'
