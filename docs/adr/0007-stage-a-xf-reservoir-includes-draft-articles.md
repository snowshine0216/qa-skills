# Stage A XF reservoir includes draft and published articles

During the Phase 4.5 default-on rollout, the XF reservoir includes `status: draft` and `status: published` articles and excludes `status: deprecated`. This intentionally relaxes ADR-0004's published-only retrieval rule so the checked-in draft corpus can be evaluated without mass promotion.

Draft status remains visible in the audit table. Human promotion still represents confidence, and deprecation remains the mechanism that removes superseded articles from the reservoir.

Corpus health follows the same active-article boundary: it validates checked-in `draft` and `published` XF articles, excludes `deprecated` articles, and ignores `_*.md` templates/scaffolding. This keeps draft articles operationally usable without implying that deprecated superseded articles must keep passing the current projection contract forever.
