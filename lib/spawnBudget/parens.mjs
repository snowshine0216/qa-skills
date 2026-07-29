// Index of the ')' closing the '(' at `open`, or -1 if unbalanced.
//
// The budget analysis itself no longer needs this — it works on an AST — but
// lib/tests/spawn-timeout-budget.test.mjs's #374 follow-up guard does, to find
// one named test body by exact name in a file it reads as text. Sharing this
// implementation is the fix for a prior duplication finding; do not re-fork a
// local copy in that file.
//
// Parens inside string literals or comments must NOT count. Quoted parens can
// close a span early, while quotes inside comments can make the span swallow
// later tests. Either direction corrupts the caller's findings. Acorn's tokenizer
// omits comments and keeps strings, templates, and regex literals atomic, so only
// executable-code parens reach the depth counter.

import { tokenizer, tokTypes } from 'acorn'

export const matchingParenIndex = (src, open) => {
  let depth = 0
  let started = false
  for (const token of tokenizer(src, { ecmaVersion: 'latest', sourceType: 'module' })) {
    if (token.start < open) continue
    if (!started) {
      if (token.start !== open || token.type !== tokTypes.parenL) return -1
      started = true
    }
    if (token.type === tokTypes.parenL) depth += 1
    else if (token.type === tokTypes.parenR) {
      depth -= 1
      if (depth === 0) return token.start
    }
  }
  return -1
}
