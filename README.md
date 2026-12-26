# Mini Mall 使用说明

Mini Mall 是一个基于 Next.js App Router + SQLite/Prisma 的微型电商全栈练习项目。本说明面向第一次拿到项目的使用者，照着下面几条命令即可跑起来。

## 技术栈与版本

| 组件 | 版本 | 说明 |
|---|---|---|
| Next.js | `16.5.3`（精确锁定） | App Router，默认 Turbopack 开发与构建 |
| React / React DOM | `19.2.0`（精确锁定，满足 `19` 主版本要求） | 前后端组件渲染 |
| TypeScript | `^5` | 类型检查与开发 |
| TailwindCSS + `@tailwindcss/postcss` | `^4` | 通过 PostCSS 接入，`app/globals.css` 使用 `@import "tailwindcss";` |
| Prisma / `@prisma/client` | `5.22.0`（精确锁定，不带 `^`） | SQLite ORM（本地文件 `prisma/dev.db`） |
| Node.js | 建议 `26.x`（最低 `22.18`） | 脚本直接用 Node 原生类型剥离执行 `.ts`，需 Node ≥22.18（23.6+ 已默认启用；推荐 `26.x`），无需 ts-node/tsx |
| 包管理器与测试工具 | `npm` + Node 内置 `node:test` + 全局 `agent-browser` | **零第三方测试框架依赖**（不引入 Playwright / Puppeteer / Vitest / Jest） |

锁精确小版本 `5.22.0` 是为了避免 Prisma 大版本升级带来的引擎/配置不兼容；`5.22.0` 已实测适配 Node 26 与 SQLite。

**为什么把 Prisma 精确锁定在 `5.22.0`：**
- 项目要求使用 Prisma 5，且 `5.22.0` 已在 Windows + Node 26 本机实测 `generate`、`db push` 与增查全部正常（Windows 下使用 Node-API 引擎，不受 Linux OpenSSL 1.1 缺失问题影响）。
- 不使用 `^` 是为了避免小版本漂移引入意外行为；Prisma 6/7/8 在配置入口（如 Prisma 7 的 `prisma.config.ts` 与 driver adapter）上有架构差异，不在本项目范围内。

## 测试账号（明文，仅本地练习用）

密码入库前均使用 Node 内置 `crypto.scrypt` 加盐哈希，数据库不保存明文密码。

| 账号 | 密码 | 角色 | 用途 |
|---|---|---|---|
| `admin` | `admin123` | 管理员（`ADMIN`） | 管理员后台与后续后台功能验收 |
| `buyer` | `123456` | 普通买家（`CUSTOMER`） | 预置 1 笔已支付演示订单，便于测试订单与购物车流程 |

预置数据还包括：3 个分类（数码配件、生活日用、图书文创）、12 件商品（含低库存「Type-C 编织数据线 1.5m」库存 2、0 库存「简约桌面收纳盒」、已下架「极简帆布袋」）以及 1 笔已支付演示订单（订单创建后蓝牙耳机库存扣为 49、马克杯库存扣为 38）。

## 首次安装与初始化

只需在**项目根目录**依次执行两条命令：

```bash
npm install
npm run db:setup
```

- `npm run db:setup` 一条命令自动完成：`prisma generate` → `prisma db push` 建 7 张表（`User`、`Session`、`Category`、`Product`、`CartItem`、`Order`、`OrderItem`）→ 幂等灌入种子 `prisma/seed.ts`（2 个账号、3 个分类、12 件商品、1 笔已支付演示订单）。
- 如果本地还没有 `.env` 文件，脚本会自动从 `.env.example` 复制生成（内容默认是 `DATABASE_URL="file:./dev.db"`，SQLite 文件位于 `prisma/dev.db`）。
- 种子脚本是幂等的，重复执行 `npm run db:setup` 不会重复建单，也不会重复扣减演示商品库存。

## 日常启动与停止

### 方式一：双击 bat 一键启动（Windows，推荐日常使用）

项目根目录提供两个启动器，双击即可，黑窗口只负责启动，浏览器打开后会自动关闭：

| 启动器 | 打开的地址 | 用途 |
|---|---|---|
| `start-buyer.bat` | `http://localhost:3000/` | 买家端（逛商品、购物车、下单、查订单） |
| `start-admin.bat` | `http://127.0.0.1:3000/admin` | 管理员后台（未登录会先跳到登录页） |

- 两个 bat 共用同一个后台开发服务器：首次双击会自动检查 Node.js、安装缺失依赖并初始化数据库与演示数据，然后在**后台隐藏启动**服务、用默认浏览器打开对应地址并关闭黑窗口，不会留下任何常驻黑窗口（包括 `next-server` 服务窗口）；
- 服务已在运行时，再双击另一个 bat 只会直接打开对应地址，不会重复启动，也不会把当前登录态顶掉（买家端与管理端分属 `localhost` 和 `127.0.0.1` 两个地址）；
- **关闭所有 Mini Mall 网页后自动停服**：关闭全部已打开的买家端 / 后台端网页约 15 秒后，后台开发服务器会自动停止；下次使用时再双击任一 bat 重新启动即可（服务日志写在 `.scratch/dev-server.log`）。该自动停服仅在通过 bat 启动时启用，手动 `npm run dev` 仍按 `Ctrl + C` 停止。
- **为什么是约 15 秒**：页面每 3 秒向开发服务器上报一次「心跳」，服务器连续 15 秒没收到任何页面的心跳才判定「所有页面都已关闭」并自动停服，所以实际停止通常在关闭后 14～16 秒内。15 秒大约允许连续漏掉 5 次心跳，用来容忍刷新页面、切换路由、开发热更新重载、首次打开页面编译较慢或系统短暂卡顿等短暂无心跳的情况，避免网页还开着却被误判停服；如果设得太短（如 3～6 秒），刷新稍慢就会把仍在使用的服务误停。这个阈值定义在 `lib/dev/presence.ts` 的 `PRESENCE_STALE_MS`，可按需调整。

### 方式二：命令行启动

启动开发服务器：

```bash
npm run dev
```

启动后在浏览器访问：`http://localhost:3000`。

停止开发服务器：在运行 `npm run dev` 的终端窗口里按 **`Ctrl + C`**。

### 平时怎么用

- 买家端：双击 `start-buyer.bat`（或访问 `http://localhost:3000`），用 `buyer` 账号登录即可逛商品、加购物车、下单、查订单；也可以在右上角点「注册」创建自己的账号。
- 首页搜索与筛选：输入关键词点「搜索」按商品名称筛选；可与分类胶囊、排序叠加使用。清空关键词后点「搜索」「全部」或直接切换分类、排序，都会按当前输入框内容重新筛选；点「清空筛选」一键恢复全部 12 件商品。无结果时页面会显示「没找到相关商品」和「清空筛选看全部」按钮。
- 管理员后台：双击 `start-admin.bat`（或访问 `http://127.0.0.1:3000/admin`，未登录会跳到登录页，登录后自动回来），用 `admin` 账号进入，可管理商品上下架/编辑/删除、分类、订单发货与批量操作。侧栏「返回商城前台」为高亮暖橘按钮，点击可回到买家端首页；左下角身份卡显示当前管理员账号与「退出」按钮，点击「退出」会清除管理员登录态并回到前台首页。
- 同一浏览器想同时开买家和管理员两个账号时：一个标签页用 `http://localhost:3000`，另一个标签页用 `http://127.0.0.1:3000`（后台用 `http://127.0.0.1:3000/admin`），两个地址的登录态互不影响；两边的网页都关闭约 15 秒后后台服务会自动停止。
- 界面上开发模式自带的 Next.js 开发指示器（左下角 N / Issue 徽标）已关闭，不会遮挡后台左下角账号区或页面内容（该设置仅影响开发体验，不影响任何功能）。
- 数据被改乱时，先停掉开发服务器（bat 启动的：关闭所有 Mini Mall 网页等约 15 秒自动停止；命令行启动的：按 `Ctrl + C`），再按下面「数据重置」一节执行 `npm run db:reset` 恢复出厂数据。

## 数据重置（恢复出厂演示数据）

当测试把数据改乱、想恢复到初始 12 件商品 + 1 笔演示订单的状态时：

> **Windows 用户特别注意：重置前必须先把开发服务器彻底停掉！** 用 bat 启动的，关闭所有 Mini Mall 网页等约 15 秒服务自动停止（确认任务栏无残留黑窗口、浏览器访问 `http://localhost:3000` 已打不开）；用 `npm run dev` 启动的，回到终端按 `Ctrl+C`。否则 SQLite 数据库文件正被开发服务器占用，删库或重建可能失败。

确认开发服务器已停止后，执行：

```bash
npm run db:reset
```

该命令会删除 `prisma/dev.db`（及 `-journal`/`-wal`/`-shm` 临时文件）、重新执行 `prisma db push` 建表并重新灌入种子数据。执行完毕后双击 `start-buyer.bat`（或重新 `npm run dev`）即可。

## 生产构建自检

```bash
npm run build
```

用于交付前检查 Next.js 生产构建与 TypeScript 编译（零编译错误）。

## 目录结构简述

- `app/(shop)`：买家端页面（首页 `/`、详情 `/products/[id]`、购物车 `/cart`、订单 `/orders` 与 `/orders/[id]`）及共享顶栏布局；`/login`、`/register` 位于 `app/login`、`app/register`。
- `app/admin`：管理员后台 6 个页面、左侧深色菜单骨架与后台样式 `admin.css`；`app/api/admin` 为后台 12 个写接口（商品/分类增改删、单行发货完成、4 个批量接口）。
- `lib/services`：业务事务服务层（下单扣库存、取消退库存、支付/收货状态机、商品与分类校验、批量操作）；`lib/dal` 为数据库查询层。
- `public/images`：13 张本地 SVG 图（12 件商品插画 + 1 张 `default-product.svg` 默认占位图）。
- `start-buyer.bat` / `start-admin.bat` + `scripts/mini-mall-start.mjs`：双端一键启动器（后台隐藏窗口启动 dev、打开对应地址、所有网页关闭后自动停服；服务输出日志在 `.scratch/dev-server.log`，错误日志在 `.scratch/dev-server.err.log`）；`lib/dev/presence.ts`、`components/dev-presence.tsx` 与 `app/api/dev/presence/route.ts` 为开发环境的页面心跳与自动停服实现（仅 `MINI_MALL_AUTOSTOP=1` 时生效）。

## 验收说明

项目零第三方测试框架依赖，提供两层自动化验收：

1. **业务服务测试（接缝一）**：直接运行 `npm test`（即 `node --test`，使用 Node 内置 `node:test` + `node:assert/strict`）。所有用例都在独立临时 SQLite 测试库上执行，不触碰 `prisma/dev.db`，无需先停开发服务器。
2. **全自动浏览器验收（接缝二）**：运行 `node scripts/acceptance-all.mjs`（或 `npm run test:browser`），需要本机已安装全局 `agent-browser`（v0.45.0+）且没有占用目标端口的旧开发服务器。

   - 默认在 `http://localhost:3000` 上执行；加 `--manage-dev --url=http://localhost:3108 --port=3108` 可由脚本自己拉起开发服务器、在模块间安全停服并重置 `prisma/dev.db` 保证干净基线，结束后自动关闭测试浏览器与开发服务器并恢复出厂数据。
   - 使用独立浏览器命名空间（`--namespace=<名称>`，默认 `acceptance`）和独立会话 `ab-buyer`、`ab-admin`（及未登录检查用的 `ab-guest`），买家 Cookie 与管理员 Cookie 互不顶号。
   - 覆盖 6 大模块全部断言（买家闭环、管理员闭环、刷新与 `--restore` 关重开持久化、退出重定向与 401/403 越权、三层库存防线含 3 秒不消失常驻红横幅、4 个批量接口与 UI 三态与幂等、13 个页面在 `1280×800` 与 `375×812` 双视口的零横向溢出检查与截图）。
   - 截图按 `<模块号>-<场景>-<1280|375>.png` 命名，与逐项记录实际观测值和通过率的 `REPORT.md` 一起写入 `--out` 指定目录（默认项目内 `.scratch/acceptance-screenshots/`）。全部通过时退出码为 `0`，否则为 `1`。
   - 交付模式可加 `--leave-dev`：仅在 100% 通过后关闭测试浏览器、停服重置数据库并重新启动常驻 `npm run dev` 供直接浏览。
   - 原 6 模块手动点击剧本仅作备查（本地文件 `.scratch/efforts/mini-mall/issues/07-acceptance-playbook.md`，该路径被 `.gitignore` 忽略，仅在本机工作区存在），全自动验收无需手动点击配合。

另外，`scripts/verify-ticket-01.mjs` ～ `verify-ticket-07.mjs` 保留了各子票的独立验收切片，均支持 `--slice=all --url=http://localhost:<端口>`。
