const normalizedBox = value => Object.freeze({
  left: Number(value.left),
  top: Number(value.top),
  right: Number(value.right),
  bottom: Number(value.bottom),
})

const containmentViolation = (container, [item, value], tolerance) => {
  const box = normalizedBox(value)
  const overflow = Object.freeze({
    left: Math.max(0, container.left - box.left),
    top: Math.max(0, container.top - box.top),
    right: Math.max(0, box.right - container.right),
    bottom: Math.max(0, box.bottom - container.bottom),
  })
  return Object.values(overflow).some(amount => amount > tolerance)
    ? Object.freeze({ type: 'containment', item, overflow })
    : null
}

const collisionViolation = (items, pair, tolerance) => {
  const [firstName, secondName] = pair
  const first = normalizedBox(items[firstName])
  const second = normalizedBox(items[secondName])
  const overlap = Object.freeze({
    width: Math.min(first.right, second.right) - Math.max(first.left, second.left),
    height: Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top),
  })
  return overlap.width > tolerance && overlap.height > tolerance
    ? Object.freeze({ type: 'collision', items: Object.freeze([...pair]), overlap })
    : null
}

export const isInventoryPathLayoutValid = (path, tolerance = 1) => {
  const fits = path.scrollWidth <= path.clientWidth + tolerance
  const visiblyWraps = path.overflowX === 'visible' && path.textOverflow !== 'ellipsis'
    && path.whiteSpace !== 'nowrap' && path.overflowWrap !== 'normal' && path.lineCount > 1
  return path.overflowX === 'visible' && path.textOverflow !== 'ellipsis' && (fits || visiblyWraps)
}

export const validateDisjointLayout = ({ container, items, disjointPairs, tolerance = 0 }) => {
  const boundary = normalizedBox(container)
  const containment = Object.entries(items).map(entry => containmentViolation(boundary, entry, tolerance))
  const collisions = disjointPairs.map(pair => collisionViolation(items, pair, tolerance))
  const violations = Object.freeze([...containment, ...collisions].filter(Boolean))
  return Object.freeze({ valid: violations.length === 0, violations })
}
