# QA skill router tasks

- [x] **1. Probe host behavior** · In a temporary checkout, compare explicit router invocation, direct natural-language requests, questions, quoted phrases, and direct child invocation. Record version, deduplication, child marker, and argument fidelity on all three hosts. For Copilot CLI, start with `copilot skill list --json` and an interactive smoke.
- [x] **2. Register the router and all route matches** · Depends on 1. Add the canonical skill and both discovery links. Verify `bin/qa-skills list`, link policy, and prompt examples against the [routing guide](../ROUTES.md), including the difference between automation review, named-job repair, and authoring.
- [x] **3. Route planning** · Depends on 2. Verify both QA-plan phrases, feature resolution, saved-work handling, and the skeleton owner gate.
- [x] **4. Route test execution** · Depends on 2. Verify approved and unapproved plans, explicit run IDs, and an ambiguous “run the tests” request.
- [x] **5. Route exploration** · Depends on 3–4. Verify a supplied run or report resolves, ambiguity prompts for a target, and the route begins with the existing dry run.
- [x] **6. Route summaries** · Depends on 3–4. Verify the canonical plan override, Confluence target prerequisite, and the mandatory approval before publication.
- [x] **7. Route one customer issue** · Depends on 2. Verify a single-ticket request reaches intake, a customer backlog request points to triage, and posting remains gated.
- [x] **8. Route scorecard operations** · Depends on 2. Verify `serve` stays on loopback for start/open, `status` uses the supplied filters, and refresh selects `collect`.
- [x] **9. Route new WDIO automation** · Depends on 2. Verify a feature and source plan or run resolve, the verbatim request survives, and coding waits for the approved contract. Verify a red Jenkins view points to review and a named-job fix points to the web-dossier invocation.
- [x] **10. Verify and document** · Depends on 3–9. Completed 45 CLI scenarios, recorded supported behavior in `README.md` and `CHANGELOG.md`, and passed all three `npm test` gates.

Host matrices, code and workflow tests: [verification record](../VERIFICATION.md).
