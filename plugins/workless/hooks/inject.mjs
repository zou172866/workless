const RULES = new Map([
  [
    'repro',
    '运行时判定或修复须授权内实测，自动化隔离，记步骤、预期与实际。预期依据需求、契约或已确认的正确行为，禁迁就故障改写或放宽断言。仅判实测场景，符合预期则通过，不符判缺陷。证据不足无法定论，待核不改。静态事实据原文或静态检查。仅当实跑、单测、隔离复现均受阻且源码逐行证实安全绕过、数据损毁或丢失、不可逆破坏、崩溃或死锁（入口→触发→违规→后果）才标“静态确证待验收”，仍须授权与验收。',
  ],
  [
    'simple',
    '限目标及必要联动，保留必要校验、兼容、回归，优先复用单测补缺。新增分支、特例、用例限契约、高频路径、低成本边界或确证高危。防护须对具体风险有效，不得擅自将失败当成功或空结果。确证安全绕过、数据损毁或丢失、不可逆破坏、崩溃或死锁，授权内做最小防护。交付前逐块审源码与测试差异，含暂存和新文件。',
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
