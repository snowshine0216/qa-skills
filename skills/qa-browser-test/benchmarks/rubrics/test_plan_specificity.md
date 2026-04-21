You are scoring the output of qa-browser-test stage 4 (test plan creation).

Read the test_progress.md below and score it on each dimension (1-5):
  - **step_specificity**: Does each test step identify a concrete UI action and expected observable state? 5 = every step is executable as written; 1 = steps are vague ("verify behavior").
  - **coverage_completeness**: Does the plan cover the full scenario described in the QA plan? 5 = all acceptance criteria mapped to steps; 1 = major scenarios missing.

Output JSON only:
{
  "scores": { "step_specificity": <int 1-5>, "coverage_completeness": <int 1-5> },
  "rationale": "<≤120 word explanation>",
  "lowest_examples": ["<verbatim quote from artifact that pulled the score down>", ...]
}

test_progress.md:
<<<
{{artifact_content}}
>>>
