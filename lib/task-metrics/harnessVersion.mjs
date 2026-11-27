// A skill's harness_version: its SKILL.md frontmatter `version:`. PURE.

/** SKILL.md text → its frontmatter `version:`, or 'unknown'. */
export const harnessVersionOf = (skillMd) => {
  const front = /^---\n([\s\S]*?)\n---/.exec(String(skillMd))?.[1] ?? ''
  return /^version:\s*(\S+)\s*$/m.exec(front)?.[1] ?? 'unknown'
}
