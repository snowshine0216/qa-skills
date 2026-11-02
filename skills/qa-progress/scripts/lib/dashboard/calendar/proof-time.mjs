import { authoritativeInstant } from '../../../../../../lib/time/instant.mjs'
export { authoritativeInstant }

export const authoritativeObservation = claim =>
  authoritativeInstant(claim?.observedAt, claim?.observedPrecision)
