# 数据读写采用「买家 Server Action + 后台 REST 写接口，读统一服务端直查」的混合分层

在单个 Next.js 16 项目（同一端口、共用数据库 Session 与 `mini_mall_session` Cookie）内，买家端写操作使用 Server Actions，管理后台写操作使用独立的 `/api/admin/*` REST Route Handlers；两端页面的首次数据展示都由服务端组件直接通过带权限校验的 DAL 函数查 Prisma，不额外建买家端 `/api/*` 或后台读接口。这样既能保持买家端代码最简、加购角标靠 `revalidatePath` 自动刷新，又满足用户希望把后台接口层与买家端分开、在浏览器 Network 面板练习和查看 REST API 的目标，同时避免拆成两个独立 Next.js 项目带来的跨端口 Cookie 与 CORS 成本。

## Considered Options

- 纯 Server Action、完全不建 `/api/*`：最省事，但用户明确要求后台与买家接口层分开、要有 `/api/*` 可练手，故未采用。
- 全部读写都走 `/api/*` 或拆成商城/后台两个独立 Next.js 项目：前者买家端代码和加载态显著变多，后者推翻 02 号票 13 个页面路由与 05 号票共享 Cookie 方案并引入跨域坑，均被否决。

## Consequences

- 所有事务与业务校验（下单扣库存、取消退库存、商品/分类禁删保护、状态机 `updateMany` 前置条件、管理员鉴权）必须收敛在 `lib/services/` 纯业务函数中，供 Server Action 与 `/api/admin/*` Route Handler 共同调用，严禁两处各写一份。
- 后台页面首次渲染直接查库，因此前端 `fetch` 调完 `/api/admin/*` 写接口成功后需调用 `router.refresh()` 触发服务端组件重渲染；买家端写 Action 内须按需调用 `revalidatePath`（购物车变更用 `revalidatePath('/', 'layout')` 同步顶栏角标）。
