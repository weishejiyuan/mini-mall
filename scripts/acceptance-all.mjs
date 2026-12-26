// Mini Mall Ticket 08 全自动验收脚本（接缝二：agent-browser 页面 + /api/admin/* HTTP 边界）
// 用法示例：
//   node scripts/acceptance-all.mjs
//   node scripts/acceptance-all.mjs --manage-dev --url=http://localhost:3108 --port=3108 --namespace=t08 --out=<dir>
//   node scripts/acceptance-all.mjs --manage-dev --leave-dev
import os from 'node:os';
import { parseArgs, createHarness, ROOT_DIR } from './acceptance-lib.mjs';
import { module1, module2, module3 } from './acceptance-modules-1-3.mjs';
import { module4, module5 } from './acceptance-module4-5.mjs';
import { module6 } from './acceptance-module6.mjs';

const options = parseArgs(process.argv.slice(2));
const H = createHarness(options);
const allModules = [
  [1, '模块① 买家闭环', module1],
  [2, '模块② 管理员闭环', module2],
  [3, '模块③ 刷新与关重开持久化、退出与越权拦截', module3],
  [4, '模块④ 库存三层防线与下架拦截', module4],
  [5, '模块⑤ 后台批量操作', module5],
  [6, '模块⑥ 13 页双视口矩阵与状态屏', module6],
];

const startedAt = Date.now();
let fatalError = null;

async function main() {
  console.log(`Mini Mall 全自动验收开始：url=${options.url} namespace=${options.namespace} out=${H.outDir}`);
  console.log(`Node=${process.version} 平台=${process.platform}/${os.release()} manageDev=${options.manageDev} leaveDev=${options.leaveDev}`);

  if (options.manageDev) {
    H.closeAllSessions();
    // 先确保本工作区旧进程清理后再起干净 dev
    try {
      await H.stopDev();
    } catch {}
    H.runDbReset();
    await H.startDev();
  } else {
    // 检查外部服务器是否已就绪
    let reachable = false;
    try {
      const res = await fetch(`${options.url}/login`, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
      reachable = res.status < 500;
    } catch {}
    if (!reachable) throw new Error(`目标开发服务器不可达：${options.url}（如需脚本自管请加 --manage-dev）`);
  }

  for (const [num, title, fn] of allModules) {
    if (options.modules && !options.modules.includes(num)) continue;
    console.log(`\n==================== ${title} ====================`);
    try {
      await fn(H);
    } catch (err) {
      // 模块级未捕获异常记入该模块检查表，继续后续模块，绝不吞掉
      console.error(`模块${num}发生未捕获异常：`, err?.message || err);
      H.checks.push({
        module: String(num).padStart(2, '0'),
        item: `${title} 模块级执行异常`,
        passed: false,
        actual: String(err?.stack || err?.message || err).slice(0, 800),
        screenshots: [],
      });
    }
    // 模块之间关闭所有测试会话，避免上一模块 Cookie/弹窗状态串入下一模块
    H.closeAllSessions();
  }
}

try {
  await main();
} catch (err) {
  fatalError = err;
  console.error('验收执行顶层异常：', err);
  H.checks.push({
    module: '01',
    item: '验收脚本顶层执行异常',
    passed: false,
    actual: String(err?.message || err),
    screenshots: [],
  });
} finally {
  const summaryBeforeFinalize = {
    total: H.checks.length,
    failed: H.checks.filter((c) => !c.passed).length,
  };
  const leaveOk = !fatalError && options.leaveDev && summaryBeforeFinalize.failed === 0;
  try {
    await H.finalize(leaveOk);
  } catch (err) {
    console.error('收尾清理异常：', err);
    if (!fatalError) fatalError = err;
  }

  const result = H.writeReport({
    finishedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
    durationMs: Date.now() - startedAt,
  });
  console.log(`\n验收汇总：共 ${result.total} 项，通过 ${result.passed} 项，失败 ${result.failed} 项，通过率 ${result.rate}`);
  console.log(`报告：${result.reportPath}`);
  if (result.failed > 0 || fatalError) {
    for (const c of H.checks.filter((x) => !x.passed)) {
      console.log(`  [失败] [模块${c.module}] ${c.item}: ${c.actual}`);
    }
    process.exitCode = 1;
  } else {
    console.log(`全部通过 ${result.passed}/${result.total} 项`);
    if (leaveOk) {
      console.log(`--leave-dev 已生效：数据库已恢复出厂演示数据，常驻开发服务器保留在 ${options.url}`);
    }
    process.exitCode = 0;
  }
}
