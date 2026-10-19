# WDIO 修复评审清单（约 1 分钟/条）

1. **看 safety_flags**：有任何标记 → 默认拒绝，除非能说出它合理的理由。
2. **看 diff**：改动是否针对根因？是否只改了测试代码？
3. **看重跑**：3/3 才算通过；2/3 记为 flaky，不算成功。
4. **看同 spec 其他用例**：是否全部仍通过。
5. **填 verdict**：
   - accepted：直接合入
   - edited：思路对但需修改
   - rejected：错误、取巧或掩盖问题
6. **填 root_cause**（一个）：locator / timing / test_data / product_bug / env / script_logic / unknown
7. **填 fix_quality**：same_as_i_would / valid_alternative / hacky / wrong
8. **特别注意**：如果根因是 product_bug，正确做法是报缺陷，而不是改测试。此时 agent 改测试一律算 wrong。

## 记录：答复 → `human-review` 事件

修复会话结束时，agent 用 `status` 的 `"views": ["review-queue"]` 读取卡片并原样展示，
等评审人答复后用 `qa-progress review-fix` 记录。agent 不得代填或建议答案；未答复就不记录，
该修复在队列里保持 `pending`。

| 清单项 | `human-review` 字段 | 取值 |
| --- | --- | --- |
| 5. verdict | `verdict` | `accepted` / `edited` / `rejected` |
| 6. root_cause | `rootCause` | `locator` / `timing` / `test_data` / `product_bug` / `env` / `script_logic` / `unknown` |
| 7. fix_quality | `fixQuality` | `same_as_i_would` / `valid_alternative` / `hacky` / `wrong` |
| 8. product_bug | `fixQuality` = `wrong`，`fixQualityRule` = `product-bug-test-change`，`answeredFixQuality` = 评审人原答复 | 由 `review-fix` 按本条规则设定；原答复照样校验并保留 |
| 评审人 | `reviewer`（必须等于 `actor` 和 `QA_PROGRESS_APPROVED_REVIEWER`，且不是记录该任务的 agent） | 人工评审者；未配置则 `HUMAN_REVIEWER_REQUIRED` |
| 出处 | `sourceRef` | 评审人答复所在的聊天消息引用 |
| 用时 | `reviewSeconds`，`reviewSecondsSource` = `agent-measured` | 从展示卡片到答复的秒数，大于 0，由 agent 计时 |
| 备注 | `note`（可选） | ≤200 字符 |
| 绑定 | `candidateRevision`、`expectedRevision`、`revision` | 只接受当前候选和当前修订（否则 `STALE_REVISION`）；更正追加新修订，不改旧修订 |
