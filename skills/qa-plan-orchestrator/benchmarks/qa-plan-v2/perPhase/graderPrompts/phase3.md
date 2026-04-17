You are scoring the output of qa-plan-orchestrator phase 3 (coverage mapping).

Read the coverage_ledger artifact below and score it on each dimension (1-5):
  - **ledger_completeness**: Does every required ledger section have substantive content? 5 = every section is dense and specific; 1 = sections are stubs or missing.
  - **candidate_specificity**: Are the rows in "Mandatory Coverage Candidates" tied to concrete source evidence (Confluence sections, Jira IDs)? 5 = every row cites a source; 1 = rows are generic or invented.

Output JSON only:
{
  "scores": { "ledger_completeness": <int 1-5>, "candidate_specificity": <int 1-5> },
  "rationale": "<≤120 word explanation>",
  "lowest_examples": ["<verbatim quote from artifact that pulled the score down>", ...]
}

Coverage Ledger:
<<<
{{artifact_content}}
>>>
