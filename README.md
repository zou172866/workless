# workless

给本机 Codex 用的独立纯 Hooks 插件（插件 ID：`workless@workless-local`）。无 MCP、无 Skill、无状态存储、零第三方依赖，仅通过两条可独立开关的 `UserPromptSubmit` 输入钩子，在每次提交用户消息时向 Codex 注入精简的工程纪律：

1. **缺陷先复现**（`repro`，下标 `0`）：运行时判定或修复须有授权内实测证据，自动化须隔离，记录步骤、预期与实际。仅凭推理或证据不足则无法定论，待核不改。证据充分时仅就所测场景，符合预期判通过，不符判缺陷。静态事实据原文或静态检查答。仅当实跑、单测、隔离复现均受阻且源码逐行证实安全绕过、数据损毁或丢失、不可逆破坏、崩溃或死锁（入口→触发→违规→后果），可立项标“静态确证待验收”，仍须授权与验收。
2. **反过度设计**（`simple`，下标 `1`）：设计或改码时保留必要校验、兼容与回归，优先复用单测，只补缺口。新增分支、特例或用例须有依据（契约、高频路径、低成本边界或确证高危）。确证安全绕过、数据损毁或丢失、不可逆破坏、崩溃或死锁时，在获准修改范围内做最小防护。交付前逐块审本次源码与测试差异，含暂存和新文件。

实践补充：为未覆盖争议编写的临时排查脚本，在证据留存后及时清理，仅将高频或高危问题收编为正式回归测试，不删除用户已有文件。

两条钩子输出均为 `role: "developer"` 消息，按配置顺序追加在当前 `user` 消息之后，不改写前置系统指令与历史前缀；且采用 fail-open 策略，单条超时（2 秒）或异常不会阻断用户输入。

## 安装与信任

克隆仓库后，确保 Codex 能通过 `PATH` 找到 `node`，在仓库根目录运行（或将 `.` 替换为本地仓库绝对路径）：

```powershell
git clone https://github.com/zou172866/workless.git
cd workless
codex plugin marketplace add .
codex plugin add workless@workless-local
```

安装后重启或重载 Codex，在设置的 Hooks 页面或 CLI `/hooks` 中分别审核并信任两条钩子（**缺陷先复现**、**反过度设计**）。未信任前钩子不会执行；之后可在 `/hooks` 中单独启用或停用任意一条。

## 更新与卸载

Codex 运行的是 `~/.codex/plugins/cache/` 中的插件副本，且两条钩子共享插件包内容指纹：

- 修改 `plugins/workless/` 下任意文件后，先运行验证，再重新执行 `codex plugin add workless@workless-local` 并重载 Codex，在 `/hooks` 中重新审核信任。注意：`codex plugin add` 会重新启用插件。
- 不要交换 `hooks/hooks.json` 中 `0`（`repro`）与 `1`（`simple`）的顺序，否则宿主保存的独立禁用状态会错位。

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

如需同时测单/双钩子并发 shell+Node 启动耗时（默认跳过以保持日常验证快速）：

```powershell
node scripts/verify-codex.mjs --bench
```
