# 计划评审规则

本文件只用于计划评审（`/claude-review-plan`，以及恢复中的计划评审）。票据、问答、保存和交接仍按 [review.md](review.md) 的共享流程；成果评审不读本文件。

## 检查计划

**Plan review:** check requirements and prior decisions, feasibility, repository constraints, scope, acceptance criteria, missing decisions, and artifact-appropriate verification. Read relevant source to validate assumptions. Use section references when there is no code line.

代码计划逐项核对“设计要点”是否覆盖 [engineering.md](engineering.md) 的各维度，并读源码验证；缺少重要的一项，或过度设计、引入不必要的抽象，都至少记为中。

计划评审必须对照 `plan.contract`、脚本生成的目标摘要、执行步骤和原始问答。确认交付的是报告、实际修改还是调查后修改；明确排除项和验收条件。规划调用的只读限制不能被误写成未来执行限制。若“仅修订计划、不改代码”等文字与修改目标冲突，记录阻塞发现并要求修订，不能自行删词、忽略冲突或批准执行。旧计划缺少目标时，提示先 `/chatgpt-plan` 补齐，再评审新版；保留历史记录。

## 交接

For plan changes suggest the revise command matching the plan author: /claude-revise-plan when Claude wrote the plan (`planAuthor: claude`), otherwise /chatgpt-revise-plan; when accepted, /chatgpt-implement.
