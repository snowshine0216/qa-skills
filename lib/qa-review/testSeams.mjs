// The automation-review test seams (F4/F5 security audit), pure: a seam variable is honoured only when
// AUTOMATION_REVIEW_TEST_SEAMS=1, which scheduled.sh sets only with --trigger terminal --test-seams (and clears
// otherwise), so a Grok fire or an inherited environment can never point a scheduled run at other profiles.
export const testSeamsOn = (env) => env?.AUTOMATION_REVIEW_TEST_SEAMS === '1';

/** The profiles folder: AUTOMATION_REVIEW_TEST_PROFILES_DIR under the seams flag, else the committed one. */
export const profilesDirOf = (env, committedDir) =>
  (testSeamsOn(env) && env.AUTOMATION_REVIEW_TEST_PROFILES_DIR) || committedDir;
