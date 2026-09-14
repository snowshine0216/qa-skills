import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { measureModule } from '../../../../test-support/qpo-ratchet/measure.mjs'
import { parseModuleSource } from '../../../../test-support/qpo-ratchet/parse.mjs'

const execFileAsync = promisify(execFile)
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../../..')
const CENSUS = 'docs/handoffs/evidence/customer-defect-trends-recovery/s1/stage1-quality-test-title-census.json'
const CENSUS_SHA256 = 'b11e308351b65499e02db88ba56a54f004a385c828592bd41d1de88f756cd8ae'
const RUNTIME_DEST = 'skills/customer-defect-trends/scripts/test/runtime/migrateRelease.test.mjs'
const RUNTIME_SRC = 'skills/customer-defect-trends/scripts/test/migration/legacyRelease.test.mjs'
const READINESS = 'skills/customer-defect-trends/scripts/lib/analytics/releaseReadiness.mjs'
const READERS = 'skills/customer-defect-trends/scripts/lib/http/publishedReaders.mjs'
const FORBIDDEN_BUILDERS = ['invalidReadiness', 'legacyPartialReadiness', 'legacyReadiness', 'failedReadiness', 'unavailableReadiness']
const FUNCTION_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'])
const PRODUCTION = [
  'skills/customer-defect-trends/scripts/cli.mjs',
  'skills/customer-defect-trends/scripts/lib/analytics/releaseReadiness.mjs',
  'skills/customer-defect-trends/scripts/lib/http/publishedReaders.mjs',
  'skills/customer-defect-trends/scripts/lib/refresh/assess.mjs',
  'tools/cdt-recovery/scripts/lib/evidence/evidenceLineage.mjs',
  'tools/cdt-recovery/scripts/lib/evidence/lineageChain.mjs',
  'tools/cdt-recovery/scripts/lib/evidence/gateClosure.mjs',
  'tools/cdt-recovery/scripts/lib/evidence/closureOutcomes.mjs',
]
const EXTRA_MODULES = [
  RUNTIME_SRC,
  'tools/cdt-recovery/test/quality/stage1CandidateStandards.test.mjs',
  'skills/customer-defect-trends/scripts/test/analytics/fixtures/releaseBundle.mjs',
  'skills/customer-defect-trends/scripts/test/classification/fixtures/decisionContext.mjs',
  'skills/customer-defect-trends/scripts/test/http/fixtures/releaseSelection.mjs',
  'skills/customer-defect-trends/scripts/test/migration/fixtures/legacyRelease.mjs',
  'skills/customer-defect-trends/scripts/test/runtime/fixtures/migrateRelease.mjs',
  'skills/customer-defect-trends/scripts/test/refresh/fixtures/assessment.mjs',
  'skills/customer-defect-trends/scripts/test/refresh/fixtures/releaseBundle.mjs',
  'tools/cdt-recovery/test/contract/fixtures/contract.mjs',
  'tools/cdt-recovery/test/evidence/fixtures/lineage.mjs',
  'tools/cdt-recovery/test/evidence/fixtures/evidenceReuseGate.mjs',
  'tools/cdt-recovery/test/evidence/fixtures/temporaryRepository.mjs',
]
const CLEANUP = [
  ['skills/customer-defect-trends/scripts/test/http/releaseSelectionContract.test.mjs', ['opened', 'dirs']],
  [RUNTIME_SRC, ['roots', 'servers']],
  ['tools/cdt-recovery/test/evidence/evidenceReuseGate.test.mjs', ['temporaryRoots']],
  ['skills/customer-defect-trends/scripts/test/refresh/assessment.test.mjs', ['dirs']],
  ['skills/customer-defect-trends/scripts/test/refresh/releaseBundle.test.mjs', ['dirs']],
]

function walkAst(node, visit) {
  if (!node || typeof node !== 'object') return
  visit(node)
  Object.entries(node).filter(([key]) => key !== 'loc').forEach(([, value]) => {
    if (Array.isArray(value)) value.forEach((item) => walkAst(item, visit))
    else if (value && typeof value === 'object' && typeof value.type === 'string') walkAst(value, visit)
  })
}

function itTestSpans(source, filePath) {
  const spans = []
  walkAst(parseModuleSource(source, filePath), (node) => {
    if (node.type !== 'CallExpression') return
    const name = node.callee?.type === 'Identifier' ? node.callee.name : null
    if (name !== 'it' && name !== 'test') return
    const callback = (node.arguments ?? []).find((arg) => FUNCTION_TYPES.has(arg.type))
    if (!callback) return
    spans.push({ title: node.arguments[0]?.value ?? '<anonymous>', lines: callback.loc.end.line - callback.loc.start.line + 1 })
  })
  return spans
}

function moduleBindingNames(source, filePath) {
  return parseModuleSource(source, filePath).body.flatMap((node) => {
    const declaration = node.type === 'ExportNamedDeclaration' ? node.declaration : node
    if (declaration?.type !== 'VariableDeclaration') return []
    return declaration.declarations.flatMap((item) => (item.id?.type === 'Identifier' ? [item.id.name] : []))
  })
}

function namedBindings(source, filePath) {
  const names = []
  walkAst(parseModuleSource(source, filePath), (node) => {
    if (node.type === 'FunctionDeclaration' && node.id?.name) names.push(node.id.name)
    if (node.type === 'VariableDeclarator' && node.id?.type === 'Identifier') names.push(node.id.name)
  })
  return names
}

function exportedNames(source, filePath) {
  return parseModuleSource(source, filePath).body.flatMap((node) => {
    if (node.type !== 'ExportNamedDeclaration') return []
    const declared = node.declaration?.type === 'FunctionDeclaration' && node.declaration.id?.name
      ? [node.declaration.id.name] : []
    const variables = node.declaration?.type === 'VariableDeclaration'
      ? node.declaration.declarations.flatMap((item) => (item.id?.type === 'Identifier' ? [item.id.name] : [])) : []
    return [...declared, ...variables, ...(node.specifiers ?? []).map((item) => item.exported.name)]
  })
}

function sizeViolations(path, source) {
  const measured = measureModule(source, path)
  const oversized = measured.lines > 200 ? [`${path} has ${measured.lines} lines`] : []
  const named = PRODUCTION.includes(path)
    ? measured.functions.filter((fn) => fn.name !== '<anonymous>' && fn.lines > 50)
      .map((fn) => `${path} ${fn.name} has ${fn.lines} lines`) : []
  const tests = path.endsWith('.test.mjs')
    ? itTestSpans(source, path).filter((span) => span.lines > 50)
      .map((span) => `${path} it/test ${JSON.stringify(span.title)} has ${span.lines} lines`) : []
  return [...oversized, ...named, ...tests]
}

async function listTitles(files) {
  const existing = files.filter((path) => existsSync(join(repoRoot, path)))
  if (existing.length === 0) return []
  const { stdout } = await execFileAsync('npx', ['vitest', 'list', ...existing, '--json'], {
    cwd: repoRoot, maxBuffer: 20_000_000, timeout: NODE_TIMEOUT_MS,
  })
  return JSON.parse(stdout)
}

function censusViolations(census, listed) {
  const bound = census.destinations.flatMap((row) => row.titles.map((title) => ({ title, path: row.path })))
  return bound.flatMap(({ title, path }) => {
    const matches = listed.filter((row) => row.name === title).map((row) => relative(repoRoot, row.file))
    if (matches.length === 1 && matches[0] === path) return []
    return [`title ${JSON.stringify(title)} discovered ${matches.length === 0 ? 'nowhere' : matches.join(', ')} (bound ${path})`]
  })
}

async function collectViolations() {
  const censusRaw = await readFile(join(repoRoot, CENSUS), 'utf8')
  const censusHash = createHash('sha256').update(censusRaw).digest('hex')
  const census = JSON.parse(censusRaw)
  const destFiles = census.destinations.map((row) => row.path)
  const modules = [...new Set([...PRODUCTION, ...EXTRA_MODULES, ...destFiles])]
  const sizeIssues = (await Promise.all(modules.map(async (path) => {
    const abs = join(repoRoot, path)
    if (!existsSync(abs)) return []
    return sizeViolations(path, await readFile(abs, 'utf8'))
  }))).flat()
  const cleanupIssues = (await Promise.all(CLEANUP.map(async ([path, names]) => {
    const abs = join(repoRoot, path)
    if (!existsSync(abs)) return []
    const present = moduleBindingNames(await readFile(abs, 'utf8'), path).filter((name) => names.includes(name))
    return present.map((name) => `${path} module-level cleanup array ${name}`)
  }))).flat()
  const readinessSource = await readFile(join(repoRoot, READINESS), 'utf8')
  const readersSource = await readFile(join(repoRoot, READERS), 'utf8')
  const exportIssues = exportedNames(readinessSource, READINESS).includes('unavailableReleaseReadiness')
    ? [] : [`${READINESS} missing export unavailableReleaseReadiness`]
  const builderIssues = [READINESS, READERS].flatMap((path, index) => {
    const source = index === 0 ? readinessSource : readersSource
    return namedBindings(source, path).filter((name) => FORBIDDEN_BUILDERS.includes(name))
      .map((name) => `${path} duplicate unavailable builder ${name}`)
  })
  const listed = await listTitles(destFiles)
  const runtimeListed = await listTitles([RUNTIME_DEST, RUNTIME_SRC])
  const runtimeTitles = census.destinations.find((row) => row.path === RUNTIME_DEST).titles
  const runtimeIssues = runtimeTitles.flatMap((title) => {
    const files = runtimeListed.filter((row) => row.name === title).map((row) => relative(repoRoot, row.file))
    if (files.length === 1 && files[0] === RUNTIME_DEST) return []
    return [`runtime title ${JSON.stringify(title)} in ${files.join(', ') || 'nowhere'}`]
  })
  const hashIssue = censusHash === CENSUS_SHA256 ? [] : [`census SHA-256 ${censusHash}`]
  return [...hashIssue, ...sizeIssues, ...cleanupIssues, ...exportIssues, ...builderIssues, ...runtimeIssues,
    ...censusViolations(census, listed)]
}

describe('Stage 1 candidate standards', () => {
  it('Stage 1 changed modules satisfy repository size immutability and mirrored-layout rules', async () => {
    const violations = await collectViolations()
    expect(violations).toEqual([])
  }, 45000)
})
