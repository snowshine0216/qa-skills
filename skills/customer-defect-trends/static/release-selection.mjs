export const selectedReleaseBundle = (ctx) => ({
  release: ctx.getState().featureRelease,
  bundleVersion: ctx.getProjection()?.bundleVersion ?? null,
})
