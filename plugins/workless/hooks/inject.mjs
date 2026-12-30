const RULES = new Map([
  [
    'repro',
    '运行时判定或修复须有授权内实测证据，自动化须隔离，记录步骤、预期与实际。仅凭推理或证据不足则无法定论，待核不改。证据充分时仅就所测场景，符合预期判通过，不符判缺陷。静态事实据原文或静态检查答。仅当实跑、单测、隔离复现均受阻且源码逐行证实安全绕过、数据损毁或丢失、不可逆破坏、崩溃或死锁（入口→触发→违规→后果），可立项标“静态确证待验收”，仍须授权与验收。',
  ],
  [
    'simple',
    '设计或改码时保留必要校验、兼容与回归，优先复用单测，只补缺口。新增分支、特例或用例须有依据（契约、高频路径、低成本边界或确证高危）。确证安全绕过、数据损毁或丢失、不可逆破坏、崩溃或死锁时，在获准修改范围内做最小防护。交付前逐块审本次源码与测试差异，含暂存和新文件。',
  ],
  [
    'plain',
    '宝宝我可能听不懂（思考、排查、写码与验证保持完整专业深度，仅最终回复用通俗大白话讲清）。',
  ],
]);

const additionalContext = RULES.get(process.argv[2]);

process.stdin.resume();

if (additionalContext) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'UserPromptSubmit',
        additionalContext,
      },
    }) + '\n',
  );
}
