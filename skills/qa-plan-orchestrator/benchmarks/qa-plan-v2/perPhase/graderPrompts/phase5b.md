You are scoring the output of qa-plan-orchestrator phase 5b (checkpoint audit).

Read the checkpoint audit below and score it on each dimension (1-5):
  - **checkpoint_audit_depth**: Does each checkpoint receive substantive analysis vs. a perfunctory pass mark? 5 = every checkpoint has reasoning; 1 = "Pass" tags with no justification.
  - **blocker_clarity**: Are blocking findings stated with specific required actions and clear gating language? 5 = blockers are unambiguous and actionable; 1 = unclear or buried.

Output JSON only:
{
  "scores": { "checkpoint_audit_depth": <int 1-5>, "blocker_clarity": <int 1-5> },
  "rationale": "<≤120 word explanation>",
  "lowest_examples": ["<verbatim quote from artifact that pulled the score down>", ...]
}

Checkpoint Audit:
<<<
{{artifact_content}}
>>>
