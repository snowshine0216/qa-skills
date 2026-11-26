import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { taskMetricsPath, taskMetricsSlug } from '../paths.mjs'

const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 8)

describe('taskMetricsSlug', () => {
  it('keeps a safe id as is', () => {
    expect(taskMetricsSlug('review_run.grid-2026-11-26')).toBe('review_run.grid-2026-11-26')
  })

  it('replaces unsafe characters and appends a short sha1 of the raw id', () => {
    const id = 'wdio-jenkins:AGGrid_Format:TC88963_1'
    expect(taskMetricsSlug(id)).toBe(`wdio-jenkins_AGGrid_Format_TC88963_1-${sha(id)}`)
  })

  it('is deterministic', () => {
    expect(taskMetricsSlug('a/b c')).toBe(taskMetricsSlug('a/b c'))
  })

  it('keeps ids that differ only in unsafe characters apart', () => {
    expect(taskMetricsSlug('a:b')).not.toBe(taskMetricsSlug('a/b'))
    expect(taskMetricsSlug('a:b')).not.toBe(taskMetricsSlug('a_b'))
  })

  it('never yields a dot-only or hidden name', () => {
    expect(taskMetricsSlug('..')).toMatch(/^_+-[0-9a-f]{8}$/)
    expect(taskMetricsSlug('.hidden')).toMatch(/^_hidden-[0-9a-f]{8}$/)
  })

  it('caps a long id and keeps it unique with the hash', () => {
    const long = 'x'.repeat(300)
    const slug = taskMetricsSlug(long)
    expect(slug.length).toBeLessThanOrEqual(129)
    expect(slug.endsWith(`-${sha(long)}`)).toBe(true)
  })

  it('rejects an empty or non-string id', () => {
    expect(() => taskMetricsSlug('')).toThrow(/task id/)
    expect(() => taskMetricsSlug(7)).toThrow(/task id/)
  })
})

describe('taskMetricsPath', () => {
  it('places the record under <runDir>/metrics/<slug>.json', () => {
    expect(taskMetricsPath('/runs/r1', 'a:b')).toBe(join('/runs/r1', 'metrics', `${taskMetricsSlug('a:b')}.json`))
  })
})
