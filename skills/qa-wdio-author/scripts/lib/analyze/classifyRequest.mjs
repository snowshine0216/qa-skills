const SPEC_PATH_RE = /\btests\/wdio\/[A-Za-z0-9_./-]+spec\.js\b/
const TC_ID_RE = /\bTC\d+(?:_\d+)?\b/

export function classifyRequest(text) {
  const source = String(text ?? '')
  const specPath = source.match(SPEC_PATH_RE)
  if (specPath) return { kind: 'spec_path', value: specPath[0] }
  const tcId = source.match(TC_ID_RE)
  if (tcId) return { kind: 'tc', value: tcId[0] }
  return { kind: 'prose', value: source.trim() }
}
