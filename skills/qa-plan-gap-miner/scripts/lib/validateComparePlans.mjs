// Pure: validate plan-pair paths exist + warn on empty files. Mirrors validateInputs.mjs.
export function validateComparePlans(paths, fs) {
  if (!fs.existsSync(paths.planAPath)) {
    return { ok: false, error: `Error: plan A not found at ${paths.planAPath}` }
  }
  if (!fs.existsSync(paths.planBPath)) {
    return { ok: false, error: `Error: plan B not found at ${paths.planBPath}` }
  }
  const warnings = []
  for (const [label, p] of [['A', paths.planAPath], ['B', paths.planBPath]]) {
    try {
      if (fs.statSync(p).size === 0) warnings.push(`plan ${label} at ${p} is empty`)
    } catch (err) {
      warnings.push(`plan ${label} at ${p} stat failed: ${err.code || err.message}`)
    }
  }
  return { ok: true, warnings }
}
