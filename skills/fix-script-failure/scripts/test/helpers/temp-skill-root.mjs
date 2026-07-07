/**
 * Test helper: build a disposable SKILL_ROOT so phase scripts exercise the
 * real learnings CLIs (bin/learnings-save, bin/learnings-search) without
 * ever writing into the git-tracked skills/fix-script-failure/learnings/.
 *
 * Read-only assets (bin/, lib/, references/) are symlinked to the real skill;
 * only learnings/ is a fresh temp fixture.
 */
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const REAL_SKILL_ROOT = fileURLToPath(new URL('../../..', import.meta.url))

const DEFAULT_CONFIG = {
  retrieval: { top_k: 5, min_score: 0.2, spec_glob_bonus: 0.15 },
  dedup: { pattern_match_threshold: 0.6, compaction_merge_threshold: 0.8 },
}

const frontmatterLine = ([key, value]) => {
  if (!Array.isArray(value)) return `${key}: ${value}`
  if (value.length === 0) return `${key}: []`
  return `${key}:\n${value.map((v) => `  - ${v}`).join('\n')}`
}

export function patternMarkdown(frontmatter, body = '# body') {
  return ['---', ...Object.entries(frontmatter).map(frontmatterLine), '---', body, ''].join('\n')
}

export function seedPattern(learningsDir, id, frontmatter) {
  const file = join(learningsDir, 'patterns', `${id}.md`)
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, patternMarkdown({ id, ...frontmatter }))
  return file
}

export function makeTempSkillRoot() {
  const skillRoot = mkdtempSync(join(tmpdir(), 'fix-skill-root-'))
  const learningsDir = join(skillRoot, 'learnings')
  mkdirSync(join(learningsDir, 'patterns', 'unsorted'), { recursive: true })
  mkdirSync(join(learningsDir, 'cases'), { recursive: true })
  writeFileSync(join(learningsDir, 'config.json'), JSON.stringify(DEFAULT_CONFIG))
  for (const dir of ['bin', 'lib', 'references']) {
    symlinkSync(join(REAL_SKILL_ROOT, dir), join(skillRoot, dir))
  }
  return { skillRoot, learningsDir }
}
