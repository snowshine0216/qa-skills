import { FEATURE_SETUP_ACTION } from './feature-execution/capability.mjs'

// Pure: what `serve` should tell the operator about providers the live capability set lacks.
export const serveWarnings = sync => [
  ...(sync?.feature ? [] : [`Feature evidence unavailable: QA_PLANS_ROOT is unset. ${FEATURE_SETUP_ACTION}`]),
]
