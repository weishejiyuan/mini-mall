# Mini-Mall

## 本地实测注意

- 演示账号与明文密码以 `README.md`「测试账号」和 `prisma/seed.ts` 为准。WorkBuddy 会把对话与工具上下文里的密码上锁脱敏成占位串；验证登录时直接读取文件原文或让用户点开锁核对，回复里不复述密码，也不用上下文里的串判断密码对错。
- WorkBuddy 的 Bash/PowerShell 工具调用结束后会回收该次调用派生的后台进程。验证 `start-buyer.bat` / `start-admin.bat` 或自动停服时，把服务启动、浏览器操作与断言放在同一次命令内，或用 `run_in_background` 任务；检查 Windows 窗口是否隐藏用 `Get-Process` 的 `MainWindowTitle`。

## Agent skills

### Issue tracker

Issues and specs live as local Markdown files under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default role labels (`bug`, `enhancement`, `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Multi-context layout (root `GLOSSARY-MAP.md` pointing to per-context `GLOSSARY.md`). See `docs/agents/domain.md`.
