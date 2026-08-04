import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'acorn'
import { JSDOM } from 'jsdom'
import { createStateStore } from '../static/core/state.mjs'
import { show } from '../static/core/navigation.mjs'

const TOOL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const STATIC_ROOT = join(TOOL_ROOT, 'static')
const PAGE_PATH = join(STATIC_ROOT, 'dashboard.html')
const PAGE = readFileSync(PAGE_PATH, 'utf8')

const filesBelow = (root) => readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
  const path = join(root, entry.name)
  return entry.isDirectory() ? filesBelow(path) : [path]
})

const localReference = (owner, specifier) => {
  if (!specifier || /^(?:[a-z]+:|\/\/|#)/i.test(specifier)) return null
  return resolve(dirname(owner), specifier.split(/[?#]/, 1)[0])
}

const moduleImports = (path) => {
  const program = parse(readFileSync(path, 'utf8'), {
    ecmaVersion: 'latest', sourceType: 'module', locations: true,
  })
  return program.body
    .filter((node) => node.type === 'ImportDeclaration' || node.type === 'ExportNamedDeclaration')
    .map((node) => node.source?.value)
    .filter(Boolean)
    .map((specifier) => localReference(path, specifier))
    .filter(Boolean)
}

const cssImports = (path) => [...readFileSync(path, 'utf8').matchAll(/@import\s+(?:url\()?['"]([^'"]+)['"]/g)]
  .map((match) => localReference(path, match[1]))
  .filter(Boolean)

const importedAssets = (html) => {
  const document = new JSDOM(html).window.document
  return [...document.querySelectorAll('script[src],link[rel="stylesheet"][href]')]
    .map((node) => node.getAttribute(node.tagName === 'SCRIPT' ? 'src' : 'href'))
    .map((specifier) => localReference(PAGE_PATH, specifier))
    .filter(Boolean)
}

const dependencyGraph = (entryPaths) => {
  const visit = (path, graph) => {
    if (graph.has(path) || !existsSync(path)) return graph
    const imports = extname(path) === '.mjs' ? moduleImports(path) : extname(path) === '.css' ? cssImports(path) : []
    const next = new Map(graph).set(path, imports)
    return imports.reduce((result, dependency) => visit(dependency, result), next)
  }
  return entryPaths.reduce((graph, path) => visit(path, graph), new Map())
}

const findCycle = (graph) => {
  const walk = (path, active, visited) => {
    if (active.includes(path)) return [...active.slice(active.indexOf(path)), path]
    if (visited.has(path)) return null
    const nextVisited = new Set(visited).add(path)
    return (graph.get(path) || []).map((dependency) => walk(dependency, [...active, path], nextVisited)).find(Boolean) || null
  }
  return [...graph.keys()].map((path) => walk(path, [], new Set())).find(Boolean) || null
}

const functionsBelow = (node) => {
  if (!node || typeof node !== 'object') return []
  const current = ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(node.type) ? [node] : []
  const children = Object.entries(node)
    .filter(([key]) => !['loc', 'start', 'end'].includes(key))
    .flatMap(([, value]) => Array.isArray(value) ? value.flatMap(functionsBelow) : functionsBelow(value))
  return [...current, ...children]
}

const runtimeLookupsBelow = (node) => {
  if (!node || typeof node !== 'object') return []
  const current = node.type === 'MemberExpression'
    && node.object?.type === 'MemberExpression'
    && node.object.object?.type === 'Identifier'
    && node.object.object.name === 'ctx'
    && ['actions', 'values'].includes(node.object.property?.name) ? [node] : []
  const children = Object.entries(node)
    .filter(([key]) => !['loc', 'start', 'end'].includes(key))
    .flatMap(([, value]) => Array.isArray(value) ? value.flatMap(runtimeLookupsBelow) : runtimeLookupsBelow(value))
  return [...current, ...children]
}

describe('dashboard static module boundary', () => {
  it('catches application logic or styles drifting back into the HTML shell', () => {
    const document = new JSDOM(PAGE).window.document

    expect(document.querySelectorAll('style')).toHaveLength(0)
    expect(document.querySelectorAll('[style]')).toHaveLength(0)
    expect([...document.scripts].filter((script) => !script.src)).toHaveLength(0)
    expect(document.querySelector('script[type="module"][src="app.mjs"]')).not.toBeNull()
    const guard = document.querySelector('#asset-load-guard')
    expect(guard?.hidden).toBe(false)
    expect(guard?.textContent).toMatch(/restart.*run-dashboard.*reload/i)
  })

  it('catches a linked or imported local asset being missing from disk', () => {
    const entries = importedAssets(PAGE)
    const graph = dependencyGraph(entries)
    const referenced = [...graph.values()].flat()

    expect(entries.length).toBeGreaterThan(1)
    expect([...entries, ...referenced].filter((path) => !existsSync(path))).toEqual([])
  })

  it('catches a circular dependency between dashboard domains', () => {
    const graph = dependencyGraph(importedAssets(PAGE))
    const cycle = findCycle(graph)

    expect(cycle ? cycle.map((path) => relative(STATIC_ROOT, path)) : null).toBeNull()
  })

  it('catches a runtime service lookup hiding a domain dependency', () => {
    const modules = filesBelow(STATIC_ROOT).filter((path) => extname(path) === '.mjs')
    const hidden = modules.flatMap((path) => {
      const program = parse(readFileSync(path, 'utf8'), {
        ecmaVersion: 'latest', sourceType: 'module', locations: true,
      })
      return runtimeLookupsBelow(program).map((node) => ({
        path: relative(STATIC_ROOT, path), line: node.loc.start.line,
      }))
    })

    const app = parse(readFileSync(join(STATIC_ROOT, 'app.mjs'), 'utf8'), {
      ecmaVersion: 'latest', sourceType: 'module', locations: true,
    })
    const namespaceImports = app.body.flatMap((node) => node.type === 'ImportDeclaration'
      ? node.specifiers.filter((specifier) => specifier.type === 'ImportNamespaceSpecifier') : [])
    const dynamicRegistries = functionsBelow(app).flatMap(runtimeLookupsBelow)
    const appSource = readFileSync(join(STATIC_ROOT, 'app.mjs'), 'utf8')

    expect({ hidden, namespaceImports: namespaceImports.length, dynamicRegistries: dynamicRegistries.length,
      objectFromEntries: appSource.includes('Object.fromEntries') }).toEqual({
      hidden: [], namespaceImports: 0, dynamicRegistries: 0, objectFromEntries: false,
    })
  })

  it('catches a JavaScript domain growing beyond its reviewable boundary', () => {
    const modules = filesBelow(STATIC_ROOT).filter((path) => extname(path) === '.mjs')
    const oversized = modules
      .map((path) => ({ path: relative(STATIC_ROOT, path), lines: readFileSync(path, 'utf8').split('\n').length }))
      .filter(({ lines }) => lines >= 200)

    expect(modules.length).toBeGreaterThanOrEqual(14)
    expect(oversized).toEqual([])
  })

  it('catches a dashboard function growing past the 50-line gate', () => {
    const modules = filesBelow(STATIC_ROOT).filter((path) => extname(path) === '.mjs')
    const oversized = modules.flatMap((path) => {
      const program = parse(readFileSync(path, 'utf8'), {
        ecmaVersion: 'latest', sourceType: 'module', locations: true,
      })
      return functionsBelow(program)
        .filter((fn) => fn.loc.end.line - fn.loc.start.line + 1 >= 50)
        .map((fn) => ({ path: relative(STATIC_ROOT, path), line: fn.loc.start.line }))
    })

    expect(oversized).toEqual([])
  })
})

describe('dashboard state boundary', () => {
  it('catches a transition mutating the prior state snapshot', () => {
    const store = createStateStore()
    const before = store.read()
    const after = store.transition({ level: 2 })

    expect(before.level).toBe(0)
    expect(after.level).toBe(2)
    expect(after).not.toBe(before)
    expect(Object.isFrozen(before)).toBe(true)
  })

  it('catches filter transitions sharing mutable collections', () => {
    const store = createStateStore()
    const after = store.transition((state) => ({
      ...state,
      filters: { ...state.filters, skills: ['qa-browser-test'] },
    }))

    expect(after.filters.skills).toEqual(['qa-browser-test'])
    expect(Object.isFrozen(after.filters.skills)).toBe(true)
    expect(store.read().filters).toBe(after.filters)
  })

  it('restores the prior scroll position when returning from an artifact', () => {
    const browser = new JSDOM(PAGE, { url: 'http://localhost:4317/' }).window
    let scrollY = 640
    Object.defineProperty(browser, 'scrollY', { get: () => scrollY })
    browser.scrollTo = (_x, y) => { scrollY = y }
    const store = createStateStore({ level: 2 })
    const ctx = {
      window: browser, document: browser.document,
      get state() { return store.read() }, transition: store.transition,
    }

    show(ctx, 3)
    scrollY = 180
    show(ctx, 2)

    expect(scrollY).toBe(640)
    expect(store.read().scrollByLevel).toEqual({ 2: 640, 3: 180 })
    expect(Object.isFrozen(store.read().scrollByLevel)).toBe(true)
  })
})
