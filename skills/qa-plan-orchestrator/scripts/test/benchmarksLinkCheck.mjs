// Shared test helper (batch-7 code-review Job 3), same shape as
// cliMatrix.markerTrace.mjs in this directory: not itself a `*.test.mjs`
// file, imported by one. Static ES-module LINK checker for
// skills/qa-plan-orchestrator/benchmarks/**.
//
// The vitest suite only ever loads `*.test.mjs` files, so the majority of
// benchmarks/** — scenario modules, perPhase evaluators, run-eval.mjs
// harnesses — is never imported by anything vitest runs. That is exactly how
// the batch-7 regression (two phase2_5-integration scenarios importing
// `buildRefineSpineResolvePrompt` from `refine.mjs` after its export surface
// shrank to just `runRefine`) went undetected by 400+ green test files:
// nothing ever tried to load the two broken files.
//
// Why STATIC, not a plain `await import()` sweep: a probe (ad hoc, not
// committed) that dynamically imported every benchmarks/**/*.mjs file
// surfaced two real problems that make a plain dynamic-import sweep unsafe
// as a committed gate:
//   1. `.test.mjs` files call `describe`/`it` from the `vitest` package at
//      module scope; imported outside vitest's own worker context, those
//      throw `TypeError: Cannot read properties of undefined (reading
//      'config')` — a false failure with nothing to do with linking.
//   2. CLI harnesses (run-eval.mjs et al.) do real work at import time in
//      this codebase's style (top-level `await` driving the actual eval run)
//      — the probe accidentally ran live eval harnesses and wrote to
//      output/, exactly the kind of side effect the brief warned about.
// A static check — parse every file with acorn (the same parser
// test-support/qpo-ratchet/parse.mjs already wraps for the dependency
// ratchet), then cross-reference each import's specifier + named bindings
// against the target file's real export surface — reproduces exactly the
// failure Node's own module Linker would throw (SyntaxError: "... does not
// provide an export named 'X'") without ever evaluating a single line of
// module body code, in either the benchmark file or anything it
// (transitively) imports.
//
// Scope, deliberately: only RELATIVE specifiers (`./`, `../`) are resolved
// and cross-checked against the target's real export names. Bare/`node:`
// specifiers (e.g. `vitest`, `@markxmind/markxmind-core`) are left
// unvalidated — resolving their named exports would mean dynamically
// importing arbitrary third-party packages, reintroducing the side-effect
// risk this file exists to avoid, for a class of bug (a typo'd package name)
// this project has never hit. Dynamic `import(...)` call expressions are
// also out of scope: every dynamic import found under benchmarks/ today
// either targets a `.test.mjs` file (already loaded, and so already linked,
// by vitest directly) or a `node:` builtin — neither is the
// invisible-to-vitest gap this file closes.
import { readFile, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join, relative, resolve as resolvePath, sep } from 'node:path'
import { parseModuleSource } from '../../../../test-support/qpo-ratchet/parse.mjs'
import { namesForDeclaration, identifierName } from '../../../../test-support/qpo-ratchet/astDeclarationNames.mjs'

const RELATIVE_SPECIFIER = /^\.\.?\//

// Pure. True if `specifier` is a relative path specifier (`./x` or `../x`) —
// the only kind this checker resolves and cross-checks.
export const isRelativeSpecifier = (specifier) => RELATIVE_SPECIFIER.test(specifier)

// Pure. Resolves a relative `specifier` written inside `fromAbsPath` to an
// absolute path. Every relative specifier in this codebase already carries
// an explicit `.mjs` extension (verified against the current tree), so no
// extension-guessing is attempted — an extensionless or wrongly-suffixed
// specifier simply fails the existence check downstream, which is itself a
// correct "path that does not exist" finding.
export const resolveRelativeSpecifier = (fromAbsPath, specifier) => resolvePath(dirname(fromAbsPath), specifier)

// Pure. Every top-level import in `ast.body`, classified by shape. `named`
// holds the names as written in the SOURCE module (pre-alias) — that is what
// must exist on the target's export surface.
export function extractImports(ast) {
  return ast.body
    .filter((node) => node.type === 'ImportDeclaration')
    .map((node) => {
      const named = node.specifiers.filter((s) => s.type === 'ImportSpecifier').map((s) => identifierName(s.imported))
      const hasDefault = node.specifiers.some((s) => s.type === 'ImportDefaultSpecifier')
      const hasNamespace = node.specifiers.some((s) => s.type === 'ImportNamespaceSpecifier')
      return { specifier: node.source.value, named, hasDefault, hasNamespace, line: node.loc.start.line }
    })
}

// Pure. The set of names `ast` exports locally (function/class/const/let
// declarations and a bare `export { a, b }` list) — NOT including re-exports
// pulled in from another module (those are resolved separately in
// computeExports, which needs to recurse with I/O). Also reports whether the
// module has a default export, and every re-export (with its source
// specifier) for the caller to resolve.
export function extractLocalExports(ast) {
  const names = new Set()
  let hasDefault = false
  const reExports = []
  for (const node of ast.body) {
    if (node.type === 'ExportDefaultDeclaration') {
      hasDefault = true
    } else if (node.type === 'ExportNamedDeclaration') {
      if (node.declaration) {
        namesForDeclaration(node.declaration).forEach((n) => names.add(n))
      } else if (node.source) {
        reExports.push({
          specifier: node.source.value,
          items: node.specifiers.map((s) => ({ sourceName: identifierName(s.local), exportedAs: identifierName(s.exported) })),
        })
      } else {
        node.specifiers.forEach((s) => names.add(identifierName(s.exported)))
      }
    } else if (node.type === 'ExportAllDeclaration') {
      reExports.push({ specifier: node.source.value, star: true, exportedAs: node.exported ? identifierName(node.exported) : null })
    }
  }
  return { names, hasDefault, reExports }
}

// Filesystem boundary: recursively lists every `*.mjs` file under `rootDir`,
// sorted, as absolute paths. No exclusions beyond the obvious (no
// node_modules exist under benchmarks/ today, but pruned defensively).
export async function walkMjsFiles(rootDir) {
  const entries = await readdir(rootDir, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(async (entry) => {
      if (entry.name === 'node_modules') return []
      const fullPath = join(rootDir, entry.name)
      if (entry.isDirectory()) return walkMjsFiles(fullPath)
      return entry.name.endsWith('.mjs') ? [fullPath] : []
    })
  )
  return nested.flat().sort()
}

// Filesystem + parse boundary, memoized + cycle-guarded: the real export
// surface (names + hasDefault) of the file at `absPath`, resolving re-export
// chains (`export { a } from '...'`, `export * from '...'`) transitively.
// Findings for a broken re-export chain (the target of a re-export doesn't
// exist, or doesn't itself provide the re-exported name) are pushed onto the
// shared `findings` array, attributed to the re-exporting file — the same
// "does not provide an export named" failure Node's linker would throw,
// just on the export side rather than the import side.
async function computeExports(absPath, memo, visiting, findings) {
  if (memo.has(absPath)) return memo.get(absPath)
  if (visiting.has(absPath)) return { names: new Set(), hasDefault: false }
  visiting.add(absPath)

  const result = await (async () => {
    if (!existsSync(absPath)) return { names: new Set(), hasDefault: false, missing: true }
    let source
    try {
      source = await readFile(absPath, 'utf8')
    } catch (e) {
      return { names: new Set(), hasDefault: false, readError: e.message }
    }
    let ast
    try {
      ast = parseModuleSource(source, absPath)
    } catch (e) {
      return { names: new Set(), hasDefault: false, parseError: e.message }
    }
    const local = extractLocalExports(ast)
    const names = new Set(local.names)
    const hasDefault = local.hasDefault
    for (const reExport of local.reExports) {
      if (!isRelativeSpecifier(reExport.specifier)) continue // bare re-export source: not resolved, see file header
      const targetPath = resolveRelativeSpecifier(absPath, reExport.specifier)
      const targetExports = await computeExports(targetPath, memo, visiting, findings)
      if (targetExports.missing) {
        findings.push({ file: absPath, message: `re-exports from '${reExport.specifier}' but that file does not exist` })
        continue
      }
      if (reExport.star) {
        if (reExport.exportedAs) names.add(reExport.exportedAs)
        else targetExports.names.forEach((n) => names.add(n))
        continue
      }
      for (const item of reExport.items) {
        if (!targetExports.names.has(item.sourceName)) {
          findings.push({
            file: absPath,
            message: `re-exports '${item.sourceName}' from '${reExport.specifier}', but '${reExport.specifier}' does not provide an export named '${item.sourceName}'`,
          })
          continue
        }
        names.add(item.exportedAs)
      }
    }
    return { names, hasDefault }
  })()

  visiting.delete(absPath)
  memo.set(absPath, result)
  return result
}

// Filesystem + parse boundary: the whole check. Walks every `.mjs` under
// `benchmarksRoot`, statically links each file's relative imports against
// its targets' real export surfaces, and returns every mismatch found. Never
// throws on a benchmark file's own parse error — that itself is reported as
// a finding (a file that cannot even be parsed can obviously never link).
export async function checkBenchmarksLink(benchmarksRoot) {
  const files = await walkMjsFiles(benchmarksRoot)
  const findings = []
  const memo = new Map()
  const visiting = new Set()

  for (const file of files) {
    let source
    try {
      source = await readFile(file, 'utf8')
    } catch (e) {
      findings.push({ file, message: `cannot read file: ${e.message}` })
      continue
    }
    let ast
    try {
      ast = parseModuleSource(source, file)
    } catch (e) {
      findings.push({ file, message: `fails to parse: ${e.message}` })
      continue
    }

    for (const imp of extractImports(ast)) {
      if (!isRelativeSpecifier(imp.specifier)) continue // bare/node: specifier — see file header for scope
      const targetPath = resolveRelativeSpecifier(file, imp.specifier)
      if (!existsSync(targetPath)) {
        findings.push({ file, message: `imports '${imp.specifier}' (line ${imp.line}) — no such file` })
        continue
      }
      const targetExports = await computeExports(targetPath, memo, visiting, findings)
      if (targetExports.parseError) {
        findings.push({ file, message: `imports '${imp.specifier}' (line ${imp.line}), but that file fails to parse: ${targetExports.parseError}` })
        continue
      }
      if (imp.hasDefault && !targetExports.hasDefault) {
        findings.push({ file, message: `imports the default export of '${imp.specifier}' (line ${imp.line}), but it provides no default export` })
      }
      for (const name of imp.named) {
        if (!targetExports.names.has(name)) {
          findings.push({
            file,
            message: `'${imp.specifier}' (line ${imp.line}) does not provide an export named '${name}'`,
          })
        }
      }
    }
  }

  return { ok: findings.length === 0, findings, fileCount: files.length }
}

// Pure formatting helper for a readable assertion failure message.
export function formatFindings(findings, rootForDisplay) {
  return findings.map((f) => `  ${relative(rootForDisplay, f.file).split(sep).join('/')}: ${f.message}`).join('\n')
}
