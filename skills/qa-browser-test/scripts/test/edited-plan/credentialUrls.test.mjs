import { afterEach, expect, it } from 'vitest'
import { readFile, rm } from 'node:fs/promises'
import { prepareEditedPlan, commitEditedPlan } from '../../lib/edited-plan/runner.mjs'
import { credentialRun, readPrepared, writeResult } from './credentialFixtures.mjs'

const roots = []
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))))
it.each([
  ['trial+value', 'trial%2bvalue'], ['trial+value', 'trial%2Bvalue'],
  ['trial/value', 'trial%2fvalue'], ['trial/value', 'trial%2Fvalue'],
  ['trial value', 'trial+value'], ['trial value', 'trial%20value'],
  ['trial$value', '%74rial%24value'], ['trial value', '%74rial+value'],
  ['trial$value', '%74%72%69%61%6c%24%76%61%6C%75%65'],
  ['éclair/试', '%c3%a9%63lair%2f%e8%af%95'],
])('redacts a known credential in equivalent URL encoding: %s as %s', async (secret, encoded) => {
  const { input } = await credentialRun(`QA_LANE_1_PASS=${secret}`, { setup: `Open https://qa.example/Library?return=${encoded}&region=East.` })
  roots.push(input.runDir)
  const prepared = await prepareEditedPlan(input)
  const { snapshot, manifest } = await readPrepared(prepared, input.runDir)
  await writeResult(prepared, { observed: `https://qa.example/Library?return=${encoded}&region=East` })
  expect(await commitEditedPlan(input)).toMatchObject({ status: 'pass' })
  const result = await readFile(prepared.request.dispatch.args.output_file, 'utf8')
  for (const value of [snapshot, JSON.stringify(manifest), result]) {
    expect(value).not.toContain(encoded)
    expect(value).toContain('region=East')
  }
})
