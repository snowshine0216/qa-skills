// Resolving the numbers and objects a spawn budget is written in terms of.
//
// A budget the gate cannot resolve must be REPORTED, never defaulted. The old
// module defaulted a spawn's test budget to 30000 whenever the const naming it
// was unreadable — and its const matcher anchored on `\s*$`, so
// `const X = 60000 // measured` was unreadable. That combination reads a 60000ms
// budget as 30000ms silently, in the direction that hides inversions.

import { posix } from 'node:path'

import { sourceOf, walk } from './ast.mjs'

// A name declared twice with two different values cannot be resolved by a
// gate that does not model block scope for constants. Saying so is the whole
// point; picking one of the two would be a guess.
export const AMBIGUOUS = Symbol('ambiguous declaration')

// `PER_SPAWN_TIMEOUT * 2` is the natural way to write "two spawns' worth", and
// 44 specs in this repo do. The old regex read the FIRST identifier and silently
// used a fraction of the real number — the direction that lies. Refusing to read
// it at all would be honest but useless, so evaluate it.
const ARITHMETIC = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b }

const isNonNegativeInteger = (value) => typeof value === 'number' && Number.isInteger(value) && value >= 0

const declaredInits = (ast, accept) => {
  const found = new Map()
  walk(ast, (node) => {
    if (node.type !== 'VariableDeclarator') return undefined
    if (node.id?.type !== 'Identifier' || !node.init) return undefined
    if (!accept(node.init)) return undefined
    const name = node.id.name
    const value = node.init
    if (!found.has(name)) found.set(name, value)
    else if (found.get(name) !== AMBIGUOUS && !sameShape(found.get(name), value)) found.set(name, AMBIGUOUS)
    return undefined
  })
  return found
}

// Two declarations of one name are interchangeable only if they say the same
// thing. Comparing spans would call every re-declaration ambiguous.
const sameShape = (a, b) =>
  a.type === b.type &&
  (a.type === 'Literal' ? a.value === b.value : JSON.stringify(strip(a)) === JSON.stringify(strip(b)))

const strip = (node) => {
  const copy = {}
  for (const key of Object.keys(node)) {
    if (key === 'start' || key === 'end') continue
    const value = node[key]
    if (Array.isArray(value)) copy[key] = value.map((v) => (v && v.type ? strip(v) : v))
    else if (value && typeof value === 'object' && value.type) copy[key] = strip(value)
    else copy[key] = value
  }
  return copy
}

// Every numeric constant in the file, at any nesting depth. Scope is NOT
// modelled: a describe-scoped `const SPAWN_TIMEOUT_MS = 15000` is exactly as
// real as a module-level one, and reading only module level was how the gate
// missed budgets in the shape this repo actually writes them. The cost is the
// AMBIGUOUS rule above, which fails loud rather than picking a winner.
// A const may also be DERIVED — `const TWO_SPAWN_BUDGET_MS = PER_SPAWN * 2 + HEADROOM`
// is how a budget states what it IS instead of restating a magic number. Resolving
// only literals reported eight whole files as uncheckable the moment they were
// written that way, which is how a gate trains people to stop reading it.
//
// Iterated to a fixed point, because one derived const may be written in terms of
// another. Bounded by the number of derived consts: each pass resolves at least
// one or the loop stops, so a reference cycle terminates instead of spinning.
const derivedConstants = (ast, literals, imported) => {
  const derived = declaredInits(ast, (init) => init.type === 'BinaryExpression' && ARITHMETIC[init.operator])
  // A name declared BOTH ways is exactly the CONSTANT-SCOPE ambiguity above.
  // A name that is imported AND derived locally is the same ambiguity reached
  // through the import, and gets the same loud answer rather than a guess about
  // which one the running code means.
  const seed = [...derived.keys()]
    .filter((name) => literals.has(name) || imported.has(name))
    .map((name) => [name, AMBIGUOUS])
  const resolve = (known, remaining) => {
    const next = new Map([...known, ...remaining.flatMap(([name, node]) => {
      if (node === AMBIGUOUS) return [[name, AMBIGUOUS]]
      const value = numericValue('', node, known)
      return value?.ms === undefined ? [] : [[name, value.ms]]
    })])
    const pending = remaining.filter(([name]) => !next.has(name))
    return pending.length === 0 || pending.length === remaining.length ? next : resolve(next, pending)
  }
  // Imported values are the FLOOR that a local declaration is layered over, so
  // `const TWO_BASH_BUDGET_MS = BASH_TIMEOUT_MS * 2 + 5000` resolves against a
  // BASH_TIMEOUT_MS this file never declares. Without them in `known`, a budget
  // written that way reads as unresolvable and takes its whole body out of
  // coverage — which is the exact shape a shared bounds module encourages.
  const known = new Map([...imported, ...literals, ...seed])
  return resolve(known, [...derived].filter(([name]) => !known.has(name)))
}

export const numericConstants = (ast, imported = new Map()) => {
  const literals = declaredInits(ast, (init) => init.type === 'Literal' && isNonNegativeInteger(init.value))
  const resolved = new Map([...literals].map(([name, node]) => [name, node === AMBIGUOUS ? AMBIGUOUS : node.value]))
  return derivedConstants(ast, resolved, imported)
}

// A measured bound that lives in ONE shared module instead of being restated in
// every file that uses it. Before this, an imported name resolved to `unresolved`
// and took the whole body out of coverage, so a bound had to be copied per file —
// affordable for the nine files of the lib/+test-support pass, not for the seventy
// of the skills/+bin one.
//
// NO I/O happens here, and that is deliberate: this module is pure and the gate's
// contract is "callers supply the source text". The caller resolves the shared
// module once at its own I/O edge and passes the values in; all this decides is
// which of them THIS file is entitled to.
//
// Two refusals matter more than the resolution:
//   - only the module the caller names. A same-named export of some other module
//     is a different number, and using the shared value for it would have the gate
//     computing the arithmetic of code that is not running.
//   - named imports only. `import * as bounds` binds an object, and `bounds.X` is
//     a MemberExpression this gate does not model anywhere else either.
const importedNames = (ast, modulePath, importerPath) => {
  const fromShared = ast.body.filter(
    (node) =>
      node.type === 'ImportDeclaration' &&
      node.source.value.startsWith('.') &&
      posix.join(posix.dirname(importerPath), node.source.value) === modulePath,
  )
  return new Set(
    fromShared.flatMap((node) =>
      node.specifiers.filter((s) => s.type === 'ImportSpecifier').map((s) => s.local.name),
    ),
  )
}

// A non-integer value is DROPPED rather than trusted, so a shared module that one
// day grows a string or a NaN export produces an unresolved finding instead of a
// silently miscomputed budget.
export const importedConstants = (ast, importerPath, shared) => {
  if (!shared?.module || !shared.values || !importerPath) return new Map()
  const names = importedNames(ast, shared.module, importerPath)
  return new Map(
    [...names].map((name) => [name, shared.values[name]]).filter(([, value]) => isNonNegativeInteger(value)),
  )
}

export const objectConstants = (ast) => declaredInits(ast, (init) => init.type === 'ObjectExpression')

// Needed only to tell an args array apart from an options object when a spawn's
// last argument is a bare identifier. Without it, `spawnSync(cmd, args)` — an
// UNBOUNDED call, which this gate deliberately does not model — would be
// reported as an unresolvable options object.
export const arrayConstants = (ast) => declaredInits(ast, (init) => init.type === 'ArrayExpression')

// `const execFileP = promisify(execFile)` starts a child process under a name the
// spawn-family table has never heard of. Thirty-three calls across five
// lib/strategy-test files reach git exactly this way, every one of them inside a
// `beforeEach`. Bounding them without resolving the alias buys real protection and
// NO checkable arithmetic, which is how a bound silently rots.
const PROMISIFIABLE_EXEC = new Set(['execFile', 'exec'])

const promisifiedExec = (init) => {
  if (init.type !== 'CallExpression' || init.arguments.length !== 1) return false
  const callee = init.callee
  const isPromisify =
    (callee.type === 'Identifier' && callee.name === 'promisify') ||
    (callee.type === 'MemberExpression' && callee.property?.name === 'promisify')
  return isPromisify && init.arguments[0].type === 'Identifier' && PROMISIFIABLE_EXEC.has(init.arguments[0].name)
}

export const promisifiedExecAliases = (ast) => new Set(declaredInits(ast, promisifiedExec).keys())

const arithmeticValue = (src, node, numbers) => {
  const left = numericValue(src, node.left, numbers)
  const right = numericValue(src, node.right, numbers)
  if (left?.ms === undefined || right?.ms === undefined) return { unresolved: sourceOf(src, node) }
  const value = ARITHMETIC[node.operator](left.ms, right.ms)
  return isNonNegativeInteger(value) ? { ms: value } : { unresolved: sourceOf(src, node) }
}

// A resolved integer, or the reason it could not be resolved. Never a fallback:
// `{ unresolved }` is a finding, and that is the point.
export const numericValue = (src, node, numbers) => {
  if (!node) return null
  if (node.type === 'Literal') {
    return isNonNegativeInteger(node.value) ? { ms: node.value } : { unresolved: sourceOf(src, node) }
  }
  if (node.type === 'BinaryExpression' && ARITHMETIC[node.operator]) return arithmeticValue(src, node, numbers)
  if (node.type === 'Identifier') {
    const value = numbers.get(node.name)
    if (value === undefined) return { unresolved: node.name }
    if (value === AMBIGUOUS) return { unresolved: `${node.name} (declared more than once with different values)` }
    return { ms: value }
  }
  return { unresolved: sourceOf(src, node) }
}

export const objectProperty = (object, key) =>
  object.properties.find(
    (prop) =>
      prop.type === 'Property' && (prop.key.type === 'Identifier' ? prop.key.name : prop.key.value) === key,
  )

export const countedElements = (node, arrays) => {
  if (node?.type === 'ArrayExpression') return node.elements.length
  if (node?.type !== 'Identifier') return null
  const resolved = arrays.get(node.name)
  return resolved && resolved !== AMBIGUOUS ? resolved.elements.length : null
}
