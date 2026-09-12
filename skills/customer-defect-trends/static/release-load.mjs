export const loadFeatureRelease = async (ctx, next, previous) => {
  const release = next.featureRelease
  ctx.setReleaseStatus?.({ kind: 'loading', release })
  try {
    const result = await ctx.loadRelease?.(release)
    if (result?.stale) return
    ctx.setState(next)
    ctx.paint()
    ctx.setReleaseStatus?.(null)
  } catch (error) {
    if (ctx.getReleaseStatus?.()?.release !== release) return
    ctx.setReleaseStatus?.({
      kind: 'error',
      release,
      message: `Could not load Feature release ${release}; keeping ${previous.featureRelease ?? 'the current release'}. ${error.message}`,
    })
  }
}
