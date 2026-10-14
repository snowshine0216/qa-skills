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
