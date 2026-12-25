# Mini Mall 使用说明

Mini Mall 是一个基于 Next.js App Router + SQLite/Prisma 的微型电商全栈练习项目。本说明面向第一次拿到项目的使用者，照着下面几条命令即可跑起来。

## 技术栈与版本

| 组件 | 版本 | 说明 |
|---|---|---|
| Next.js | `16.5.3`（精确锁定） | App Router，默认 Turbopack 开发与构建 |
| React / React DOM | `19.2.0`（精确锁定，满足 `19` 主版本要求） | 前后端组件渲染 |
| TypeScript | `^5` | 类型检查与开发 |
| TailwindCSS + `@tailwindcss/postcss` | `^4` | 通过 PostCSS 接入，`app/globals.css` 使用 `@import "tailwindcss";` |
| Prisma / `@prisma/client` | `5.22.0`（精确锁定，不带 `^`） | SQLite ORM |
| Node.js | 建议 `26.x`（最低 `20.9.0`） | 种子脚本直接由 Node 原生执行 TypeScript，无需 ts-node/tsx |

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

- `npm run db:setup` 会自动完成：`prisma generate` → `prisma db push` 建表 → 执行幂等种子脚本 `prisma/seed.ts`。
- 如果本地还没有 `.env` 文件，脚本会自动从 `.env.example` 复制生成（内容默认是 `DATABASE_URL="file:./dev.db"`，SQLite 文件位于 `prisma/dev.db`）。
- 种子脚本是幂等的，重复执行不会重复建演示订单或重复扣库存。

## 日常启动与停止

启动开发服务器：

```bash
npm run dev
```

启动后在浏览器访问：`http://localhost:3000`。

停止开发服务器：在运行 `npm run dev` 的终端窗口里按 **`Ctrl + C`**。

## 数据重置（恢复出厂演示数据）

当测试把数据改乱、想恢复到初始 12 件商品 + 1 笔演示订单的状态时：

> **Windows 用户特别注意：重置前必须先回到运行 `npm run dev` 的终端，按 `Ctrl+C` 把开发服务器彻底停掉！** 否则 SQLite 数据库文件正被开发服务器占用，删库或重建可能失败。

确认开发服务器已停止后，执行：

```bash
npm run db:reset
```

该命令会删除 `prisma/dev.db`（及 `-journal`/`-wal`/`-shm` 临时文件）、重新执行 `prisma db push` 建表并重新灌入种子数据。执行完毕后重新 `npm run dev` 即可。

## 页面与功能说明（当前进度）

- `/` 首页：游客免登录查看全部 12 件商品（含已下架徽章商品）、商品数量统计；支持关键词搜索（仅点击「搜索」或按回车才更新 URL）、分类胶囊筛选、三档价格排序、三条件叠加、URL 参数保留与浏览器后退恢复、「清空筛选」与无结果插画状态卡。
- `/products/[id]` 商品详情：大图（加载失败自动回退本地默认插画）、完整名称、价格、库存、分类、描述、最小为 1 的数量步进器；0 库存禁用「已售罄」、已下架禁用「已下架」（优先于已售罄）、库存 1–3 琥珀色「仅剩 X 件」。不存在或非法 ID 显示友好的 404 全幅插画状态卡。
- 登录、注册、购物车、订单与后台写操作属于后续工单范围；当前加购按钮为不报错的功能占位提示。

## 接缝二自动验收脚本（可选）

项目不引入任何 Playwright/Vitest 等测试依赖。仓库附带一个直接调用本机全局 `agent-browser`（v0.45.0+）的验收脚本：

1. 先单独启动开发服务器，例如 `npx next dev -p 3101`。
2. 另开一个终端执行 `node scripts/verify-ticket-01.mjs --slice=all --url=http://localhost:3101`。
3. 测试结束后关闭浏览器会话：`agent-browser --session ab-01-guest close`。
