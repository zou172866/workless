# workless

给本机 Codex 用的独立纯 Hooks 插件（插件 ID：`workless@workless-local`）。无 MCP、无 Skill、无状态存储、零第三方依赖，仅通过两条可独立开关的 `UserPromptSubmit` 输入钩子，在每次提交用户消息时向 Codex 注入精简的工程纪律：

1. **缺陷先复现**（`repro`，下标 `0`）：报或修缺陷前须在授权内实跑、单测或隔离复现，列步骤、预期与实际；未复现须明示待核，不改码。仅要求只读讨论或解释时照常答并区分推测。仅三者均受阻且逐行源码证实高危（入口→触发→违规→后果）才可立项，仍须授权与验收。
2. **克制复杂度**（`simple`，下标 `1`）：设计或改码时，面向正常高频路径，保留必要校验与兼容；不为低频极端条件增设复杂分支或特例，新增判断须对应常见用例、低成本边界或确证高危（安全绕过、数据损毁/丢失、不可逆破坏、崩溃/死锁）的最小防护。

两条钩子输出均为 `role: "developer"` 消息，按配置顺序追加在当前 `user` 消息之后，不改写前置系统指令与历史前缀；且采用 fail-open 策略，单条超时（2 秒）或异常不会阻断用户输入。

## 安装与信任

克隆仓库后，确保 Codex 能通过 `PATH` 找到 `node`，在仓库根目录运行（或将 `.` 替换为本地仓库绝对路径）：

```powershell
git clone https://github.com/zou172866/workless.git
cd workless
codex plugin marketplace add .
codex plugin add workless@workless-local
```

安装后重启或重载 Codex，在设置的 Hooks 页面或 CLI `/hooks` 中分别审核并信任两条钩子（**缺陷先复现**、**克制复杂度**）。未信任前钩子不会执行；之后可在 `/hooks` 中单独启用或停用任意一条。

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

在仓库根目录运行（全部测试均使用隔离临时目录，不读写本机 `~/.codex`）：

```powershell
node --test test/inject.test.mjs
node scripts/verify-codex.mjs
```

如需同时测本机提交延迟（无钩子 / 单钩子 / 双钩子对比，默认跳过以保持日常验证快速）：

```powershell
node scripts/verify-codex.mjs --bench
```
