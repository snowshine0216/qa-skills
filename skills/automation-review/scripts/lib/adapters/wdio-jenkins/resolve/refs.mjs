// Line-range references into the saved spec sources for the judge: the TC's it block and
// the helper methods its stack frames name, plus their spec-source evidence entries. Pure.
import { FUNCTION_TYPES, keyName, neutralize, walk } from './ast.mjs'

export const IT_MAX_LINES = 200
export const HELPER_MAX_LINES = 60
export const HELPER_MAX = 5

const covers = (node, line) => node.loc.start.line <= line && line <= node.loc.end.line

const functionName = (node, ancestors) => {
  if (node.type === 'MethodDefinition') {
    const cls = [...ancestors].reverse().find((a) => a.type === 'ClassDeclaration' || a.type === 'ClassExpression')
    return cls?.id ? `${cls.id.name}.${keyName(node)}` : keyName(node)
  }
  if (node.type === 'FunctionDeclaration') return node.id?.name ?? 'function'
  if (node.type === 'VariableDeclarator') return node.id.name ?? 'function'
  return keyName(node) ?? 'function'
}

const isNamedFunction = (n) =>
  n.type === 'MethodDefinition' ||
  n.type === 'FunctionDeclaration' ||
  (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && FUNCTION_TYPES.has(n.init?.type)) ||
  (n.type === 'Property' && FUNCTION_TYPES.has(n.value?.type))

/** The innermost named function around a line: { fn, from, to } or null. */
export const enclosingFunction = (ast, line) => {
  const hits = []
  walk(ast, (n, ancestors) => { if (isNamedFunction(n) && covers(n, line)) hits.push({ n, ancestors }) })
  const best = hits.sort((a, b) => (a.n.loc.end.line - a.n.loc.start.line) - (b.n.loc.end.line - b.n.loc.start.line))[0]
  return best ? { fn: neutralize(functionName(best.n, best.ancestors)), from: best.n.loc.start.line, to: best.n.loc.end.line } : null
}

const helperRef = (program, specSources, frame) => {
  const mod = program.modules.get(frame.path)
  const saved = specSources.files[frame.path]
  if (!mod?.ast || !saved) return null
  const found = enclosingFunction(mod.ast, frame.line)
  return found ? { path: frame.path, file: saved.file, fn: found.fn, from: found.from, to: Math.min(found.to, found.from + HELPER_MAX_LINES - 1) } : null
}

/** specRefs for a TC: it block range (≤ 200 lines) and up to 5 helper ranges (≤ 60 lines each). */
export const specRefs = ({ program, specSources, specPath, ctx, frames }) => {
  const itBlock = ctx.it
    ? { path: specPath, file: specSources.files[specPath].file, from: ctx.it.line, to: Math.min(ctx.it.endLine, ctx.it.line + IT_MAX_LINES - 1) }
    : null
  const helpers = (frames ?? [])
    .filter((f) => f.path !== specPath)
    .map((f) => helperRef(program, specSources, f))
    .filter(Boolean)
    .filter((h, i, all) => all.findIndex((g) => g.path === h.path && g.from === h.from) === i)
    .slice(0, HELPER_MAX)
  return { itBlock, helpers }
}

/** spec-source evidence for the files a case's refs point at (spec first). */
export const refEvidence = (specSources, refs) => {
  const paths = [refs.itBlock?.path, ...refs.helpers.map((h) => h.path)].filter(Boolean)
  return paths
    .filter((p, i) => paths.indexOf(p) === i)
    .map((p) => ({ kind: 'spec-source', path: specSources.files[p].file, url: null, sha256: specSources.files[p].sha256 }))
}
