// Skill-root resolution shared by generateFixture.mjs and its planning/copying leaves (Batch 4
// extraction). Split into its own tiny module so both generateFixture.mjs and
// fixtureManifestPlan.mjs can depend on it without creating an import cycle between them.
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MODULE_DIR = dirname(fileURLToPath(import.meta.url))
const DEFAULT_SKILL_ROOT = resolve(MODULE_DIR, '..', '..', '..')

export function getSkillRoot(skillRoot = process.env.SKILL_ROOT_OVERRIDE || DEFAULT_SKILL_ROOT) {
  return skillRoot
}
