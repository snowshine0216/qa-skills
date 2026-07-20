// Side-effect classifier for the qa-plan-orchestrator inventory (WS0-3).
//
// STATIC HEURISTIC — not a full effect analysis. It only sees which import
// specifiers a module pulls in and which known effectful identifiers it
// calls or references, purely via the AST (generic recursive walk, mirroring
// measure.mjs's visitNode/visitValue: visit every own property whose value
// is an object with a string `type`, plus array elements — never a
// hand-written per-node-type visitor table). A category name inside a
// comment or a string literal can never trigger a classification, because
// comments are not AST nodes and string literals are never inspected for
// their text content.
//
// Pure — no I/O, no logging. Propagates ModuleParseError (from parse.mjs) on
// a syntax error rather than silently reporting 'pure'.

import { parseModuleSource } from './parse.mjs'

const FS_IMPORT_SOURCES = new Set(['node:fs', 'node:fs/promises', 'fs', 'fs/promises'])
const NETWORK_IMPORT_SOURCES = new Set(['node:http', 'node:https', 'http', 'https'])
const SPAWN_IMPORT_SOURCES = new Set(['node:child_process', 'child_process'])

const FS_CALL_NAMES = new Set([
  'readFile', 'readFileSync', 'writeFile', 'writeFileSync',
  'mkdir', 'mkdirSync', 'appendFile', 'appendFileSync',
  'rename', 'renameSync', 'unlink', 'unlinkSync',
  'existsSync', 'copyFile', 'copyFileSync', 'rm', 'rmSync', 'rmdir', 'rmdirSync',
])
const NETWORK_CALL_NAMES = new Set(['fetch'])
const SPAWN_CALL_NAMES = new Set(['spawn', 'spawnSync', 'execFile', 'execFileSync'])
const PROCESS_MEMBERS = new Set(['env', 'argv', 'exit', 'cwd'])

/**
 * Classifies `source` (the contents of `filePath`) into a broad side-effect
 * category: 'pure' | 'filesystem' | 'network' | 'spawn' | 'process/env' |
 * 'mixed'. 'mixed' is reported when two or more distinct categories are
 * present. Propagates ModuleParseError on a syntax error.
 */
export function classifySideEffects(source, filePath) {
  const ast = parseModuleSource(source, filePath)
  const categories = [...collectCategories(ast)].sort()
  if (categories.length === 0) return 'pure'
  if (categories.length > 1) return 'mixed'
  return categories[0]
}

function collectCategories(root) {
  const categories = new Set()
  visit(root, (node) => {
    const category = categoryForNode(node)
    if (category) categories.add(category)
  })
  return categories
}

function categoryForNode(node) {
  if (node.type === 'ImportDeclaration') return categoryForImportSource(node.source?.value)
  if (node.type === 'CallExpression') return categoryForCall(node)
  if (node.type === 'NewExpression') return categoryForNew(node)
  if (node.type === 'MemberExpression') return categoryForMember(node)
  return null
}

function categoryForImportSource(specifier) {
  if (typeof specifier !== 'string') return null
  if (FS_IMPORT_SOURCES.has(specifier)) return 'filesystem'
  if (NETWORK_IMPORT_SOURCES.has(specifier)) return 'network'
  if (SPAWN_IMPORT_SOURCES.has(specifier)) return 'spawn'
  return null
}

function categoryForCall(node) {
  const callee = node.callee
  if (callee.type === 'Identifier') return categoryForCallName(callee.name)
  if (callee.type === 'MemberExpression') return categoryForMemberCallee(callee)
  return null
}

function categoryForCallName(name) {
  if (FS_CALL_NAMES.has(name)) return 'filesystem'
  if (NETWORK_CALL_NAMES.has(name)) return 'network'
  if (SPAWN_CALL_NAMES.has(name)) return 'spawn'
  return null
}

// Math.random() / Date.now(): the only member-callee calls this heuristic
// recognizes, and only when the object is literally Math/Date — a call like
// `someObj.now()` is deliberately not matched, to keep the heuristic from
// firing on unrelated methods that merely share a name.
function categoryForMemberCallee(member) {
  if (member.computed) return null
  if (member.object.type !== 'Identifier' || member.property.type !== 'Identifier') return null
  if (member.object.name === 'Math' && member.property.name === 'random') return 'process/env'
  if (member.object.name === 'Date' && member.property.name === 'now') return 'process/env'
  return null
}

function categoryForNew(node) {
  if (node.callee.type === 'Identifier' && node.callee.name === 'Date') return 'process/env'
  return null
}

// process.env / process.argv / process.exit / process.cwd: matched on the
// member-access node itself (not only when called), so `process.env.FOO` and
// `process.argv[2]` are caught even though neither is itself a call.
function categoryForMember(node) {
  if (node.computed) return null
  if (node.object.type !== 'Identifier' || node.object.name !== 'process') return null
  if (node.property.type !== 'Identifier') return null
  return PROCESS_MEMBERS.has(node.property.name) ? 'process/env' : null
}

// Generic recursive walk — deliberately mirrors measure.mjs's
// visitNode/visitValue (own properties whose value is an AST node, plus
// array elements) rather than a hand-written visitor table, so it cannot
// miss a construct. A small local duplication, not a shared extraction —
// see importGraph.mjs's header for the same deliberate choice.
function visit(node, callback) {
  callback(node)
  Object.entries(node).forEach(([key, value]) => {
    if (key === 'loc') return
    visitValue(value, callback)
  })
}

function visitValue(value, callback) {
  if (Array.isArray(value)) {
    value.forEach((item) => visitValue(item, callback))
    return
  }
  if (isAstNode(value)) visit(value, callback)
}

const isAstNode = (value) => value !== null && typeof value === 'object' && typeof value.type === 'string'
