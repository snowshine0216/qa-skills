// PURE: hunk symbols that participate in named GitHub cells.
const KEYWORDS = new Set([
  'if', 'for', 'while', 'switch', 'return', 'catch', 'typeof', 'new', 'class',
  'function', 'const', 'let', 'var', 'void', 'public', 'private', 'protected',
  'static', 'export', 'import', 'from', 'as', 'of', 'in', 'do', 'try', 'throw',
  'finally', 'default', 'case', 'break', 'continue', 'this', 'super', 'delete',
  'await', 'async', 'yield', 'true', 'false', 'null', 'undefined',
])

const GITHUB_CELLS = Object.freeze([
  'changed_condition', 'boundary', 'regression_oracle',
  'state_transition', 'component', 'shared_consumers',
])

export function isTypesOnlyPath(path) {
  return /(?:^|\/)types\.ts$|\.d\.ts$/i.test(String(path ?? ''))
}

export function addedLines(diffText) {
  return String(diffText ?? '').split('\n')
    .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
    .map((line) => line.slice(1))
}

function isImportLine(line) {
  return /^(?:import\s|export\s+\{[^}]*\}\s+from\s|#include\s)/.test(line.trim())
}

export function isImportOnlyDiff(diffText) {
  const lines = addedLines(diffText).map((line) => line.trim()).filter(Boolean)
  return lines.length > 0 && lines.every(isImportLine)
}

export function namedGithubTokens(row) {
  const text = GITHUB_CELLS.map((name) => String(row?.[name] ?? '')).join('\n')
  const ticks = [...text.matchAll(/`([^`]+)`/g)]
    .flatMap((match) => match[1].split(/[^A-Za-z0-9_]+/))
  const idents = [...text.matchAll(/\b[A-Za-z_][A-Za-z0-9_]*\b/g)].map((match) => match[0])
  return new Set([...ticks, ...idents].filter(Boolean))
}

function functionLikeNames(diffText) {
  const body = addedLines(diffText).join('\n')
  const declared = [...body.matchAll(/\b(?:function|def|void|public|private|protected|static)\s+([A-Za-z_][A-Za-z0-9_]*)/g)]
    .map((match) => match[1])
  const methods = [...body.matchAll(/::([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)].map((match) => match[1])
  const calls = [...body.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)]
    .map((match) => match[1])
    .filter((name) => !KEYWORDS.has(name))
  return [...new Set([...declared, ...methods, ...calls])]
}

export function participatingFunctions(diffText, row) {
  const named = namedGithubTokens(row)
  return functionLikeNames(diffText).filter((name) => named.has(name))
}
