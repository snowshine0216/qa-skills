// The v2 contract is intentionally staged. It validates documents supplied by
// external authorities; it never builds dispatch, result, or stream evidence.
export { V2_FILES, validAuthority, validDispatch, validJoin, validManifest, validResult, validResume, validSanitization } from './publication.mjs'
export { validFinalV2Package } from './staged.mjs'
