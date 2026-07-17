// The ordered scenario list (plan Item 6.3): exactly nineteen, in the exact
// numbering the plan gives. Do not renumber, reorder, or drop any. Scenario
// 20 (Task 5, docs/2026-07-17-capability-evidence-acquisition/plan.md) is
// appended after the original nineteen — the same "do not renumber/reorder"
// rule applies to it going forward. Scenario 21 (Task 7, same plan) is
// appended after scenario 20, same rule.
import * as s01 from './scenario01_mapped_parity_port.mjs'
import * as s02 from './scenario02_unmapped_draft_adoption.mjs'
import * as s03 from './scenario03_enhancement_mapped_required.mjs'
import * as s04 from './scenario04_enhancement_not_applicable.mjs'
import * as s05 from './scenario05_net_new_not_applicable.mjs'
import * as s06 from './scenario06_correction_stale_map_gap2.mjs'
import * as s07 from './scenario07_malformed_required_article.mjs'
import * as s08 from './scenario08_draft_manifest_validation_fail.mjs'
import * as s09 from './scenario09_refine_no_complete_decision.mjs'
import * as s10 from './scenario10_refine_mapped_required.mjs'
import * as s11 from './scenario11_refine_not_applicable.mjs'
import * as s12 from './scenario12_invalid_token_fresh_and_refine.mjs'
import * as s13 from './scenario13_persisted_draft_same_run.mjs'
import * as s14 from './scenario14_refine_reference_correction_a_to_b.mjs'
import * as s15 from './scenario15_required_correction_null_reference_halt.mjs'
import * as s16 from './scenario16_enhancement_no_valid_token_fresh.mjs'
import * as s17 from './scenario17_refine_unchanged_undecided_exit5.mjs'
import * as s18 from './scenario18_refine_draft_promotion_demotion.mjs'
import * as s19 from './scenario19_historical_draft_article.mjs'
import * as s20 from './scenario20_capability_discovery_propose_confirm.mjs'
import * as s21 from './scenario21_capability_acquisition_path.mjs'

export const scenarios = [s01, s02, s03, s04, s05, s06, s07, s08, s09, s10, s11, s12, s13, s14, s15, s16, s17, s18, s19, s20, s21]
