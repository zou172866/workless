const RULES = new Map([
  [
    'repro',
    '报或修缺陷前须在授权内实跑、单测或隔离复现，列步骤、预期与实际；未复现须明示待核，不改码。仅要求只读讨论或解释时照常答并区分推测。仅三者均受阻且逐行源码证实高危（入口→触发→违规→后果）才可立项，仍须授权与验收。',
  ],
  [
    'simple',
    '设计或改码时，面向正常高频路径，保留必要校验与兼容；不为低频极端条件增设复杂分支或特例，新增判断须对应常见用例、低成本边界或确证高危（安全绕过、数据损毁/丢失、不可逆破坏、崩溃/死锁）的最小防护。',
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
