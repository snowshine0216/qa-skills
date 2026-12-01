import { describe, it, expect } from 'vitest'
import { rrePin, rreTag, exactPin, RRE_PACKAGE_JSON } from '../lib/rre.mjs'

const pkg = (deps) => JSON.stringify({ dependencies: deps })

describe('rrePin', () => {
  it('reads an exact pin', () => {
    expect(rrePin(pkg({ '@mstr/react-report-editor': '1.2612.141' }))).toEqual({ version: '1.2612.141' })
  })
  it('reads devDependencies too', () => {
    const text = JSON.stringify({ devDependencies: { '@mstr/react-report-editor': '2.0.0-beta.1' } })
    expect(rrePin(text)).toEqual({ version: '2.0.0-beta.1' })
  })
  it('rejects a range', () => {
    expect(rrePin(pkg({ '@mstr/react-report-editor': '^1.2612.141' }))).toEqual({
      error: 'range "^1.2612.141" is not an exact pin',
    })
  })
  it('reports a missing dependency or bad JSON', () => {
    expect(rrePin(pkg({}))).toEqual({ error: '@mstr/react-report-editor is not a dependency' })
    expect(rrePin('{')).toEqual({ error: 'package.json is not valid JSON' })
  })
})

describe('rreTag', () => {
  it('prefixes v', () => {
    expect(rreTag('1.2612.141')).toBe('v1.2612.141')
  })
  it('names the web-dossier package.json path', () => {
    expect(RRE_PACKAGE_JSON).toBe('production/src/react/package.json')
  })
})

describe('exactPin', () => {
  it('reads the exact pin of any package', () => {
    const text = pkg({ '@mstr/react-qualification-panel': '1.2701.6' })
    expect(exactPin(text, '@mstr/react-qualification-panel')).toEqual({ version: '1.2701.6' })
  })
  it('names the package it could not find', () => {
    expect(exactPin(pkg({}), '@mstr/react-qualification-panel')).toEqual({ error: '@mstr/react-qualification-panel is not a dependency' })
  })
})
