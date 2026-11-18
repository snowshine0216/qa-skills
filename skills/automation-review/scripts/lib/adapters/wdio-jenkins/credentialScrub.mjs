// Inline credentials in spec source text shown to the judge. Pure, text-level (defense in
// depth: the case's own login password is also scrubbed by value in the judge input):
//   - every string literal passed as the 2nd or later argument of a login / credential call
//     (`loginPage.login('user', 'pw')`, `setCredentials(u, "pw")`), every call, not only the first
//   - every string value of a password / secret property or assignment (`password: 'pw'`)
// Each is replaced by `***` inside its quotes; newlines inside a literal are kept, so line
// numbers of the scrubbed text stay those of the source.

export const MASK = '***'
const CREDENTIAL_CALL = /log[_-]?in|logon|sign[_-]?in|credential|authenticat/i
const CALLEE = /([A-Za-z_$][\w$]*)\s*\(/g
const SECRET_VALUE = /(\b[\w$]*(?:password|passwd|pwd|secret)[\w$]*['"]?\s*[:=]\s*)(['"`])((?:\\[\s\S]|(?!\2)[^\\])*)\2/gi
const QUOTES = `'"\``

const masked = (quote, body) => `${quote}${MASK}${'\n'.repeat((body.match(/\n/g) ?? []).length)}${quote}`

// End (exclusive) of the string literal whose opening quote is at `i`.
const literalEnd = (text, i) => {
  let j = i + 1
  while (j < text.length && text[j] !== text[i]) j += text[j] === '\\' ? 2 : 1
  return Math.min(j + 1, text.length)
}

// [start, end) of every string literal at argument index ≥ 1 of the call whose `(` is at `open`.
const argLiteralSpans = (text, open) => {
  const spans = []
  let depth = 0
  let arg = 0
  let i = open
  while (i < text.length) {
    const ch = text[i]
    if (QUOTES.includes(ch)) {
      const end = literalEnd(text, i)
      if (depth === 1 && arg >= 1) spans.push([i, end])
      i = end
      continue
    }
    if ('([{'.includes(ch)) depth += 1
    if (')]}'.includes(ch)) depth -= 1
    if (depth === 0) break
    if (ch === ',' && depth === 1) arg += 1
    i += 1
  }
  return spans
}

const callSpans = (text) => [...text.matchAll(CALLEE)]
  .filter((m) => CREDENTIAL_CALL.test(m[1]))
  .flatMap((m) => argLiteralSpans(text, m.index + m[0].length - 1))

const uniqueSorted = (spans) => [...new Map(spans.map((s) => [s[0], s])).values()].sort((a, b) => b[0] - a[0])

const maskCallArguments = (text) => uniqueSorted(callSpans(text))
  .reduce((t, [start, end]) => `${t.slice(0, start)}${masked(t[start], t.slice(start + 1, end - 1))}${t.slice(end)}`, text)

/** `text` with inline credentials of login / credential calls and password properties masked. */
export const scrubCredentialLiterals = (text) =>
  maskCallArguments(String(text ?? '')).replace(SECRET_VALUE, (_, lead, quote, body) => `${lead}${masked(quote, body)}`)
