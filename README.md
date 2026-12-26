# Mini Mall

Mini Mall 是一个基于 **Next.js 16（App Router）+ React 19 + Prisma 5 + SQLite** 的本地微型电商全栈练习项目。它用单个本地 SQLite 文件跑通「买家选购下单 + 管理员商品/分类/订单管理」的完整闭环，无需外部数据库或真实支付渠道，适合电商业务流程学习、全栈开发与测试练习、课程/面试演示。

## 项目解决什么问题

1. **把电商核心交易闭环跑在本地，零外部服务依赖**
   - 不需要安装 MySQL/PostgreSQL、Redis 或配置支付商户号：数据库是本地文件 `prisma/dev.db`，支付是页面内「模拟支付」。
   - 一条 `npm run db:setup` 即可完成 Prisma Client 生成、建表和演示数据灌入，开箱即有商品、分类、买家账号、管理员账号和演示订单。
2. **演示并处理真实电商里容易出错的业务规则，而不只是静态页面**
   - **防超卖与库存一致性**：下单在数据库事务内按实时库存原子扣减，任一商品缺货或已下架则整单回滚（不生成订单、不扣库存、不清空购物车）；并发抢库存、并发取消、重复支付都有条件更新防重。
   - **订单状态机与库存退回**：严格限制 `待支付 → 已支付 → 已发货 → 已完成` 以及 `待支付 → 已取消` 的合法流转；只有待支付订单可取消并退回库存，管理员不提供代取消入口。
   - **历史订单快照**：订单明细保存下单时的商品名称与单价，后续改价、改名、下架不影响历史订单金额和快照名称。
   - **账号与越权防护**：密码用 `crypto.scrypt` 加盐哈希存储；买家只能查看/操作自己的购物车和订单；后台页面与写接口都做角色校验（买家访问后台看到无权限提示，接口返回 401/403）。
3. **提供带保护规则和结果反馈的后台运营管理能力**
   - 防误删：被订单引用过的商品禁止删除；分类下还有商品（含已下架商品）时禁止删除。
   - 批量操作可预期：批量上下架幂等；批量发货/完成只处理符合前置状态的订单，不符合条件或不存在的 ID 跳过并逐条给出中文原因，前端用结果弹窗展示成功/跳过明细。

**功能边界（本项目不包含）：** 不接真实支付/退款网关、不做物流公司与运单号对接、不做图片文件上传（填写图片 URL，留空或加载失败时显示默认占位图）、不做多规格 SKU（如颜色/尺码独立 SKU），商品数据存在单文件 SQLite 中，定位是本地练习与演示而非高并发线上商城。

## 主要功能

### 账号与权限

- **注册 / 登录 / 退出**：用户名须为 3–20 位中文、字母或数字（正则 `^[\u4e00-\u9fa5A-Za-z0-9]{3,20}$`，去首尾空格后校验，不允许空格或其他符号），密码至少 6 位且两次输入一致；注册成功即成为普通买家（`CUSTOMER`）并自动登录跳回首页。登录支持站内安全回跳参数 `next`（拦截 `//`、反斜杠、外部域名等开放重定向）。退出会删除数据库 Session 并清除 Cookie，跳回首页。
- **会话机制**：Session 记录在 `Session` 表，Cookie 名为 `mini_mall_session`（`HttpOnly`、`SameSite=Lax`，有效期 7 天，生产环境加 `Secure`）。
- **角色隔离**：角色分为 `ADMIN` 与 `CUSTOMER`。
  - 未登录访问 `/cart`、`/orders`、`/orders/[id]` 会跳到 `/login?next=<当前路径>`；游客点「加入购物车」也会引导登录。
  - 未登录访问 `/admin...` 先跳登录页（含后台未知子路径兜底守卫）；已登录的普通买家访问 `/admin...` 显示「无权限」提示卡。
  - 管理端写接口未登录返回 `401`，非管理员返回 `403`，且在业务写库前拦截。

### 买家端功能

- **首页浏览与筛选（`/`）**：
  - 展示**全部商品（包括已下架商品）**；已下架商品带「已下架」徽标、加购按钮禁用，已售罄商品带「已售罄」标识，库存 `1–3` 件的商品提示「仅剩 N 件」。
  - 支持按**商品名称关键词**（`q`，不包含描述全文搜索）、**分类胶囊**（`category`）、**排序**（`sort`：`default` 默认按 ID 升序、`price_asc` 价格从低到高、`price_desc` 价格从高到低，同价再按 ID 升序）组合筛选，URL 参数可直接分享；支持一键「清空筛选」与无结果空状态页。
- **商品详情（`/products/[id]`）**：展示图片、分类、价格、库存、描述、状态徽标与数量步进器；不存在的或非正整数 ID 返回 404 页面；图片地址为空或加载失败自动回退到 `/images/default-product.svg`。
- **购物车（`/cart`，需登录）**：
  - 同一商品重复加购会累加数量（服务端校验累计数量不超过当前库存）；支持 `+`/`-` 改数量（最少为 1）、删除行、实时计算小计与合计、顶栏购物车角标显示总件数。
  - 已下架商品在购物车中标灰并提示「已下架 · 不可加减或结算」，数量按钮禁用但可删除。注意：**页面显示的合计金额仍包含已下架行**，只要购物车里还有已下架商品，提交结算就会被服务端拒绝，需先删除该行。
  - 收货信息表单预填默认测试地址（测试买家 / 13800138000 / 北京市海淀区测试路 88 号），可在提交前修改。
- **下单与订单管理（`/orders`、`/orders/[id]`，需登录）**：
  - 提交订单在事务内完成：校验购物车非空、商品未下架、库存充足 → 原子扣减库存 → 按当前价格/名称生成订单及明细快照（初始状态 `PENDING_PAYMENT`）→ 清除本次结算的购物车行，随后跳转订单详情页。
  - 订单列表按下单时间倒序展示；订单详情展示商品明细、收货信息、状态时间线（下单/支付/发货/完成/取消时间）与当前可执行操作。
  - 买家操作：`待支付` 可「模拟支付（金额）」变为 `已支付`（写支付时间、不再扣库存）或「取消订单」变为 `已取消`（自动退回库存）；`已支付` 显示等待卖家发货；`已发货` 可「确认收货」变为 `已完成`。
  - 订单隐私：访问他人订单 ID 显示「无权查看该订单」，不存在的 ID 显示订单不存在。

### 管理员后台功能（需 `ADMIN` 角色，共 6 个正式页面）

- **数据概览（`/admin`）**：展示商品总数（含已下架）、订单总数、待发货数（`PAID` 订单数）三张统计卡与三个管理快捷入口。
- **商品管理（`/admin/products`）**：
  - 列表包含已上架和已下架商品，支持按名称关键词、分类筛选；侧栏与列表展示库存、价格、上下架状态。
  - 新建（`/admin/products/new`）、编辑（`/admin/products/[id]/edit`）、单行上架/下架、删除；**单行上下架按钮底层复用批量接口（只传 1 个 ID）**。
  - 商品字段规则：名称 1–50 字；描述不超过 1000 字（可空）；价格为**元字符串**（如 `"39.90"`），范围 `0～1,000,000` 元、最多两位小数，内部转「分」整数存储避免浮点误差；库存为 `0～1,000,000` 整数；分类必须存在；图片地址以 `/`、`http://` 或 `https://` 开头（≤1000 字，可空）；上下架为布尔值。
  - 批量上架 / 批量下架：支持表头全选、半选（indeterminate）三态；幂等执行，**已是目标状态的商品仍计入成功**，只改上下架状态不改价格与库存；不存在的 ID 计入跳过并在弹窗列出。
  - 删除保护：被任意订单明细引用的商品返回 `409` 拒绝删除；未被引用商品删除时会级联清理各用户购物车中的该商品。
- **分类管理（`/admin/categories`）**：列表显示每个分类下的商品数（含已下架商品）；支持新增、改名（1–20 字，去首尾空格后唯一，重名返回 `409`，改回自身原名允许）、删除（分类下有商品——含下架商品——时返回 `409` 拒绝）。改名后前台分类筛选胶囊同步更新，带分类 ID 的旧链接不受影响。
- **订单管理（`/admin/orders`）**：
  - 提供「全部 / 待支付 / 已支付 / 已发货 / 已完成 / 已取消」状态筛选页签，展示买家用户名、金额、状态、商品明细、收货信息与下单时间（按下单时间倒序）。
  - 单行操作：「发货」仅允许 `已支付 → 已发货`，「标记完成」仅允许 `已发货 → 已完成`（与买家确认收货共用规则，不重复扣库存、不覆盖已有时间戳）；管理员**不能代取消订单**，也不能把待支付订单直接发货。
  - 批量发货 / 批量标记完成：`ids` 要求 1～200 个正整数组成的非空数组（去重前先判长度，处理时去重）；不符合前置状态或不存在的订单计入 `skippedCount` 并在 `failed` 数组给出原因，符合的执行状态流转并写同一时间戳。前端通过加载遮罩防重复提交，完成后弹出结果明细弹窗并刷新列表。
- **后台导航细节**：左侧深色菜单带商品数与待发货数徽标；「返回商城前台」为高亮暖橘链接（回 `/`）；左下角身份卡显示当前管理员用户名与「退出」按钮（清除登录态并回前台首页 `/`）。开发模式的 Next.js 指示器徽标已通过 `next.config.ts` 的 `devIndicators: false` 关闭。

## 安装方法

### 环境要求

| 依赖 | 要求 | 说明 |
|---|---|---|
| Node.js | **≥ 22.18**（推荐 `26.x`；本机实测 `v26.14.0`） | 种子脚本与测试直接用 Node 原生类型剥离运行 `.ts` 文件，并用 `process.loadEnvFile` 读取 `.env`，无需 ts-node/tsx |
| npm | 随 Node 自带即可（本机实测 `11.21.3`） | 项目使用 `package-lock.json` 锁定依赖 |
| 操作系统 | 命令行方式跨平台；**一键 `.bat` 启动器仅 Windows** | `.bat` 与隐藏窗口自动停服依赖 PowerShell / `cmd.exe` |
| `agent-browser`（可选） | 全局 CLI，`0.45.0` 或更高（本机实测 `0.45.0`） | **仅运行浏览器端到端验收脚本时需要**，日常启动和业务测试不需要 |

### 安装依赖并初始化数据库

在项目**根目录**执行：

```bash
npm install
npm run db:setup
```

`npm run db:setup`（`scripts/db-setup.mjs`）自动完成：

1. 若根目录没有 `.env` 且存在 `.env.example`，自动复制生成 `.env`（默认内容 `DATABASE_URL="file:./dev.db"`，相对于 `prisma/schema.prisma` 解析，即数据库文件为 `prisma/dev.db`）。也可自行修改 `.env` 中的 `DATABASE_URL` 指向其他 SQLite 文件。
2. 执行 `prisma generate` 生成客户端。
3. 执行 `prisma db push --skip-generate` 创建 7 张表（`User`、`Session`、`Category`、`Product`、`CartItem`、`Order`、`OrderItem`）。
4. 执行 `prisma/seed.ts` 灌入演示数据。

种子脚本是**幂等**的：重复执行 `npm run db:setup` 不会重复创建演示订单，也不会重复扣减演示商品库存。如果账号已存在，种子脚本不会重置其密码（只确保角色字段正确），也不会覆盖已有订单或回补库存；因此要把被测试改乱的数据彻底恢复到初始状态，请用后面的 `npm run db:reset`。

### 测试账号与预置数据

密码入库前均使用 Node 内置 `crypto.scrypt` 加盐哈希，数据库不保存明文密码。

| 账号 | 密码 | 角色 | 用途 |
|---|---|---|---|
| `admin` | `admin123` | 管理员（`ADMIN`） | 管理员后台与后续后台功能验收 |
| `buyer` | `123456` | 普通买家（`CUSTOMER`） | 预置 1 笔已支付演示订单，便于测试订单与购物车流程 |

预置数据还包括：3 个分类（数码配件、生活日用、图书文创）、12 件商品（含低库存「Type-C 编织数据线 1.5m」库存 2、0 库存「简约桌面收纳盒」、已下架「极简帆布袋」）以及 1 笔已支付演示订单（订单创建后蓝牙耳机库存扣为 49、马克杯库存扣为 38）。

演示订单金额明细：归属 `buyer`，状态为已支付（`PAID`），商品小计为 ¥199.00 与 ¥79.80（2 × ¥39.90），订单总额 **¥278.80**；收货信息为默认测试收货人（`测试买家` / `13800138000` / `北京市海淀区测试路 88 号`）。

## 使用方法

### 方式一：双击 `.bat` 一键启动（Windows，日常推荐）

| 启动器 | 自动打开的地址 | 用途 |
|---|---|---|
| `start-buyer.bat` | `http://localhost:3000/` | 买家端首页（逛商品、购物车、下单、查订单） |
| `start-admin.bat` | `http://127.0.0.1:3000/admin` | 管理员后台（未登录先跳登录页，登录成功后自动回到 `/admin`） |

使用规则与实际行为（对应 `start-*.bat` 和 `scripts/mini-mall-start.mjs`）：

1. **首次自动准备**：脚本检查 `node` 是否在 PATH 中（找不到会提示安装 Node.js 22.18+ 并退出）；若 `node_modules\next` 不存在会先执行 `npm install`，若 `prisma\dev.db` 不存在会先执行 `npm run db:setup`。
2. **后台隐藏运行、不残留黑窗口**：通过 PowerShell `Start-Process -WindowStyle Hidden` 启动 `next dev`（带环境变量 `MINI_MALL_AUTOSTOP=1`），最多等待 90 秒服务就绪后用系统默认浏览器打开目标页面，启动器窗口随即关闭，不留下常驻 `next-server` 黑框。
3. **双启动器共用一个服务**：服务已在 3000 端口运行时，再双击另一个 `.bat` 不会重复启动服务，只会打开对应的浏览器地址。
4. **关闭网页约 15 秒后自动停服**：页面每 3 秒向 `/api/dev/presence` 发送一次心跳；服务端连续 15 秒（`lib/dev/presence.ts` 中 `PRESENCE_STALE_MS = 15_000`）未收到任何页面心跳，会停止开发服务器。实际停止一般在最后关闭页面后的约 14～16 秒，15 秒阈值是为了容忍页面刷新、路由切换、热更新重载和短暂卡顿。该自动停服**只在通过 `.bat` 启动时生效**。
5. **日志位置**：标准输出在 `.scratch/dev-server.log`，错误日志在 `.scratch/dev-server.err.log`，服务 PID 记录在 `.scratch/dev-server.pid`。

### 方式二：命令行启动开发服务器（跨平台）

```bash
npm run dev
```

- 浏览器访问 `http://localhost:3000`（如需固定端口可运行 `npx next dev -p 3001`）。
- 停止服务：在运行该命令的终端按 **`Ctrl + C`**。
- 手动 `npm run dev` 不会自动打开浏览器，也不会触发网页关闭自动停服。

### 生产模式运行（可选）

```bash
npm run build
npm run start
```

`npm run start` 默认在 3000 端口启动 Next.js 生产服务器，按 `Ctrl + C` 停止。生产模式下开发心跳自动停服不生效；生产环境 Cookie 带 `Secure` 属性，请通过浏览器信任的地址访问。

### 买家端典型使用流程

1. 打开 `http://localhost:3000`，右上角点登录，用 `buyer` 登录（或点「注册」新建一个普通买家账号）。
2. 在首页输入关键词、点分类胶囊或切换价格排序浏览商品，点击商品名/图片进入详情页选择数量并加购（也可在商品卡片上直接点「+ 加购」）。
3. 进入顶栏「购物车」调整数量或删除商品，确认或修改收货人、手机号、收货地址后点「提交订单」，页面自动跳转到新订单详情 `/orders/<订单ID>`，此时状态为「待支付」、库存已扣减。
4. 在订单详情页按需点击：
   - 「模拟支付（¥…）」：状态变为「已支付」，等待后台发货；
   - 「取消订单」：确认后变为「已取消」，占用库存自动退回；
   - 当后台已发货（状态为「已发货」）后，点「确认收货」变为「已完成」。
5. 随时在 `/orders` 查看自己的历史订单与状态；「我的订单」按下单时间倒序排列。

### 管理员后台典型使用流程

1. 打开 `http://127.0.0.1:3000/admin`，未登录会跳到 `/login?next=%2Fadmin`，用 `admin` 登录后自动回到数据概览页。
2. 在「商品管理」中新建/编辑商品、点单行「上架/下架」、勾选多行做批量上下架，或删除未被订单引用的商品。
3. 在「分类管理」中新增分类、行内改名（自动同步前台筛选胶囊）或删除空分类。
4. 在「订单管理」中切换状态页签查看订单：对 `buyer` 刚模拟支付的订单点「发货」（`已支付 → 已发货`），也可勾选多笔订单批量发货；对已发货订单可点「标记完成」或批量标记完成（买家侧也可自行确认收货）。
5. 部分订单状态不符合批量条件时，操作仍会处理符合条件的部分，并弹出结果窗口逐条列出跳过原因。点击左下角「退出」可退出管理员登录并回到前台首页。

### 同一浏览器同时使用买家和管理员账号

- 登录态由 Cookie `mini_mall_session` 保存，Cookie 按**主机名（Host）隔离**。因此同一个浏览器可以用两个不同主机名同时保持两个账号：
  - 买家端用 `http://localhost:3000`
  - 管理员后台用 `http://127.0.0.1:3000/admin`

  两边的登录 Cookie 互不影响；两边网页都关闭约 15 秒后，bat 启动的服务会自动停止。
- **同一主机名下只保留一个登录态**：后登录的账号会覆盖前一个账号的 Cookie。如果已用买家账号登录某个地址，再访问该地址的 `/admin` 会看到「无权限」提示卡；此时需要先退出登录再换 `admin` 登录（已登录状态下直接访问 `/login` 也会被重定向回首页 `/`）。

### 数据重置（恢复出厂演示数据）

当测试把数据改乱、想恢复到初始 2 个账号（含初始密码）、3 个分类、12 件商品初始库存与 1 笔演示订单时：

> **Windows 用户必须先彻底停止开发服务器**，否则 SQLite 文件被占用可能导致删库或重建失败。bat 启动的服务：关闭所有 Mini Mall 网页并等待约 15 秒（确认浏览器访问 `http://localhost:3000` 已打不开）；命令行启动的服务：在终端按 `Ctrl + C`。

确认停服后执行：

```bash
npm run db:reset
```

该命令会删除 `prisma/dev.db` 及 `dev.db-journal` / `dev.db-wal` / `dev.db-shm` 临时文件（`scripts/db-reset.mjs` 固定针对这些默认路径清理），重新执行 `prisma db push --skip-generate` 建表并重新灌入种子数据。完成后重新双击 `.bat` 或运行 `npm run dev` 即可。

## 输入输出示例

### 1. 数据库初始化命令的输入输出

在根目录执行（输入）：

```bash
npm run db:setup
```

实际输出末尾（实测输出，毫秒耗时会随机器波动）：

```text
Your database is now in sync with your Prisma schema. Done in 203ms
Seed 完成：2 个账号、3 个分类、12 件商品、1 笔演示订单已就绪（幂等）。
```

在已初始化过的库上再次执行时，Prisma 一行变为 `The database is already in sync with the Prisma schema.`，最后仍输出同一行 `Seed 完成…`。在隔离临时库连续执行两次后实测 `productCount = 12`、`orderCount = 1`，不会翻倍。

### 2. 首页搜索与筛选的输入输出

首页是服务端渲染页面，输入是 URL 查询参数，输出是 HTML 页面（不是 JSON 接口）：

| 参数 | 合法取值 | 行为 |
|---|---|---|
| `q` | 任意文本（自动去首尾空格） | 按**商品名称包含**筛选；为空则不过滤 |
| `category` | 正整数分类 ID（如 `1` = 数码配件、`2` = 生活日用、`3` = 图书文创） | 非正整数或非数字会被忽略（视为全部） |
| `sort` | `default`、`price_asc`、`price_desc` | 非法值自动回退为 `default`（按商品 ID 升序）；价格排序时同价按 ID 升序 |

**示例 A（实测通过）**：种子数据未改动时，浏览器访问：

```text
http://localhost:3000/?q=%E8%80%B3%E6%9C%BA&category=1&sort=price_asc
```

（即 `q=耳机`、`category=1`、`sort=price_asc`）→ 返回 HTTP 200，页面结果栏显示 **`共 1 件商品`**，只展示「无线蓝牙耳机」（¥199.00，库存 49）。

**示例 B（无匹配结果）**：访问 `http://localhost:3000/?q=不存在的商品xyz` → 结果栏显示 `共 0 件商品`，内容区显示标题「没找到相关商品」及按钮「清空筛选看全部」（点击跳回无参数 `/` 恢复全部 12 件商品列表）。

### 3. 买家端表单与 Server Action 的输入输出

项目买家侧的登录、注册、购物车、下单、订单流转走的是 Next.js **Server Action**（`app/actions/*.ts`），由页面组件直接函数调用，**不是可随意用普通表单/curl POST 调用的公开 REST 路径**。下面列出输入字段与函数返回结果结构，便于理解页面校验与二次开发：

**（1）登录与注册（`app/actions/auth.ts`）**

- 登录表单输入字段：`username`、`password`、隐藏字段 `next`（可选回跳路径）。登录失败返回：
  ```json
  { "ok": false, "message": "用户名或密码错误", "reason": "AUTH" }
  ```
- 注册表单输入字段：`username`（3–20 位中文/字母/数字）、`password`（≥6 位）、`confirmPassword`。成功时创建 `CUSTOMER` 账号、建立 Session 并 302 重定向到 `/`；失败示例（源码精确文案）：
  ```json
  { "ok": false, "message": "请检查标红的表单字段", "fieldErrors": { "username": "用户名须为 3–20 位中文、字母或数字，且不能包含空格" }, "reason": "VALIDATION" }
  ```
  ```json
  { "ok": false, "message": "两次输入的密码不一致", "reason": "VALIDATION" }
  ```
  ```json
  { "ok": false, "message": "该用户名已被注册", "reason": "CONFLICT" }
  ```

**（2）购物车与下单（`app/actions/cart.ts`）**

页面调用示例与返回值：

```ts
// 加购（productId、quantity 均为正整数；未登录返回 reason: "AUTH"，message: "请先登录后再操作"）
addToCartAction({ productId: 1, quantity: 2 })
// 成功：{ ok: true }；超库存失败示例：
// { ok: false, message: "库存不足，当前仅剩 2 件", reason: "STOCK" }

// 修改购物车数量 / 移除商品
updateCartQuantityAction({ productId: 1, quantity: 3 })
removeCartItemAction({ productId: 1 })

// 提交订单：收货姓名 1–30 字、手机号 1–20 字（仅校验长度，不强制 11 位数字格式）、地址 1–120 字（均去首尾空格后非空）
createOrderAction({
  receiverName: '张三',
  receiverPhone: '13800138000',
  receiverAddress: '上海市浦东新区示例路 1 号',
})
```

- 下单成功返回：`{ ok: true, data: { orderId: 2 } }`（`orderId` 为数据库自增 ID，示例中为全新演示库新建的第 2 笔订单；前端随即跳转 `/orders/2`）。
- 下单失败示例（失败时整单回滚、库存不变、购物车行保留）：

```json
{ "ok": false, "message": "商品「Type-C 编织数据线 1.5m」库存不足，当前仅剩 2 件", "reason": "STOCK" }
```

```json
{ "ok": false, "message": "商品「极简帆布袋」已下架，无法结算，请先从购物车移除", "reason": "INACTIVE" }
```

**（3）订单状态流转输入输出**

页面按钮传入 `{ orderId }` 调用 `payOrderAction` / `cancelOrderAction` / `confirmReceiveAction`（`app/actions/order.ts`），成功返回 `{ ok: true }`；状态已不符或重复操作返回 `{ ok: false, message: "订单状态已变化或无法支付", reason: "CONFLICT" }` 等提示（按操作文案不同）。

| 业务动作 | 触发方 | 前置状态 → 目标状态 | 副作用（时间戳 / 库存） |
|---|---|---|---|
| 提交订单 | 买家 | （无）→ `PENDING_PAYMENT` 待支付 | 扣减购买数量库存；写 `createdAt` |
| 模拟支付 | 买家本人 | `PENDING_PAYMENT` → `PAID` 已支付 | 写 `paidAt`；**不重复扣库存** |
| 取消订单 | 买家本人 | `PENDING_PAYMENT` → `CANCELLED` 已取消 | 写 `cancelledAt`；**退回全部订单商品库存**（只退一次） |
| 发货（单行/批量） | 管理员 | `PAID` → `SHIPPED` 已发货 | 写 `shippedAt`；不改库存 |
| 确认收货 / 标记完成（单行/批量） | 买家本人（确认收货）或管理员（标记完成） | `SHIPPED` → `COMPLETED` 已完成 | 写 `completedAt`；不改库存、不覆盖已有发货时间 |

### 4. 管理端 HTTP API（REST JSON）输入输出

项目提供的 REST Route Handler **全部是管理员写接口**（11 个路由文件、共 12 个 HTTP 方法处理器），**没有公开的 GET JSON 列表接口**——页面数据由服务端组件直接查库渲染。

**鉴权方式**：请求必须携带有效管理员会话 Cookie `mini_mall_session=<token>`。最简便的方式是在浏览器登录 `admin` 后，在开发者工具 Network 面板复制请求 Cookie，或在 curl 中用 `-H "Cookie: mini_mall_session=..."` 传入。

**统一响应包装与状态码**（`lib/api-response.ts`、`lib/auth/api-guard.ts`）：

- 成功：`{ "ok": true, "data": ... }`（部分接口额外带 `"message"` 提示；无返回数据的写接口不带 `data` 字段）。
- 失败：`{ "ok": false, "message": "错误说明", "fieldErrors": { "字段": "字段错误" } }`（`fieldErrors` 仅在字段校验失败时出现）。

| HTTP 状态码 | 触发场景 |
|---|---|
| `200` / `201` | 写操作成功 / 新建商品或分类成功 |
| `400` | 请求体不是合法 JSON、ID 非正整数、表单字段或 `ids` 校验失败 |
| `401` | 未登录或 Session 已过期 |
| `403` | 已登录但角色不是 `ADMIN`（含 Cookie 有效但非管理员） |
| `404` | 按 ID 操作的目标商品 / 分类 / 订单不存在 |
| `409` | 状态不允许流转、重复名称、删除被引用商品/非空分类等冲突 |
| `500` | 未预期服务器错误（统一返回 `"服务器内部错误，请稍后再试"`，不泄露堆栈） |

**12 个写接口清单**：

| 方法 | 路径 | 请求体（JSON） | 成功响应 |
|---|---|---|---|
| `POST` | `/api/admin/products` | 商品字段对象（`name`、`priceYuan`、`stock`、`categoryId` 必填；`description`、`imageUrl`、`isActive` 可选，缺省上架） | `201`，`data: { "id": 新ID }` |
| `PATCH` | `/api/admin/products/:id` | **需传完整商品字段**（`name`/`priceYuan`/`stock`/`categoryId` 同样按新建规则整体校验；`isActive` 省略时保留原上下架状态） | `200`，`{ "ok": true }` |
| `DELETE` | `/api/admin/products/:id` | 无请求体 | `200`，`{ "ok": true }`；有订单引用返回 `409` |
| `POST` | `/api/admin/products/batch-on-shelf` | `{ "ids": [1, 2] }`（1～200 个正整数） | `200`，含 `message` 和 `data.succeededCount / skippedCount / failed` |
| `POST` | `/api/admin/products/batch-off-shelf` | 同上（前端单行「上架/下架」按钮即调此二接口传单个 ID） | `200`，同上 |
| `POST` | `/api/admin/categories` | `{ "name": "新分类" }`（1～20 字） | `201`，`data: { "id": 新ID }` |
| `PATCH` | `/api/admin/categories/:id` | `{ "name": "新名字" }` | `200`，`{ "ok": true }`；重名 `409` |
| `DELETE` | `/api/admin/categories/:id` | 无请求体 | `200`；分类下还有商品返回 `409` |
| `POST` | `/api/admin/orders/:id/ship` | 无需请求体 | `200`，`{ "ok": true }`；非 `PAID` 返回 `409` |
| `POST` | `/api/admin/orders/:id/complete` | 无需请求体 | `200`，`{ "ok": true }`；非 `SHIPPED` 返回 `409` |
| `POST` | `/api/admin/orders/batch-ship` | `{ "ids": [1, 3] }`（1～200 个正整数） | `200`，含 `message` 和明细 `data` |
| `POST` | `/api/admin/orders/batch-complete` | `{ "ids": [1, 3] }`（1～200 个正整数） | `200`，含 `message` 和明细 `data` |

以下输入输出均在**全新种子数据 + 有效管理员 Cookie** 条件下通过真实 Next.js 服务实测得到（固定 ID 仅在该干净基线成立，自行测试时以实际存在的 ID 为准）：

**示例 1：未登录调用（401）**

请求：`POST /api/admin/products`，请求体 `{"name":"测试","priceYuan":"1.00","stock":1,"categoryId":1}`（不带 Cookie）→ 响应：

```json
{ "ok": false, "message": "请先登录后再操作" }
```

**示例 2：新建商品成功（201）**

请求：`POST /api/admin/products`

```json
{
  "name": "README 测试商品",
  "description": "接口示例",
  "priceYuan": "39.90",
  "stock": 20,
  "categoryId": 1,
  "isActive": true
}
```

响应（`id` 为实测全新种子库自增值）：

```json
{ "ok": true, "data": { "id": 13 } }
```

**示例 3：字段校验失败（400）**

请求：`POST /api/admin/products`

```json
{ "name": "", "priceYuan": "19.999", "stock": -1, "categoryId": 99999 }
```

响应：

```json
{
  "ok": false,
  "message": "商品信息校验未通过：请检查名称及其他标红字段",
  "fieldErrors": {
    "name": "商品名称须为 1～50 个字",
    "priceYuan": "价格须为 0～1,000,000 元之间的数值，最多两位小数（以元字符串传入）",
    "stock": "库存须为 0～1,000,000 之间的整数",
    "categoryId": "所选分类不存在"
  }
}
```

**示例 4：删除被订单引用的商品 / 重名分类（409）**

`DELETE /api/admin/products/1`（种子订单 1 已引用商品 1）→

```json
{ "ok": false, "message": "该商品已被订单引用，禁止删除" }
```

`POST /api/admin/categories`，请求体 `{"name":"数码配件"}` →

```json
{ "ok": false, "message": "分类名称已存在" }
```

**示例 5：批量发货部分成功（200）**

在全新种子库上执行（订单 1 初始为 `PAID` 已支付，ID `999999` 不存在）：

```bash
curl -X POST "http://127.0.0.1:3000/api/admin/orders/batch-ship" \
  -H "Content-Type: application/json" \
  -H "Cookie: mini_mall_session=粘贴管理员登录后的Cookie值" \
  -d '{"ids":[1,999999]}'
```

请求体 `{"ids":[1,999999]}` → 实测响应：

```json
{
  "ok": true,
  "message": "批量发货完成：成功 1 笔，跳过 1 笔",
  "data": {
    "succeededCount": 1,
    "skippedCount": 1,
    "failed": [
      { "id": 999999, "reason": "订单不存在（可能已被删除）" }
    ]
  }
}
```

注意：这次执行后订单 1 已变为 `SHIPPED`，若紧接着原样再发一次同一请求，订单 1 也会进入跳过列表（`succeededCount: 0, skippedCount: 2`），并给出「当前状态为「已发货」，需要「已支付」才能执行发货」的原因。这与商品批量上下架的幂等计数规则不同（商品已是目标状态仍计成功）。

若传入非法 `ids`（例如 `{"ids":[]}` 或超过 200 个元素）→ 返回 `400`：

```json
{ "ok": false, "message": "ids 须为 1～200 个正整数组成的非空数组" }
```

## 技术栈与版本

| 组件 | 版本 | 说明 |
|---|---|---|
| Next.js | `16.5.3`（精确锁定） | App Router，默认 Turbopack 开发与构建；`next.config.ts` 允许开发来源 `127.0.0.1` 并关闭开发指示器 |
| React / React DOM | `19.2.0`（精确锁定） | 服务端组件 + 客户端交互组件渲染 |
| TypeScript | `^5`（`@types/node ^24`） | 严格模式（`strict: true`）、`@/*` 路径别名指向项目根目录 |
| TailwindCSS + `@tailwindcss/postcss` | `^4` | 通过 PostCSS 接入，`app/globals.css` 使用 `@import "tailwindcss";` |
| Prisma / `@prisma/client` | `5.22.0`（精确锁定，不带 `^`） | SQLite ORM，默认本地文件 `prisma/dev.db` |
| 认证 | Node 内置 `crypto.scrypt` + 数据库 Session | 不引入第三方 Auth 库；密码哈希为 `salt:hash` 格式并做恒定时间比较 |
| 测试与验收 | Node 内置 `node:test` + 全局 `agent-browser` CLI | **零第三方测试框架依赖**（不使用 Playwright / Puppeteer / Vitest / Jest npm 包） |

**为什么把 Prisma 精确锁定在 `5.22.0`：**
- 项目要求使用 Prisma 5，`5.22.0` 已在 Windows + Node 26 本机实测 `generate`、`db push` 与增查正常（Windows 下使用 Node-API 引擎）。
- 不使用 `^` 是为了避免小版本漂移引入意外行为；Prisma 6/7 及之后在配置入口（如 Prisma 7 的 `prisma.config.ts` 与 driver adapter）上有架构差异，不在本项目范围内。

## 目录结构简述

- `prisma/schema.prisma` / `prisma/seed.ts`：7 个模型定义与幂等演示数据种子；`.env.example` 提供默认 `DATABASE_URL`。
- `app/(shop)`：买家端页面——首页 `/`、商品详情 `/products/[id]`、购物车 `/cart`、订单列表 `/orders`、订单详情 `/orders/[id]` 及共享顶栏布局。
- `app/login`、`app/register`：登录与注册页面（未放进 `(shop)` 布局组）。
- `app/admin`：后台 6 个正式页面（概览、商品列表、新建商品、编辑商品、分类、订单）+ 左侧菜单骨架 `layout.tsx` + `admin.css` + 未知深层路径守卫 `[...slug]/page.tsx`。
- `app/api/admin`：管理端 11 个路由文件（12 个写方法）；`app/api/dev/presence`：开发环境页面心跳接口（仅 `MINI_MALL_AUTOSTOP=1` 时参与自动停服）。
- `app/actions`：买家端 Server Actions（`auth.ts`、`cart.ts`、`order.ts`）。
- `lib/services`：业务事务与规则层（下单扣库存、取消退库存、支付/收货状态机、商品与分类 CRUD 校验、批量操作、元转分校验）；`lib/dal` 为查询层；`lib/auth` 为密码哈希、Session、页面/接口守卫；`lib/dev/presence.ts` 为心跳过期与自动停服逻辑。
- `components`：买家端与后台客户端组件（筛选栏、加购面板、批量选择三态与结果弹窗、状态卡片、Toast、加载遮罩等）。
- `public/images`：13 张本地 SVG 图片（12 件商品插画 + `default-product.svg` 默认占位图）。
- `start-buyer.bat` / `start-admin.bat` + `scripts/mini-mall-start.mjs`：Windows 双端一键启动器；`scripts/db-setup.mjs`、`scripts/db-reset.mjs` 为建库/重置脚本。
- `tests`：5 个 `node:test` 业务服务测试文件；`scripts/acceptance-all.mjs` 及 `scripts/acceptance-*.mjs`：浏览器自动化验收；`scripts/verify-ticket-01.mjs`～`07` 为各子模块验收切片脚本。

## 测试与验收

项目零第三方测试框架依赖，提供以下验证手段：

### 1. 业务服务测试（`npm test`）

```bash
npm test
```

- 使用 Node 内置 `node --test` + `node:assert/strict` 顺序执行 5 个测试文件（管理员批量、分类与订单管理、商品管理、下单结算、订单生命周期）。
- 所有用例都在独立临时 SQLite 测试库上执行，**不触碰 `prisma/dev.db`，无需先停开发服务器**。
- 当前实测结果：**39 个用例全部通过**（含并发抢库存、并发重复取消只退一次库存、批量幂等与权限兜底等用例）。`package.json` 中的 `test` 脚本指定了文件列表，若要新增测试文件需同步加入该列表。

### 2. 类型检查与生产构建自检

```bash
npm run typecheck
npm run build
```

两项均已在本地实测通过（`tsc --noEmit` 零错误，`next build` 编译、类型检查与 18 个静态/动态页面生成成功）。

### 3. 全自动浏览器端到端验收（`npm run test:browser`）

前置条件：本机全局已安装 `agent-browser`（实测 `0.45.0` 可用），且按运行模式准备端口。

- **对已在运行的开发服务器执行**（默认目标 `http://localhost:3000`，该模式默认不会先重置数据库，建议先在干净数据上跑）：
  ```bash
  npm run test:browser
  ```
- **推荐：由脚本自管开发服务器与干净基线**（自行拉起指定端口的 dev 服务、过程中/收尾执行 `db:reset` 恢复 `prisma/dev.db` 出厂数据，结束后关闭测试浏览器与服务）：
  ```bash
  node scripts/acceptance-all.mjs --manage-dev --url=http://localhost:3108 --port=3108
  ```
  注意：该脚本会直接操作并重置项目的 `prisma/dev.db`，**运行期间不要同时人工使用正式演示库数据**。

脚本关键参数与产物（`scripts/acceptance-lib.mjs`）：
- 会话隔离：默认命名空间 `--namespace=acceptance`，使用独立会话 `ab-buyer`、`ab-admin` 与未登录检查用 `ab-guest`，买家和管理员 Cookie 互不顶号。
- 覆盖范围：6 大模块断言（买家闭环、管理员闭环、刷新与 `--restore` 重开持久化、退出与 401/403 越权、含 3 秒不消失常驻红横幅的三层库存防线、4 个批量接口与 UI 三态与幂等，以及 13 个页面在 `1280×800` 与 `375×812` 双视口的零横向溢出检查与截图）。
- 输出产物：截图按 `<模块号>-<场景>-<1280|375>.png` 命名，连同记录实际观测值与通过率的 `REPORT.md` 一起写入 `--out` 目录（默认 `.scratch/acceptance-screenshots/`）。全部通过退出码为 `0`，否则为 `1`。
- 交付模式 `--leave-dev`：仅在 100% 通过后关闭测试浏览器、恢复出厂数据库并重新启动常驻开发服务器供直接浏览。

此外，`scripts/verify-ticket-01.mjs`～`scripts/verify-ticket-07.mjs` 保留了各子票的独立浏览器验收切片，均支持 `--slice=all --url=http://localhost:<端口>`。原 6 模块手动点击剧本备查路径为 `.scratch/efforts/mini-mall/issues/07-acceptance-playbook.md`（`.scratch/` 被 `.gitignore` 忽略，仅在含该本地工作记录的环境存在，全新 clone 仓库可能没有该文件，但不影响任何自动化测试）。

## LICENSE（MIT）

本项目采用 MIT License 开源。

核心条款：

- 允许：商业使用、分发、修改、私有使用
- 要求：在软件及其所有副本中保留版权声明和许可证声明
- 不提供：任何明示或暗示的担保（包括对适销性和特定用途适用性的暗示担保）

完整文本请参阅仓库根目录的 `LICENSE` 文件。
