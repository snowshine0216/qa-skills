const isTerminalBullet = (bullet, nextBullet) => !nextBullet || nextBullet.indent <= bullet.indent

const foldBulletIntoLeaves = ({ ancestors, leaves }, bullet, index, bullets) => {
  const openAncestors = ancestors.filter((ancestor) => ancestor.indent < bullet.indent)
  const parentPath = openAncestors.at(-1)?.path || []
  const path = [...parentPath, bullet.text]
  return {
    ancestors: [...openAncestors, { indent: bullet.indent, path }],
    leaves: isTerminalBullet(bullet, bullets[index + 1]) ? [...leaves, path.join(' > ')] : leaves,
  }
}

export function parseXmindLeaves(xmindMarkText) {
  const bullets = String(xmindMarkText || '').split('\n')
    .map((line) => line.match(/^(\s*)-\s+(.+)$/))
    .filter(Boolean)
    .map((match) => ({ indent: match[1].length, text: match[2].trim() }))
  return bullets.reduce(
    (state, bullet, index) => foldBulletIntoLeaves(state, bullet, index, bullets),
    { ancestors: [], leaves: [] },
  ).leaves
}
