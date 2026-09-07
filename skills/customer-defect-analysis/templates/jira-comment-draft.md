# Customer defect investigation

## Investigation result

<!-- State the evidence-backed investigation result. The first paragraph or **Result:** line must say proven regression, suspected regression, or not a proven regression. -->

### Environment and fixture

<!-- One labeled block per used login. In-house first; Ticket env only when used.
**In-house:** `<library-url>`
- Project: <project>
- User: `<user>`
- Password: `<password from the ticket or QA_LIBRARY_* / QA_BI_*>`
**Ticket env:** `<ticket-library-url>`
- Project: <project>
- User: `<user>`
- Password: `<password from the ticket>`
Do not invent passwords. -->

### Detailed reproduction steps

<!-- Number the confirmed in-house steps, including the failing action and positive control. -->

### Actual result

<!-- Describe the observed result and cite the supporting artifact. -->

### Expected result

<!-- Describe the supported expected behavior and cite its contract evidence. -->

### Network findings

<!-- Summarize redacted, action-correlated network evidence, or state that none was captured. -->

### Discriminating control

<!-- Name the control that distinguishes the failing path from a passing path. -->

<!-- Optional: ### Related observation — lock.secondary only; must not replace the Result. -->

### Code-path findings

<!-- Project analysis/smoking-gun.json with renderCodePathFindings. Do not edit this section independently. -->

### Deployment lineage

<!-- Project analysis/deployment-lineage.json with renderDeploymentLineage. Do not edit this section independently. -->

### Regression assessment

<!-- Project ledger axes as `scopeDomain`: `...`, `changeStatus`: `...`, `causalStatus`: `...`, and `failureLayer`: `...` when schemaVersion is 2. -->

### Regression coverage gap

<!-- Name the missing automated coverage, or state that none was identified. -->

### Recommended ownership

<!-- Name the evidence-backed recommended team, confidence, current Jira assignee, less appropriate alternatives, and next lookup when unknown. -->

### Recommended next engineering checks

<!-- List the next discriminating engineering checks. -->

# Artifact-only variant

## Investigation result

<!-- State the evidence-backed artifact analysis result. The first paragraph or **Result:** line must say proven regression, suspected regression, or not a proven regression. -->

### Environment and fixture

<!-- List reviewed artifacts and relevant ticket environment details. Do not include credentials. -->

### In-house reproduction decision

<!-- State that in-house reproduction was skipped, why it was skipped, and the next artifact needed if applicable. -->

### Actual result

<!-- Describe the observed result from the reviewed evidence. -->

### Expected result

<!-- Describe the supported expected behavior and cite its contract evidence. -->

### Network findings

<!-- Summarize available network evidence, or state that none was captured. -->

### Discriminating control

<!-- Name the control that distinguishes the failing path, or state that none was available. -->

<!-- Optional: ### Related observation — lock.secondary only; must not replace the Result. -->

### Code-path findings

<!-- Optional. Artifact-only mode does not require analysis/smoking-gun.json. Keep this concise. -->

### Deployment lineage

<!-- Optional. Artifact-only mode does not require analysis/deployment-lineage.json. Record verified deployment or version lineage, or state that it is unavailable. -->

### Regression assessment

<!-- Project ledger axes as `scopeDomain`: `...`, `changeStatus`: `...`, `causalStatus`: `...`, and `failureLayer`: `...` when schemaVersion is 2. -->

### Regression coverage gap

<!-- Name the missing automated coverage, or state that none was identified. -->

### Recommended ownership

<!-- Name the evidence-backed recommended team, confidence, current Jira assignee, less appropriate alternatives, and next lookup when unknown. -->

### Recommended next engineering checks

<!-- List the next artifact, owner, or discriminating engineering checks. -->
