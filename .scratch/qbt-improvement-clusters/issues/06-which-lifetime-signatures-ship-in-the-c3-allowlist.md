# Which lifetime signatures ship in the C3 allowlist?

Type: grilling
Status: open
Blocked by: 03

## Question

The C3 allowlist ships as a qa-browser-test baseline, not an env-keyed catalog and not a strategy-test topic. Stage 8 today passes `allowlist = []`.

Given [Which C3 titles are lifetime noise across the four harvest runs?](03-which-c3-titles-are-lifetime-noise.md), which signatures are in v1 of that baseline? Does leftover `folders/preDefined` 500 while project=`ab` count as env-lifetime (allowlisted) or stay visible? Which of googlesheets 500, Share 503, and metadata-changed save 500 stay visible as product-under-test? Where does `applyAllowlist` run relative to `defect_candidates[]` serialization so the final-report writer never sees the dropped rows?

## Comments
