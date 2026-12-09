# Codex × Claude 工作流命令包

[![离线回归](https://github.com/AlexKuai/chatgpt-claude-workflow-kit/actions/workflows/test.yml/badge.svg)](https://github.com/AlexKuai/chatgpt-claude-workflow-kit/actions/workflows/test.yml)

这是一个放在项目里使用的 Claude Code 命令包，让 Codex 和 Claude 分工完成同一个任务：

- **实现和修改**都由 Codex 完成。
- **规划**可以交给 Codex，也可以由 Claude 编写；计划写好后由另一方评审。
- **成果评审**由 Claude 完成：先逐个检查改动的代码和文件，涉及网页交互时再用 Playwright MCP 在浏览器里验证。

适用于普通项目文件夹里的代码、文档、配置和混合交付物，不要求项目是 Git 仓库。命令包不固定模型，不改变登录方式，也不安装任何全局设置。

完整说明见 **[README.zh-CN.md](README.zh-CN.md)**。

> 命令前缀 `/chatgpt-`、任务目录 `.chatgpt-workflow/` 和仓库名沿用原名，不影响使用；说明中统一称执行和评审的一方为 Codex。

## 工作流程

| 路线 | 流程 |
| --- | --- |
| 默认：Codex 规划，Claude 评审计划 | `/chatgpt-new` → `/claude-review-plan` → `/chatgpt-revise-plan`（按需）→ `/chatgpt-implement` → `/claude-review-result` → `/chatgpt-fix` |
| Claude 规划，Codex 评审计划 | `/claude-new` → `/chatgpt-review-plan` → `/claude-revise-plan`（按需）→ 之后与默认流程相同 |
| Claude 额度紧张：Codex 规划，Codex 评审计划 | `/chatgpt-new` → `/chatgpt-review-plan` → `/chatgpt-revise-plan`（按需）→ 之后与默认流程相同 |

各路线作用在同一份计划上，可以混用。Codex 的规划、修订、实现和修复在同一个 Codex 会话里接着做；`/chatgpt-review-plan` 每次新开一个会话评审，看不到写计划时的推理。项目配置 `{"planReviewer":"codex"}` 让实现前的卡片默认推荐 Codex 评审。各步的评审都可以跳过：没评审就实现时，会先弹出卡片，让你选择先评审还是直接继续。

## 安装

1. 准备环境：Claude Code、已登录的 Codex CLI、Node.js 20+。Git 不是必需的。
2. 把本仓库的 **`.claude` 文件夹合并复制**到目标项目根目录，然后重启 Claude Code。
3. 在 Claude Code 中运行 `/chatgpt-doctor` 检查环境，再用 `/chatgpt` 查看帮助和当前任务。

升级前要确认没有正在运行的任务，并完整复制本包的 Skills 和 scripts。项目自己的配置和任务数据不要覆盖，具体见完整说明第 1 节。

## 命令速查

| 命令 | 用途 |
| --- | --- |
| `/chatgpt` | 查看本项目工作流的帮助、当前任务和下一步命令。 |
| `/chatgpt-new <需求描述>` | 根据需求自动命名并创建任务，交给 Codex 规划和问答。 |
| `/chatgpt-plan [补充需求或讨论内容]` | 补充需求或继续 Codex 规划。 |
| `/claude-review-plan [关注点]` | 使用 Claude 当前模型评审计划，必要时问答并保存意见。 |
| `/chatgpt-revise-plan [修改重点]` | 让 Codex 根据已保存的计划评审修改计划。 |
| `/claude-new <需求描述>` | 根据需求自动命名并创建任务，由 Claude 规划和问答。 |
| `/claude-plan [补充需求或讨论内容]` | 由 Claude 为当前任务补充需求或重新规划。 |
| `/chatgpt-review-plan [关注点]` | 让 Codex 在独立的只读会话中评审当前计划并保存意见。 |
| `/claude-revise-plan [修改重点]` | 由 Claude 根据已保存的计划评审修改计划。 |
| `/chatgpt-implement` | 授权 Codex 执行当前计划；未评审时可选择先评审或跳过。 |
| `/claude-review-result [关注点或验证要求]` | 使用 Claude 评审实现成果（代码、文档等），网页交互另用 Playwright MCP 验证。 |
| `/chatgpt-fix [问题编号或修改重点]` | 让 Codex 根据已保存的成果评审修改交付物。 |
| `/chatgpt-status` | 查看会话绑定、任务阶段和待处理事项，不调用 Codex。 |
| `/chatgpt-use <任务ID>` | 将明确选择的已有任务绑定到当前 Claude 会话。 |
| `/chatgpt-resume` | 恢复问答、首次规划启动失败或原会话的只读回顾。 |
| `/chatgpt-doctor` | 检查 Codex 路径版本、文件快照配置与可选 Git 状态。 |
| `/chatgpt-unlock` | 清理已结束进程遗留的工作流锁。 |
| `/claude-review` | 查看计划评审和成果评审命令的帮助。 |

尖括号表示必填，方括号表示可选，实际输入时不包含括号。

## 更多文档

- [README.zh-CN.md](README.zh-CN.md)：完整说明。依次介绍安装与升级、Manual 和 Auto 两种模式、八步操作、问答与恢复、命令速查、数据与限制，以及运行中断后的处理。
- [CHANGELOG.md](CHANGELOG.md)：各版本的更新记录。
- [VALIDATION.md](VALIDATION.md)：当前验证状态、仍未验证的项目和历史记录。离线回归测试用 `node --test validation/*.test.mjs` 运行，不调用真实的 Codex。
- [MANUAL-TEST.md](MANUAL-TEST.md)：需要在 Claude Code 界面中人工检查的项目（问题卡片、权限框、浏览器验收等）的实机验收步骤。

## 许可证

[MIT](LICENSE)
