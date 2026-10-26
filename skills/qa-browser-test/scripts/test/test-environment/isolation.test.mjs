import { expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadDotenv } from '../../../../../lib/env.mjs'

// Captured during module collection: beforeAll would establish isolation too late.
const collectionRoot = process.env.QA_SKILLS_MAIN_ROOT

it('collects QBT modules inside the shared temporary configuration fixture', () => {
  expect(collectionRoot).toMatch(/qbt-test-environment-/)
  expect(existsSync(collectionRoot)).toBe(true)
  expect(readFileSync(join(collectionRoot, '.env'), 'utf8')).toBe('')
  expect(loadDotenv()).toEqual({})
})
