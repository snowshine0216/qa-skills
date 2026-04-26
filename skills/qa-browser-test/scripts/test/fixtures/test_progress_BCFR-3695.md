# Test Progress — BCFR-3695

## Status Summary
- Total: 54
- Completed: 0
- Failed: 0
- Blocked: 34
- Pending: 20

## Environment Pool

| Role | URL slots | User slots |
| --- | --- | --- |
| library | default | admin |
| webstation | default | admin |
| bi_web | default | admin |

*Slot values live in `environment.json`. Scenarios reference them below via `{role.slot.url}` / `{role.slot.user}`.*

## Prerequisites (from objects_to_create.json)

### Standalone Files
(none)

### Strategy Objects
| Name | Type | Env | Created |
| --- | --- | --- | --- |
| QA-PromptN-FivePrompt-Dashboard | dashboard | (pending) | ⏳ |
| QA-PromptN-ThreePrompt-Dashboard | dashboard | (pending) | ⏳ |
| QA-PromptN-NoPrompt-Dashboard | dashboard | (pending) | ⏳ |
| QA-PromptN-PdfExport-Dashboard | dashboard | (pending) | ⏳ |
| QA-PromptN-Subscription-Dashboard | dashboard | (pending) | ⏳ |
| QA-PromptN-RequiredPrompt-Dashboard | dashboard | (pending) | ⏳ |
| QA-PromptN-RequiredMinConstraint-Dashboard | dashboard | (pending) | ⏳ |
| QA-PromptN-Import-Dashboard | dashboard | (pending) | ⏳ |
| QA-PromptN-FullAccess-User | user | (pending) | ⏳ |
| QA-PromptN-EvenAccess-User | user | (pending) | ⏳ |
| QA-PromptN-NoPrompt2-RestrictedUser | user | (pending) | ⏳ |
| QA-PromptN-NoPrompts1And3-RestrictedUser | user | (pending) | ⏳ |
| QA-PromptN-NoRequiredPrompt-RestrictedUser | user | (pending) | ⏳ |

## Scenarios

### scenario-01 — Feature Link: BCFR-3695 (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — reference/note item (Jira link).

### scenario-02 — Design Doc: BCFR-3496 Stable Prompt Name (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — reference/note item (Confluence design doc link).

### scenario-03 — Other Information: BCFR-4698 (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — reference/note item (related Jira link).

### scenario-04 — PR Info: server/pull/11679 (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — reference/note item (GitHub PR link).

### scenario-05 — Team Test Plan: BCFR-4693 (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — reference/note item (team test plan Jira link).

### scenario-06 — Feature Flag Change Note (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — note: new internal feature flag `StablePromptN`.

### scenario-07 — ACL Requirements Note (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — note: Use&Browse ACL required for prompt to appear; without ACL execution still succeeds.

### scenario-08 — Existing PromptN Note (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — no steps provided.

### scenario-09 — System Prompt Note (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — system prompts will be skipped.

### scenario-10 — Required Prompt in Auth Mode Note (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — open question: how to handle empty required prompt in Auth Mode.

### scenario-11 — {Prompt Details} Note (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — note: {Prompt Details} will not be impacted by this feature.

### scenario-12 — {&PromptN&} Note (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — no steps provided for this token syntax.

### scenario-13 — Whether to Use Prompt [F] Note (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — note items: Export Header/Footer, Embed TOC, Text Field, No Data Execute Info.

### scenario-14 — Export Notes (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — export filename and library consumption notes; see executable export scenarios (scenario-38, scenario-45).

### scenario-15 — Performance Question Note (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — confirmed no performance concern per team.

### scenario-16 — {PromptDetails} Accuracy Note (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — can compare {PromptDetails} to verify answer accuracy.

### scenario-17 — Deny/Grant ACL Note (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — note: deny/grant both Use/Browse for the prompt during E2E testing.

### scenario-18 — E2E: Full-Access User Sees All Prompt Answers (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (enable feature flag)
- library.default + library.admin    (sign in as full-access user, run dashboard)

**Steps:**
1. [ ] Navigate to {webstation.default.url} and sign in as {webstation.admin.user}.
2. [ ] In the administration console, locate the `StablePromptN` deployment flag and enable it. Save changes.
3. [ ] Open a new browser session and navigate to {library.default.url}. Sign in as `QA-PromptN-FullAccess-User`.
4. [ ] Navigate to and open `QA-PromptN-FivePrompt-Dashboard`.
5. [ ] On the answer prompt page, provide unique identifiable answers for all five prompts (e.g., "Answer1", "Answer2", "Answer3", "Answer4", "Answer5").
6. [ ] Run the dashboard.
7. [ ] Verify that each of the five prompt auto-text tokens in the dashboard resolves to the corresponding answer (token 1 = "Answer1", token 2 = "Answer2", etc.).

**Expected:** All five prompt auto-text tokens resolve to their respective answers.
**Notes:** (populated during execution)

### scenario-19 — E2E: Even-Numbered Prompt Access Only (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (enable feature flag)
- library.default + library.admin    (sign in as even-access user, run dashboard)

**Steps:**
1. [ ] Navigate to {webstation.default.url} and sign in as {webstation.admin.user}. Verify the `StablePromptN` flag is enabled.
2. [ ] Open a new browser session and navigate to {library.default.url}. Sign in as `QA-PromptN-EvenAccess-User`.
3. [ ] Open `QA-PromptN-FivePrompt-Dashboard`.
4. [ ] On the answer prompt page, answer prompts 2 and 4 (the accessible ones).
5. [ ] Run the dashboard.
6. [ ] Verify that tokens 1, 3, and 5 are empty strings.
7. [ ] Verify that tokens 2 and 4 show the correct answers provided.

**Expected:** Tokens 1, 3, 5 = empty; tokens 2 and 4 = correct answers.
**Notes:** (populated during execution)

### scenario-20 — E2E: Administrator Sees Full Results (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (enable feature flag)
- library.default + library.admin    (sign in as admin, run dashboard)

**Steps:**
1. [ ] Navigate to {webstation.default.url} and sign in as {webstation.admin.user}. Verify the `StablePromptN` flag is enabled.
2. [ ] In a new browser session, navigate to {library.default.url}. Sign in as {library.admin.user} (administrator with unrestricted access).
3. [ ] Open `QA-PromptN-FivePrompt-Dashboard`.
4. [ ] Answer all prompts with distinct values and run the dashboard.
5. [ ] Verify that all prompt auto-text tokens resolve to the correct absolute prompt answers.

**Expected:** All tokens resolve to the correct absolute prompt answers for the admin user.
**Notes:** (populated during execution)

### scenario-21 — Feature Flag: Default OFF, Persistence, and Legacy Restore (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (verify flag default, enable/disable, configure)
- library.default + library.admin    (run dashboards as restricted user)

**Steps:**
1. [ ] Navigate to {webstation.default.url} and sign in as {webstation.admin.user}.
2. [ ] In the administration console, navigate to the environment-level deployment flag settings.
3. [ ] Confirm the `StablePromptN` flag is set to disabled (OFF) by default — take a screenshot.
4. [ ] Enable the `StablePromptN` flag and save. Restart the MicroStrategy server (if applicable via admin console).
5. [ ] After restart, navigate to {webstation.default.url} and sign in as {webstation.admin.user}. Verify the flag is still enabled — take a screenshot.
6. [ ] In a library session at {library.default.url}, sign in as `QA-PromptN-NoPrompt2-RestrictedUser`.
7. [ ] Open `QA-PromptN-ThreePrompt-Dashboard`, answer accessible prompts (1 and 3), and run. Note all token values.
8. [ ] Go back to {webstation.default.url}, disable the `StablePromptN` flag, save.
9. [ ] Re-run the same `QA-PromptN-ThreePrompt-Dashboard` as `QA-PromptN-NoPrompt2-RestrictedUser`.
10. [ ] Verify the prompt auto-text tokens now resolve using legacy positional order (token 2 = third prompt answer; token 3 = empty).

**Expected:** (a) Flag OFF by default. (b) Flag persists after restart. (c) Disabling flag restores legacy positional resolution.
**Notes:** (populated during execution)

### scenario-22 — Feature Flag ON: Absolute Index + No-Prompt Dashboard (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (enable feature flag)
- library.default + library.admin    (run dashboards)

**Steps:**
1. [ ] Navigate to {webstation.default.url} and sign in as {webstation.admin.user}. Enable the `StablePromptN` flag and save.
2. [ ] In a library session at {library.default.url}, sign in as `QA-PromptN-FullAccess-User`.
3. [ ] Open `QA-PromptN-FivePrompt-Dashboard`. Answer all prompts with unique values and run.
4. [ ] Verify each prompt auto-text token resolves to the answer at the same absolute position.
5. [ ] Navigate to and open `QA-PromptN-NoPrompt-Dashboard`. Run it.
6. [ ] Verify the dashboard renders without error and that no prompt auto-text tokens are present (or they resolve to empty).

**Expected:** Absolute index resolution works; no-prompt dashboard renders cleanly.
**Notes:** (populated during execution)

### scenario-23 — IServer Restart Not Required Note (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — informational note: IServer restart is not required to enable the flag.

### scenario-24 — Full-Access Absolute Index + Panel Title Resolution (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (enable feature flag)
- library.default + library.admin    (run dashboard as full-access user)

**Steps:**
1. [ ] Navigate to {webstation.default.url} and sign in as {webstation.admin.user}. Verify `StablePromptN` flag is enabled.
2. [ ] At {library.default.url}, sign in as `QA-PromptN-FullAccess-User`.
3. [ ] Open `QA-PromptN-FivePrompt-Dashboard`. Answer each prompt with a unique identifiable value (e.g., "Alpha", "Beta", "Gamma", "Delta", "Epsilon"). Run the dashboard.
4. [ ] Verify token 1 = "Alpha", token 2 = "Beta", ..., token 5 = "Epsilon".
5. [ ] Locate a panel whose title contains a prompt auto-text token.
6. [ ] Verify the panel title displays the resolved prompt answer, not the raw token text (e.g., `{&Prompt1&}` is shown as "Alpha").

**Expected:** Each token matches its absolute prompt answer; panel title resolves correctly.
**Notes:** (populated during execution)

### scenario-25 — Restricted User Absolute Index + Required Prompts + Legacy Fallback (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (enable/disable flag)
- library.default + library.admin    (run dashboards as various restricted users)

**Steps:**
1. [ ] At {webstation.default.url}, sign in as {webstation.admin.user} and ensure `StablePromptN` flag is ON.
2. [ ] At {library.default.url}, sign in as `QA-PromptN-NoPrompt2-RestrictedUser`. Open `QA-PromptN-ThreePrompt-Dashboard`.
3. [ ] On the answer prompt page, confirm prompt 2 is NOT shown. Answer prompts 1 and 3. Run.
4. [ ] Verify: token 1 = answer 1; token 2 = empty string; token 3 = answer 3.
5. [ ] Sign out. Sign in as `QA-PromptN-NoPrompts1And3-RestrictedUser`. Open `QA-PromptN-ThreePrompt-Dashboard`.
6. [ ] Verify prompts 1 and 3 are not shown on prompt page. Answer prompt 2. Run.
7. [ ] Verify: token 1 = empty; token 2 = answer 2; token 3 = empty.
8. [ ] Sign out. Sign in as `QA-PromptN-NoRequiredPrompt-RestrictedUser`. Attempt to open `QA-PromptN-RequiredPrompt-Dashboard`.
9. [ ] Verify the server returns an error indicating the required prompt cannot be answered; dashboard does not render.
10. [ ] Sign in as `QA-PromptN-NoPrompt2-RestrictedUser`. Open a dashboard with a non-required inaccessible prompt. Answer accessible prompts, run.
11. [ ] Verify the dashboard renders successfully (non-required inaccessible prompt silently closed).
12. [ ] At {webstation.default.url}, disable the `StablePromptN` flag.
13. [ ] As `QA-PromptN-NoPrompt2-RestrictedUser`, run `QA-PromptN-ThreePrompt-Dashboard` again.
14. [ ] Verify legacy positional behavior: token 2 = third prompt's answer; token 3 = empty.

**Expected:** Correct absolute index behavior for restricted users; required-prompt error; legacy fallback on flag OFF.
**Notes:** (populated during execution)

### scenario-26 — No ACL Prompts Still Execute Note (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — exploratory note: users without use/browse ACL cannot see prompts but execution still succeeds.

### scenario-27 — Prompt Types Coverage Note (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — note: P1 scenarios cover all prompt types; some will be selected for verification.

### scenario-28 — Simple Prompt Types (Object, AE, Value) (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (ensure flag is ON)
- library.default + library.admin    (run dashboard as full-access user)

**Steps:**
1. [ ] At {webstation.default.url}, sign in as {webstation.admin.user} and verify `StablePromptN` flag is ON.
2. [ ] At {library.default.url}, sign in as `QA-PromptN-FullAccess-User`.
3. [ ] Open `QA-PromptN-FivePrompt-Dashboard` (which contains Object Prompt, AE Prompt, and Value prompt types).
4. [ ] Answer the Object Prompt with a valid object selection. Answer the AE Prompt with a valid attribute element. Answer the Value Prompt with a text/numeric value.
5. [ ] Run the dashboard.
6. [ ] Verify each prompt auto-text token resolves to the respective prompt answer correctly, regardless of prompt type.

**Expected:** Object, AE, and Value prompt tokens all resolve correctly under absolute index mode.
**Notes:** (populated during execution)

### scenario-29 — Prompt in Prompt (Nested + Object in Prompt) (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (ensure flag is ON)
- library.default + library.admin    (run dashboard with nested prompts)

**Steps:**
1. [ ] At {webstation.default.url}, sign in as {webstation.admin.user} and verify `StablePromptN` flag is ON.
2. [ ] At {library.default.url}, sign in as `QA-PromptN-FullAccess-User`.
3. [ ] Open `QA-PromptN-FivePrompt-Dashboard` (which contains nested prompts: Filter-in-Filter and Object Prompt-in-Prompt).
4. [ ] On the answer prompt page, answer the outer prompt, then answer the inner nested prompt as it appears.
5. [ ] Run the dashboard.
6. [ ] Verify that the nested prompt auto-text tokens resolve correctly (both first-level and second-level prompt tokens display correct answers).

**Expected:** Nested prompt tokens (filter-in-filter, object-in-prompt) resolve correctly.
**Notes:** (populated during execution)

### scenario-30 — N Status: 1st Level, 2nd Level, N Not Exist (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (ensure flag is ON)
- library.default + library.admin    (run dashboard, inspect {&PromptN&} tokens)

**Steps:**
1. [ ] At {webstation.default.url}, sign in as {webstation.admin.user} and verify `StablePromptN` flag is ON.
2. [ ] At {library.default.url}, sign in as `QA-PromptN-FullAccess-User`.
3. [ ] Open `QA-PromptN-FivePrompt-Dashboard`. Answer all prompts. Run the dashboard.
4. [ ] Locate a panel containing `{&Prompt1&}` token (first-level prompt). Verify it resolves to the first prompt's answer.
5. [ ] Locate a panel containing a second-level nested prompt N token. Verify it resolves correctly.
6. [ ] Locate a panel containing `{&Prompt99&}` or a non-existent N token. Verify it resolves to empty string or displays gracefully (no error).

**Expected:** N in 1st level resolves; N in 2nd level resolves; non-existent N resolves to empty/no error.
**Notes:** (populated during execution)

### scenario-31 — Reprompt Re-Executes with Absolute Index (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (ensure flag is ON)
- library.default + library.admin    (run as restricted user, reprompt)

**Steps:**
1. [ ] At {webstation.default.url}, sign in as {webstation.admin.user} and verify `StablePromptN` flag is ON.
2. [ ] At {library.default.url}, sign in as `QA-PromptN-NoPrompt2-RestrictedUser`.
3. [ ] Open `QA-PromptN-ThreePrompt-Dashboard`. Answer prompts 1 and 3. Run.
4. [ ] Note token values: token 1 = answer 1; token 2 = empty; token 3 = answer 3.
5. [ ] Click the Reprompt button.
6. [ ] On the reprompt page, modify the answer for prompt 3 (e.g., change it to "UpdatedAnswer3").
7. [ ] Apply and re-run the dashboard.
8. [ ] Verify: token 2 remains empty; token 3 shows "UpdatedAnswer3".

**Expected:** Reprompt preserves absolute index behavior; token 2 still empty after reprompt.
**Notes:** (populated during execution)

### scenario-32 — Cancel During Reprompt Reverts State (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (ensure flag is ON)
- library.default + library.admin    (run as full-access user, reprompt, cancel)

**Steps:**
1. [ ] At {webstation.default.url}, sign in as {webstation.admin.user} and verify `StablePromptN` flag is ON.
2. [ ] At {library.default.url}, sign in as `QA-PromptN-FullAccess-User`.
3. [ ] Open `QA-PromptN-FivePrompt-Dashboard`, answer all prompts, run. Note all token values (e.g., tokens 1-5).
4. [ ] Click the Reprompt button.
5. [ ] On the reprompt page, change the answer for prompt 2.
6. [ ] Click Cancel (do not apply).
7. [ ] Verify that the dashboard still shows the original token values — no change from before reprompt.

**Expected:** Cancelling reprompt reverts to the previously rendered state.
**Notes:** (populated during execution)

### scenario-33 — Apply After Clearing Answer Produces Empty Token (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (ensure flag is ON)
- library.default + library.admin    (run as full-access user, reprompt, clear answer)

**Steps:**
1. [ ] At {webstation.default.url}, sign in as {webstation.admin.user} and verify `StablePromptN` flag is ON.
2. [ ] At {library.default.url}, sign in as `QA-PromptN-FullAccess-User`.
3. [ ] Open `QA-PromptN-FivePrompt-Dashboard`, answer all prompts (including prompt 2), run. Note token 2's value.
4. [ ] Click Reprompt. On the reprompt page, clear/remove the answer for prompt 2.
5. [ ] Apply and re-run.
6. [ ] Verify that token 2 is now empty (cleared answer produces empty token).

**Expected:** Cleared answer produces empty token 2 after apply.
**Notes:** (populated during execution)

### scenario-34 — Reprompt in Edit Mode — No Blank Page (Regression BCDA-9055) (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (ensure flag is ON)
- library.default + library.admin    (open dashboard in edit mode, reprompt)

**Steps:**
1. [ ] At {webstation.default.url}, sign in as {webstation.admin.user} and verify `StablePromptN` flag is ON.
2. [ ] At {library.default.url}, sign in as `QA-PromptN-FullAccess-User`.
3. [ ] Open `QA-PromptN-FivePrompt-Dashboard` in edit mode (click Edit button in Library).
4. [ ] While in edit mode, click the Reprompt button.
5. [ ] Update the answers for one or more prompts and click Apply.
6. [ ] Verify the dashboard renders the updated view without producing a blank page.
7. [ ] Take a screenshot to confirm the rendered state.

**Expected:** Reprompting during edit mode renders correctly without blank page (regression guard).
**Notes:** (populated during execution)

### scenario-35 — Out of Scope: Cache Key Correctness (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — explicitly marked "Out of Scope" in the QA plan. Cache correctness scenarios are excluded from this test run.

### scenario-36 — Dashboard Macro Locations: Load on Demand + Export (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — reference note on macro locations (hidden panels/pages, export pipeline). See scenario-38 for executable export scenarios.

### scenario-37 — Document Macro Location (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — no steps provided for Document surface macro location.

### scenario-38 — Subscription Pipeline: User Runtime + Prompt Access (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (ensure flag is ON, trigger subscription)
- library.default + library.admin    (set up subscription, verify email delivery)

**Steps:**
1. [ ] At {webstation.default.url}, sign in as {webstation.admin.user} and verify `StablePromptN` flag is ON.
2. [ ] At {library.default.url}, sign in as {library.admin.user}.
3. [ ] Open `QA-PromptN-Subscription-Dashboard`. Create a subscription with a prompt auto-text token in the email subject. Set recipient as `QA-PromptN-NoPrompt2-RestrictedUser`.
4. [ ] Trigger the subscription run (e.g., via the subscription manager or by scheduling for immediate delivery).
5. [ ] Verify the delivered email subject shows correct resolved values for accessible tokens; token 2 is empty.
6. [ ] Create another subscription with a prompt auto-text token in the email body content. Trigger for a restricted user.
7. [ ] Verify the email body correctly shows empty string for inaccessible prompt tokens; no server error.
8. [ ] Set up a multi-content subscription referencing prompt answer macros. Trigger it.
9. [ ] Verify each content section resolves prompt macros independently and correctly; no macro resolution failures.
10. [ ] Create a subscription owned by {library.admin.user} (full-access), delivering to `QA-PromptN-NoPrompt2-RestrictedUser`.
11. [ ] Verify the restricted user receives the email with prompt answers as defined by the owner's access (existing accepted behavior).

**Expected:** Subscription emails resolve prompt tokens per absolute index and per user runtime.
**Notes:** (populated during execution)

### scenario-39 — Contextual Link: Prompt to Prompt (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable in this run — contextual link prompt-to-prompt scenarios (hidden-to-nonhidden, hidden-to-hidden, nonhidden-to-hidden) have no concrete steps defined.

### scenario-40 — Contextual Link: Selector and Hidden Prompt (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — note: hidden prompts will NOT be passed into selector contextual links.

### scenario-41 — Bypass Required Prompt: No Server Error (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (ensure flag is ON)
- library.default + library.admin    (sign in as restricted user, open required-prompt dashboard)

**Steps:**
1. [ ] At {webstation.default.url}, sign in as {webstation.admin.user} and verify `StablePromptN` flag is ON.
2. [ ] At {library.default.url}, sign in as `QA-PromptN-NoRequiredPrompt-RestrictedUser`.
3. [ ] Open `QA-PromptN-RequiredPrompt-Dashboard`.
4. [ ] On the answer prompt page, enable the "Bypass required prompt" option.
5. [ ] Leave the required prompt unanswered.
6. [ ] Run the dashboard.
7. [ ] Verify the dashboard runs without a server error.
8. [ ] Verify the token for the bypassed required prompt resolves to empty string.

**Expected:** Dashboard runs without error; bypassed required prompt token = empty string.
**Notes:** (populated during execution)

### scenario-42 — Bypass Toggle + Min-Value Validation Consistency (Regression BCDA-9051) (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (ensure flag is ON)
- library.default + library.admin    (open min-constraint required-prompt dashboard)

**Steps:**
1. [ ] At {webstation.default.url}, sign in as {webstation.admin.user} and verify `StablePromptN` flag is ON.
2. [ ] At {library.default.url}, sign in as `QA-PromptN-NoRequiredPrompt-RestrictedUser`.
3. [ ] Open `QA-PromptN-RequiredMinConstraint-Dashboard`.
4. [ ] Enable the "Bypass required prompt" toggle on the answer prompt page.
5. [ ] Attempt to answer with a value below the minimum constraint.
6. [ ] Run the dashboard.
7. [ ] Verify validation behavior is consistent: either bypass suppresses all validation, or validation applies uniformly — no contradictory behavior.

**Expected:** No inconsistency between bypass toggle and minimum-value validation (regression guard for BCDA-9051).
**Notes:** (populated during execution)

### scenario-43 — Cancel After Apply with Empty Answer — No Validation Error (Regression BCDA-9056) (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (ensure flag is ON)
- library.default + library.admin    (run, reprompt with empty answer, cancel)

**Steps:**
1. [ ] At {webstation.default.url}, sign in as {webstation.admin.user} and verify `StablePromptN` flag is ON.
2. [ ] At {library.default.url}, sign in as `QA-PromptN-NoRequiredPrompt-RestrictedUser`.
3. [ ] Open `QA-PromptN-RequiredPrompt-Dashboard`. Answer all accessible prompts and apply.
4. [ ] Click Reprompt. On the reprompt page, clear the answer for one prompt (leave it empty) and apply.
5. [ ] Click Reprompt again. On the reprompt page, click Cancel (do not change any answers).
6. [ ] Verify the dashboard renders without a validation error.

**Expected:** Cancelling reprompt after an empty-answer apply does not produce a validation error (regression guard for BCDA-9056).
**Notes:** (populated during execution)

### scenario-44 — Bypass Required Prompt During Import (Regression BCDA-9126) (P2)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (ensure flag is ON, perform import)
- library.default + library.admin    (export/import dashboard package)

**Steps:**
1. [ ] At {webstation.default.url}, sign in as {webstation.admin.user} and verify `StablePromptN` flag is ON.
2. [ ] At {library.default.url}, sign in as {library.admin.user}.
3. [ ] Export `QA-PromptN-Import-Dashboard` as an object package (via Library or Workstation Package Manager).
4. [ ] Navigate to the import function. Enable the "Bypass required prompt" toggle.
5. [ ] Submit the import with an empty answer for the required prompt.
6. [ ] Verify the import completes without a server error.
7. [ ] Open the newly imported dashboard and verify the required prompt token resolves to empty string.

**Expected:** Import with bypass and empty required prompt answer completes without error (regression guard for BCDA-9126).
**Notes:** (populated during execution)

### scenario-45 — Save-as-Static and Reset (Regression BCFR-4580) (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin    (ensure flag is ON)
- library.default + library.admin    (save as static, reset, edit)

**Steps:**
1. [ ] At {webstation.default.url}, sign in as {webstation.admin.user} and verify `StablePromptN` flag is ON.
2. [ ] At {library.default.url}, sign in as `QA-PromptN-FullAccess-User`.
3. [ ] Open `QA-PromptN-FivePrompt-Dashboard`. Answer all prompts. Run the dashboard.
4. [ ] Use the dashboard menu to "Save as Static."
5. [ ] Reset the static dashboard to its original (non-static) state.
6. [ ] Verify no server error is returned during the reset operation.
7. [ ] Open the static-saved version of the dashboard in edit mode (e.g., open via Library edit action).
8. [ ] Verify the dashboard opens in edit mode without error related to invalid prompt answers.

**Expected:** Save-as-static, reset, and edit all work without server errors (regression guard for BCFR-4580).
**Notes:** (populated during execution)

### scenario-46 — Compatibility: Old WS + New Library (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable in this run — requires a separate older Workstation build environment; no steps defined.

### scenario-47 — Compatibility: New WS + Old Library (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable in this run — requires a separate older Library build environment; no steps defined.

### scenario-48 — Platform Note: Not OS/Browser Specific (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — informational note: feature is not OS/browser specific.

### scenario-49 — Platform: Library Web (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — no specific steps defined; Library surface is covered by other scenarios.

### scenario-50 — Platform: BI Web (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — no specific steps defined for BI Web platform in this run; BI Web surface noted for future coverage.

### scenario-51 — Platform: Workstation New Editor (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — Workstation New Editor coverage requires a Workstation client; no browser-based steps defined.

### scenario-52 — Platform: Workstation Old Editor (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — Workstation Old Editor coverage requires a Workstation client; no browser-based steps defined.

### scenario-53 — iOS Mobile: Absolute Index Resolution + Reprompt (P1)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable via browser automation — iOS mobile requires a physical device or iOS simulator. Manual verification required. Key scenarios: full-access user sees all tokens; restricted user sees empty token 2; reprompt updates answered token, inaccessible tokens remain empty. Also see BCFR-4803 (iOS-specific: user sees all prompt answers even without use/browse ACL).

### scenario-54 — Platform: Android (P2)
**Status:** ⛔ Blocked
**Uses:** (none)
**Steps:** (none)
**Expected:** Reference only.
**Notes:** Not executable — no steps defined for Android platform; requires mobile device/emulator.

| 1 | https://strategyagile.atlassian.net/browse/BCFR-3695 | P2 | Done | BLOCKED |  |

### Test 1: https://strategyagile.atlassian.net/browse/BCFR-3695 (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 2 | https://microstrategy.atlassian.net/wiki/spaces/~tyin/pages/6123290625/BCFR-3496+Zebra+Need+Stable+Name+ID-Based+Prompt+Reference+instead+of+current+auto+text+macro+convention+that+is+using+a+number | P2 | Done | BLOCKED |  |

### Test 2: https://microstrategy.atlassian.net/wiki/spaces/~tyin/pages/6123290625/BCFR-3496+Zebra+Need+Stable+Name+ID-Based+Prompt+Reference+instead+of+current+auto+text+macro+convention+that+is+using+a+number (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 3 | https://strategyagile.atlassian.net/browse/BCFR-4698 | P2 | Done | BLOCKED |  |

### Test 3: https://strategyagile.atlassian.net/browse/BCFR-4698 (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 4 | https://github.com/mstr-kiai/server/pull/11679 | P2 | Done | BLOCKED |  |

### Test 4: https://github.com/mstr-kiai/server/pull/11679 (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 5 | https://strategyagile.atlassian.net/browse/BCFR-4693 | P2 | Done | BLOCKED |  |

### Test 5: https://strategyagile.atlassian.net/browse/BCFR-4693 (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 6 | Change | P2 | Done | BLOCKED |  |

### Test 6: Change (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 7 | ACL | P2 | Done | BLOCKED |  |

### Test 7: ACL (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 8 | Existing PromptN | P2 | Done | BLOCKED |  |

### Test 8: Existing PromptN (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 9 | System Prompt | P2 | Done | BLOCKED |  |

### Test 9: System Prompt (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 10 | Required Prompt | P2 | Done | BLOCKED |  |

### Test 10: Required Prompt (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 11 | {Prompt Details} | P2 | Done | BLOCKED |  |

### Test 11: {Prompt Details} (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 12 | {&PromptN&} | P2 | Done | BLOCKED |  |

### Test 12: {&PromptN&} (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 13 | Whether to use the Prompt [F] | P2 | Done | BLOCKED |  |

### Test 13: Whether to use the Prompt [F] (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 14 | Export | P2 | Done | BLOCKED |  |

### Test 14: Export (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 15 | Question | P2 | Done | BLOCKED |  |

### Test 15: Question (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 16 | Can compare with {PromptDetails} to check the answer accuracy | P2 | Done | BLOCKED |  |

### Test 16: Can compare with {PromptDetails} to check the answer accuracy (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 17 | Deny/Grant both Use/browse for the prompt | P2 | Done | BLOCKED |  |

### Test 17: Deny/Grant both Use/browse for the prompt (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 23 | Note | P2 | Done | BLOCKED |  |

### Test 23: Note (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 26 | All the prompts have no Access | P2 | Done | BLOCKED |  |

### Test 26: All the prompts have no Access (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 27 | Note | P2 | Done | BLOCKED |  |

### Test 27: Note (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 35 | Out of Scope [F] | P2 | Done | BLOCKED |  |

### Test 35: Out of Scope [F] (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 36 | Dashboard | P2 | Done | BLOCKED |  |

### Test 36: Dashboard (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 37 | Document | P2 | Done | BLOCKED |  |

### Test 37: Document (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 39 | Prompt to Prompt [F] | P2 | Done | BLOCKED |  |

### Test 39: Prompt to Prompt [F] (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 40 | Selector to answer the prompt | P2 | Done | BLOCKED |  |

### Test 40: Selector to answer the prompt (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 46 | Old WS + New LIbrary | P2 | Done | BLOCKED |  |

### Test 46: Old WS + New LIbrary (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 47 | New WS.+ Old Library | P2 | Done | BLOCKED |  |

### Test 47: New WS.+ Old Library (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 48 | Not related to OS/Browser types | P2 | Done | BLOCKED |  |

### Test 48: Not related to OS/Browser types (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 49 | Library | P2 | Done | BLOCKED |  |

### Test 49: Library (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 50 | BI Web | P2 | Done | BLOCKED |  |

### Test 50: BI Web (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 51 | New Editor | P2 | Done | BLOCKED |  |

### Test 51: New Editor (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 52 | Old Editor | P2 | Done | BLOCKED |  |

### Test 52: Old Editor (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 53 | iOS | P2 | Done | BLOCKED |  |

### Test 53: iOS (P2)
**Status:** BLOCKED
**Result:** BLOCKED

| 54 | Android | P2 | Done | BLOCKED |  |

### Test 54: Android (P2)
**Status:** BLOCKED
**Result:** BLOCKED
