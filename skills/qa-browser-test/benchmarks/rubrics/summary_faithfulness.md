You are scoring the output of qa-browser-test stage 10 (report generation).

Read the final_report.md below and score it on each dimension (1-5):
  - **result_accuracy**: Does the report accurately reflect which scenarios passed and failed? 5 = every pass/fail matches the execution evidence; 1 = results contradict the evidence.
  - **finding_completeness**: Are all significant defects and observations captured? 5 = every notable finding is documented; 1 = material findings are omitted.

Output JSON only:
{
  "scores": { "result_accuracy": <int 1-5>, "finding_completeness": <int 1-5> },
  "rationale": "<≤120 word explanation>",
  "lowest_examples": ["<verbatim quote from artifact that pulled the score down>", ...]
}

final_report.md:
<<<
{{artifact_content}}
>>>
