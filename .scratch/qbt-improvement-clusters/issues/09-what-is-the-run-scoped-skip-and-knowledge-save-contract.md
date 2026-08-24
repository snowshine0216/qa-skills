# What is the run-scoped skip stamp, and what makes knowledge_save a real stage?

Type: grilling
Status: open
Blocked by:

## Question

After the first proven absence (for example `UI_CONTROL_ABSENT` on Pause), later units in the same run must not each spend a browser agent re-proving it. End-of-run `knowledge_save` on BCVE-8232 lasted 233 ms, wrote nothing, skipped 147 findings as `not_non_obvious`, and three units dropped `FINDING NOT STORED: MALFORMED_JSON`.

What is the run-scoped stamp (key, who writes it, who reads it at dispatch)? Which later units skip versus CLI-short-circuit versus still run with the topic spliced into the prompt? What schema failure surfaces `MALFORMED_JSON` instead of only `observations[]`? What makes `knowledge_save` a real stage (apply the sync report, spawn, or both), and which finding classes must promote (I-Server overlay, dead-SPA paint, Save-As folder reseed) instead of `not_non_obvious`? Google Sheets circuit-break and I-Server run-wide pause stay fog.

## Comments
