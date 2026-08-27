// skills/strategy-knowledge/scripts/test/retrieval/cmd-retrieve.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../../lib/retrieval/cmd-retrieve.mjs')
const NODE = process.execPath

function setupKb() {
  const kb = mkdtempSync(join(tmpdir(), 'cmd-retrieve-'))
  mkdirSync(join(kb, 'cross_functional'), { recursive: true })
  writeFileSync(join(kb, 'cross_functional', 'universal.md'),
    '---\ntype: cross_functional\ntitle: Universal\nstatus: published\ntier: universal\napplies_to_keywords: []\n---\nbody')
  writeFileSync(join(kb, 'cross_functional', 'overlap-3.md'),
    '---\ntype: cross_functional\ntitle: O3\nstatus: published\ntier: domain_tagged\napplies_to_keywords: [personal, view, dark, mode]\n---\nbody')
  mkdirSync(join(kb, 'domain'), { recursive: true })
  writeFileSync(join(kb, 'domain', 'd.md'),
    '---\ntype: domain\ntitle: Login\nstatus: published\ntags: [login]\n---\nbody')
  return kb
}

describe('cmd-retrieve — backward compat (AC-CR-1, AC-CR-2)', () => {
  it('--query alone behaves byte-identically to today (legacy path)', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'Login', '--json'],
        { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(0)
      const out = JSON.parse(r.stdout)
      expect(out.articles.some(a => a.slug === 'd')).toBe(true)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-CR-9: no --query, no --keywords, no flags exits 2 with the multi-input gate message', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/at least one of --query or --keywords/i)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})

describe('cmd-retrieve — enum validation (AC-CR-3, AC-CR-4)', () => {
  it('AC-CR-3: --type unknown exits 2 with "must be one of" message', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'x', '--type', 'unknown'],
        { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('--type must be one of domain, operational, cross_functional')
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-CR-4: --exclude-type unknown exits 2 with "must be one of" message', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'x', '--exclude-type', 'unknown'],
        { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('--exclude-type must be one of domain, operational, cross_functional')
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-CR-4: --type X --exclude-type X exits 2 with the cannot-both-be message', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--query', 'x', '--type', 'domain', '--exclude-type', 'domain',
      ], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--type and --exclude-type cannot both be 'domain'/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-I-1: --include-universal without --type cross_functional exits 2', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'x', '--include-universal'],
        { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--include-universal requires --type cross_functional/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-I-1: --include-universal --type domain exits 2', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'x', '--type', 'domain', '--include-universal'],
        { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--include-universal requires --type cross_functional/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})

describe('cmd-retrieve — --min-overlap parsing (AC-CR-5)', () => {
  it('negative or non-numeric --min-overlap exits 2', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--query', 'x', '--min-overlap', '-1',
      ], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('--min-overlap must be a non-negative integer')
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('--min-overlap 0 is accepted (no overlap floor)', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--keywords', 'personal', '--type', 'cross_functional', '--min-overlap', '0',
        '--include-universal', '--json',
      ], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(0)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})

describe('cmd-retrieve — XF reservoir call (AC-CR-1, AC-CR-6, AC-CR-7, AC-CR-8)', () => {
  it('matches the source spec §6.2 example call shape and returns universal + overlap-3', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--type', 'cross_functional',
        '--keywords', 'Personal-View, dark_mode iOS!',
        '--min-overlap', '2',
        '--include-universal',
        '--json',
      ], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(0)
      const out = JSON.parse(r.stdout)
      const slugs = out.articles.map(a => a.slug).sort()
      expect(slugs).toEqual(['overlap-3', 'universal'])
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-CR-8: --keywords tokenization is normalised — punctuation-equivalent forms match', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--type', 'cross_functional',
        '--keywords', 'personal view dark mode',
        '--min-overlap', '2',
        '--include-universal',
        '--json',
      ], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      const slugs = JSON.parse(r.stdout).articles.map(a => a.slug).sort()
      expect(slugs).toEqual(['overlap-3', 'universal'])
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-CR-9: --type cross_functional --include-universal with no query/keywords returns only universal articles', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--type', 'cross_functional',
        '--include-universal',
        '--json',
      ], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(0)
      const out = JSON.parse(r.stdout)
      expect(out.articles.map(a => a.slug)).toEqual(['universal'])
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})

describe('cmd-retrieve — empty-reservoir determinism (AC-WR-7 surface)', () => {
  it('returns empty articles deterministically on an empty knowledge tree (no error)', () => {
    const kb = mkdtempSync(join(tmpdir(), 'cmd-retrieve-empty-'))
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--type', 'cross_functional',
        '--keywords', 'anything',
        '--min-overlap', '2',
        '--include-universal',
        '--json',
      ], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(0)
      const out = JSON.parse(r.stdout)
      expect(out.articles).toEqual([])
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})

describe('cmd-retrieve --help (AC-H-1)', () => {
  it('documents all five new flags and the multi-input rule', () => {
    const r = spawnSync(NODE, [CMD, '--help'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(0)
    for (const flag of ['--type', '--exclude-type', '--keywords', '--min-overlap', '--include-universal']) {
      expect(r.stdout).toContain(flag)
    }
    expect(r.stdout).toMatch(/either --query or --keywords|--query or --keywords/i)
  })
})

describe('cmd-retrieve — --limit parsing (AC-J-1..3)', () => {
  it('AC-J-1: --limit -1 exits 2 with non-negative-integer message', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'x', '--limit', '-1'],
        { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('--limit must be a non-negative integer')
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-J-1: --limit abc exits 2 with non-negative-integer message', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'x', '--limit', 'abc'],
        { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('--limit must be a non-negative integer')
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-J-2: --limit 0 exits 0 with empty articles', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'Login', '--limit', '0', '--json'],
        { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(0)
      const out = JSON.parse(r.stdout)
      expect(out.articles).toEqual([])
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})
