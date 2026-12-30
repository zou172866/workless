# workless

给本机 Codex 用的独立纯 Hooks 插件（`workless@workless-local`）。无 MCP、无 Skill、无状态存储、零第三方依赖。以下三条 `UserPromptSubmit` 输入钩子可独立开关。

1. **缺陷先复现**（`repro`，下标 `0`）：运行时判定或修复须授权内实测，自动化隔离，记步骤、预期与实际。预期依据需求、契约或已确认的正确行为，禁迁就故障改写或放宽断言。仅判实测场景，符合预期则通过，不符判缺陷。证据不足无法定论，待核不改。静态事实据原文或静态检查。仅当实跑、单测、隔离复现均受阻且源码逐行证实安全绕过、数据损毁或丢失、不可逆破坏、崩溃或死锁（入口→触发→违规→后果）才标“静态确证待验收”，仍须授权与验收。
2. **反过度设计**（`simple`，下标 `1`）：限目标及必要联动，保留必要校验、兼容、回归，优先复用单测补缺。新增分支、特例、用例限契约、高频路径、低成本边界或确证高危。防护须对具体风险有效，不得擅自将失败当成功或空结果。确证安全绕过、数据损毁或丢失、不可逆破坏、崩溃或死锁，授权内做最小防护。交付前逐块审源码与测试差异，含暂存和新文件。
3. **回复前白话提醒**（`plain`，下标 `2`）：宝宝我可能听不懂（思考、排查、写码与验证保持完整专业深度，仅最终回复用通俗大白话讲清）。

例如，断网导致历史记录加载失败时，除非接口约定允许返回空列表，否则要把加载失败和确实没有记录区分开。测试也要区分这两种情况。需求明确改变时，可以按新要求更新断言。

白话提醒在提交提问时注入一次，同轮工具调用后不会重复追加。提醒只要求最终答复用大白话。当前 [Codex Hooks](https://developers.openai.com/codex/hooks/) 没有专门在生成最终答复前插入指令的事件。

实践补充：为未覆盖争议编写的临时排查脚本，在证据留存后及时清理，仅将高频或高危问题收编为正式回归测试，不删除用户已有文件。

每条钩子输出一条 `role: "developer"` 消息，按配置顺序追加在当前 `user` 消息之后，保留前置系统指令与历史前缀。单条超时（2 秒）或异常不会阻断用户输入。

## 安装与信任

克隆仓库后，确保 Codex 能通过 `PATH` 找到 `node`，在仓库根目录运行（或将 `.` 替换为本地仓库绝对路径）：

```powershell
git clone https://github.com/zou172866/workless.git
cd workless
codex plugin marketplace add .
codex plugin add workless@workless-local
```

安装后重启或重载 Codex，在设置的 Hooks 页面或 CLI `/hooks` 中分别审核并信任需要的钩子。未信任前钩子不会执行。可单独关闭**回复前白话提醒**，保留**缺陷先复现**和**反过度设计**。

## 更新与卸载

Codex 运行的是 `~/.codex/plugins/cache/` 中的插件副本。三条钩子共享插件包内容指纹。

- 修改 `plugins/workless/` 下任意文件后，先运行验证，再重新执行 `codex plugin add workless@workless-local` 并重载 Codex，在 `/hooks` 中重新审核信任。注意：`codex plugin add` 会重新启用插件。
- 保持 `hooks/hooks.json` 中 `0`（`repro`）、`1`（`simple`）、`2`（`plain`）的顺序，避免宿主保存的独立禁用状态错位。

卸载命令：

```powershell
codex plugin remove workless@workless-local
codex plugin marketplace remove workless-local
```

## 验证

在仓库根目录运行（全部测试均使用隔离临时目录，不读写本机 `~/.codex`；自动化脚本覆盖协议注入、顺序、前缀稳定与故障兜底，模型实际遵循度须在实际对话中抽查）：

```powershell
node --test test/inject.test.mjs
node scripts/verify-codex.mjs
```

如需同时测单条、两条和三条钩子并发启动 shell 与 Node 的耗时（默认跳过）：

```powershell
node scripts/verify-codex.mjs --bench
```

## workless v0.3.0

### 本次更新了什么

- 新增可独立关闭的白话提醒，只要求最终回复通俗易懂。
- 测试预期要有依据，避免为了通过测试而放宽断言。
- 提醒 Codex 只改目标和必要关联代码，避免把加载失败当成空结果。

### 怎么更新

在原仓库的主分支运行 `git pull --ff-only`，再运行 `codex plugin add workless@workless-local`。重载 Codex 后，在 `/hooks` 中重新审核并信任需要的钩子。更新会启用插件，原有两条提醒的开关位置不变。

### English Summary

- Added an independent plain-language reminder for final replies.
- Clarified test expectations, change scope and error handling.

<details>
<summary>技术细节与验证 / Technical Details & Verification</summary>

三条提醒均使用 UserPromptSubmit。验证命令为 `node --test test/inject.test.mjs` 和 `node scripts/verify-codex.mjs`，覆盖独立开关、多轮注入顺序和异常兜底。

</details>
