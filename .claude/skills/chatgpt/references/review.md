# Claude review and durable questions

Perform the review yourself, inline in the **current Claude Code session model**. Do not delegate review or review questions to Codex, invoke /codex:review, launch another Claude, or implement findings. Answer in Chinese. Exact model attribution is optional; use null when unavailable rather than inventing it.

The entry supplies fixed kind `plan` or `result`; legacy `code` means result. On /chatgpt-resume, use the saved reviewSession.kind. Read [runner protocol](runner.md) and include the entry's current `sessionId` in every request. Use the absolute runner path from the entry, not a path relative to this references directory. No binding means explicit task selection, never the last project task.

在 Manual 或 Auto 模式评审，不提示用户切回 Plan。读取交付物不修改业务文件，但创建评审票据、保存问题、回答、笔记和报告都要写工作流文件。若已知当前在 Plan，应在这些写入前说明原因，请用户手动切到 Manual 或 Auto 后继续；纯读取可进行，但不能声称已完成可供后续修复使用的持久评审。评审自身的命令仍需要正常工具审批；常用 Playwright 操作在本次 `/claude-review-result` 当轮免弹框，脚本执行与文件上传不在其内。不要自动改模式、修改权限或伪装写入。浏览器和测试服务按 [review-result.md](review-result.md) 执行。评审阶段不得修改业务交付物、依赖、测试断言、验收标准或格式；避免会重写受跟踪文件的检查。只评审是指令约束，不是 OS 沙箱；原生问答在两种模式中照常使用。只有保存成功才能声明记录已持久化。

## Review JSON actions

None of these calls Codex.

- `review-start`: `action`, `kind` (`plan`, `result`, or legacy `code`), optional `text` focus. Returns opaque `ticket`, source `version`, `reviewSession` and relevant paths/snapshot. Reuses an unfinished same-version review; changed source creates a new ticket and archives old answers without reusing them. Internal state/report kind `code` remains unchanged for compatibility.
- `review-questions`: `action`, `kind`, `ticket`, `questions` (1–3 unique IDs/texts, header <=12, multiSelect, 2–4 options or []), optional `text` notes. Saves a new round in reviewSession.rounds and returns pendingRoundId. Cannot replace an unanswered round.
- `review-record-answers`: `action`, `kind`, `ticket`, `roundId`, `answers: [{id,answer}]`. Save any nonempty explicit subset immediately. Corrections to the current round replace that staged answer; earlier rounds remain historical. Every answer must be nonempty and match a unique ID.
- `review-save`: `action`, `kind`, `ticket`, `text` full review, optional confirmed `model`: the current session's model ID when the session context states it, otherwise null; never guess. All review questions must be answered. Persists a draft first, then writes a report with verbatim Q&A appended and marks review complete. On interrupted save, omit text to retry reviewSession.draft unchanged. An identical completed save can be retried; changed text or source requires a new review. Model attribution is informational, not attestation.

评审绑定计划版本与 files-v1 文件指纹：评审期间项目文件或扫描规则变化会使票据过期（stale）。会被测试写入的本地数据文件（如 `dev.db`）需事先加入 `snapshot.excludeFiles`，见 [internals.md](internals.md)。

## Start or resume

1. Call `review-start` with fixed kind, current sessionId and optional user focus in `text`. Keep the returned opaque ticket, source version and snapshotFile. A valid unfinished review returns its original ticket/rounds; do not repeatedly start a new review. Read plan, relevant decisions, actual artifacts and saved notes. When the returned `delivery.shortened` exists, read its `fullRecord` first: the printed delivery is incomplete.
2. If /chatgpt-resume returned a reviewSession, continue that session. If `stale: true`, explain what changed and call review-start for its kind to obtain a new ticket, then reinspect the current sources. Old rounds are historical evidence, not decisions automatically carried over. If the plan was edited outside the workflow and review-start rejects it, use /chatgpt-plan to reconcile/re-plan, then obtain a fresh review; never force-save the old ticket.
3. Resume pending round answers before asking any new questions. When there are no unanswered questions and reviewSession.draft exists, retry `review-save` with ticket and kind and **omit text** to use the exact saved draft. Retry once per user continuation; another failure stops with the saved state. If no draft exists, finish the actual Claude review from the saved artifacts and decisions.

### 未完成检查的持久笔记

`review-questions.text` 仅在添加新问题轮时保存 notes，已有未答轮时不能用它更新笔记；也不能用虚构回答调用 `review-record-answers`，或用 `review-save` 绕过未答门禁。若等待回答期间新增缺陷、浏览器结果或阻塞信息，使用当前允许的文件写入工具，将完整累计笔记保存为 `paths.task/review-notes/<ticket>.md`。ticket 取 runner 返回的 UUID；记录 ticket、source version、时间、已检查范围、发现、证据和待办，更新前先读已有文件，保留先前记录。此文件只是评审中间资料，不是正式报告、决定或批准。

开始或恢复评审时，除 state 中的 notes/rounds 外，也读取同一 ticket 的该文件（不存在则跳过）。存在已保存正式 draft 时优先按原协议重试草稿，不偷偷把新增内容塞进重试；需修改报告时先完成恢复，再开始新评审。源版本已变化时旧笔记只作历史线索，必须重新核查，不将旧结论直接用于新票据。只有实际写入成功才说明笔记已保存；被权限阻止时明确尚未持久化，不伪称可恢复。最终完成评审时把已核实笔记纳入完整报告，由 `review-save` 正式登记，Codex 仍只接收正式报告及问答。

## Questions in the current conversation

Ask only when a material requirement, tradeoff or acceptance decision cannot be resolved by inspecting the project. Do not manufacture questions when requirements are clear, or make the user answer questions the files settle.

1. Before displaying a question, call `review-questions` with ticket, kind, 1–3 questions and optional `text` containing review notes. Each question has a unique `id`, unique exact `question`, short `header` (at most 12 characters), `multiSelect` boolean and `options` (2–4 label/description choices, or [] for genuinely open text). The returned reviewSession.pendingRoundId identifies the round. Do not replace an unanswered round.
2. Read the saved round's partialAnswers. Ask only missing questions using native **AskUserQuestion** for supported option questions; preserve question text, options, multiSelect and headers, omitting internal IDs from tool arguments. Map exact question text to the stored ID. Split batches to meet actual tool limits. For [] or unavailable/blocked card tools, explicitly use text questions in this same conversation; do not invent choices.
3. Wait for real answers. Cancellation, skipped questions, empty input, timeout and default/recommended selections are not user decisions. Never alter timeout settings. If the user asks for an explanation instead of deciding, explain it as Claude, then leave that question pending; do not save the explanation request as a choice or send it to Codex.
4. After EACH real answer/batch, immediately call `review-record-answers` with ticket, kind, roundId and the answered subset `[{id,answer}]`. Preserve selections, free text and notes exactly. Display a visible receipt only after saving succeeds. For a failed save report that the latest reply is not yet persisted and retry the same reply when permitted; previously saved partials remain available. Do not make up an answer to complete the round.
5. Once every question in the round is answered, continue reviewing automatically; no extra user slash command is needed. Further necessary rounds can be added. Corrections to the current round may update its staged answers before saving the review; for a correction to an earlier round, record a new explicit correction question/answer so the original stays auditable. Unanswered decisions block final review-save, approval, implementation and fixes.

Question cards and receipts remain in normal Claude conversation history. The runner also keeps review-questions.json and review-questions.md, with state.json authoritative. Do not write Claude's private transcript files or promise identical old card rendering after restart. A reply can only be recovered from project files if saving it succeeded.

## Inspect the appropriate artifact

**Plan review:** check requirements and prior decisions, feasibility, repository constraints, scope, acceptance criteria, missing decisions, and artifact-appropriate verification. Read relevant source to validate assumptions. Use section references when there is no code line.

代码计划逐项核对“设计要点”的五项并读源码验证；缺少重要的一项至少记为中。

计划评审必须对照 `plan.contract`、脚本生成的目标摘要、执行步骤和原始问答。确认交付的是报告、实际修改还是调查后修改；明确排除项和验收条件。规划调用的只读限制不能被误写成未来执行限制。若“仅修订计划、不改代码”等文字与修改目标冲突，记录阻塞发现并要求修订，不能自行删词、忽略冲突或批准执行。旧计划缺少目标时，提示先 `/chatgpt-plan` 补齐，再评审新版；保留历史记录。

**Result review:** 检查规则、代码评审、Playwright 浏览器验收和报告必填的“检查覆盖 / 验证记录”见 [review-result.md](review-result.md)；成果评审（含恢复）必须同时读取它。

| Deliverable | Inspect |
| --- | --- |
| Code | Correctness, regressions, compatibility, relevant security and risk-based tests |
| Documents | Requirements coverage, facts with appropriate evidence, logic, structure, consistent terms, examples, links and reproducible instructions |
| Configuration/scripts | Environment assumptions, behavior, compatibility and appropriate validation |
| Mixed outputs | Each artifact and consistency between code, documentation and examples |
| PDF/Word/images | Actual content and rendered appearance using available readers/renderers; identify inaccessible pages/files and unverified layout explicitly |

不能仅凭二进制文件存在或哈希变化批准成果。必须用可用工具实际读取或渲染；工具缺失时标明未检查范围。临时预览与浏览器证据优先保存到任务 evidence 目录，或者已授权的项目外临时目录；不要认为被 .gitignore 忽略就不会影响文件快照。计划和成果评审都核对 files-v1 证据；排除目录必须明确未覆盖，涉及交付物时先调整扫描配置。范围为当前本地项目内的成果，可没有 Git；不扩展到任意云端文档。

## Final report and handoff

Report the actual findings, for example:

```text
评审者：Claude Code 当前会话模型（已知时注明具体型号）
评审对象：计划/成果、source version、实际检查的文件
结论：可执行或符合要求 / 需要修改 / 检查不完整
R1 [高/中/低] 文件:行号、章节或页码 — 具体问题
证据与影响：……
建议修改：……
验收或验证方式：……
用户已确认决定：……
检查限制与实际验证结果：……
```

成果报告在这个模板之后追加 [review-result.md](review-result.md) 中的“检查覆盖”和“验证记录”两节。

Do not invent findings. Resolve necessary user decisions through the question protocol BEFORE finalizing; do not hide unanswered decisions in report prose. If evidence is unavailable, distinguish incomplete inspection from a passed review.

Call `review-save` with exact ticket, kind, full text and optional confirmed model. It saves a durable draft before writing the final report and automatically appends the exact questions/answers. On failure, inspect status: an unfinished review can recover its draft through /chatgpt-resume; if status already shows the same completed report, retry the identical ticket to confirm/export rather than reviewing again. A returned `warnings` entry about readable export means the report and state ARE saved; tell the user which derived copy failed, and retry the same ticket after the export issue is resolved. Do not call that a failed final report or start Codex to repair it. A stale ticket requires fresh inspection, never forced save. Display saved report path and findings, then one line `模型：Claude <saved model>` (`models.planReview` or `models.resultReview`); when it is null write `模型：Claude 当前会话模型（未记录具体型号）`. Saving is not implementation approval.

For plan changes suggest the revise command matching the plan author: /claude-revise-plan when Claude wrote the plan (`planAuthor: claude`), otherwise /chatgpt-revise-plan; when accepted, /chatgpt-implement. For result findings suggest /chatgpt-fix, then /claude-review-result to check the result. Do not suggest switching to Plan for review. New scope requires updated planning and review. A review with missing inspection evidence must disclose it before any user authorization, not silently claim completion.

旧评审缺少 files-v1 证据时重新启动对应评审，保留旧报告和回答；不得编辑旧报告元数据伪装升级。快照只做有限文本备份，大文件/二进制没有修改前内容时如实说明。
