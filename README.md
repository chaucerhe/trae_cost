# 部门成本看板

按部门维度归集 TRAE 企业成员、拉取模型用量与花费的轻量看板。

TRAE 企业 OpenAPI 只提供成员级模型用量,没有「部门」概念。本工具用本地 SQLite 维护部门↔成员映射,定时拉取 Trae API 聚合出部门账单:每个成员每个模型一行,显示 token 与金额,并按部门、币种汇总。

## 功能

- **部门管理**:新建 / 重命名 / 删除(软删除进回收站,可恢复)
- **成员管理**:按邮箱搜索 Trae 企业成员,加入/移出部门;一个成员同一时间只能属于一个部门
- **账单拉取**:选部门 + 时间区间(≤180 天),拉取所有成员的模型用量
  - 主表按「成员 × 模型」展示:模型名、来源(Trae / Custom)、input/output tokens、消耗金额
  - Trae 内置模型显示金额(基础额度 / 按量 / 合计 / 币种),自定义模型仅 token
  - 摘要卡:部门总 token、消耗金额(多币种)、成员数
- **鉴权**:单管理员密码登录,JWT cookie,退出登录
- **软删除**:部门删除进回收站,14 天后可清理

## 技术栈

- 后端:Node.js + Express + better-sqlite3
- 前端:Vite + 原生 JS(无框架),editorial 风格(Fraunces + Geist)
- Trae OpenAPI:`/openapi/v1/`(token 缓存、QPS 限流、>100 人自动分批)

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

```bash
cp .env.example .env
```

编辑 `.env`,填入:

| 变量 | 说明 |
|------|------|
| `TRAE_APP_ID` | Trae 企业开放平台 App ID |
| `TRAE_APP_SECRET` | Trae 企业开放平台 App Secret |
| `ADMIN_PASSWORD` | 看板登录口令 |
| `JWT_SECRET` | JWT 签名密钥,生产环境务必改成随机长字符串 |
| `TRAE_HOST` | 可选,企业专属域名 |
| `PORT` | 可选,默认 8787 |
| `DB_PATH` | 可选,默认 `./data/cost_ctl.db` |

Trae 凭据在 **企业控制台 > 企业配置 > 开放平台** 创建,需勾选 `users:read` 和 `statistics:read` 权限。

### 3. 启动

```bash
npm run dev
```

- 前端:http://localhost:5173(Vite dev server,热更新)
- 后端:http://localhost:8787(Express BFF)
- 前端 `/api/*` 请求经 Vite proxy 转发到后端

浏览器打开 http://localhost:5173, 用 `ADMIN_PASSWORD` 登录。

### 生产部署

构建前端静态资源,后端直接托管:

```bash
npx vite build
node server/index.js
```

然后访问 http://your-host:8787 即可。建议前置 Nginx 并启用 HTTPS,在反向代理层终止 SSL;同时把 `.env` 里的 `JWT_SECRET` 和 `ADMIN_PASSWORD` 改成强随机值,并取消 `server/auth.js` 中 cookie `secure: true` 的注释。

## 项目结构

```
.
├── server/
│   ├── index.js          # Express 入口,静态托管 + 路由挂载
│   ├── auth.js           # 管理员登录 / JWT cookie / 鉴权中间件
│   ├── db.js             # SQLite 初始化与 schema
│   ├── dao.js            # 部门/成员 CRUD(软删除)
│   ├── trae.js           # Trae OpenAPI 客户端(token 缓存、限流、分批)
│   ├── bill.js           # 账单聚合逻辑
│   ├── routes/api.js     # /api/* 路由
│   ├── selfcheck.js      # 离线自检
│   └── trae_livecheck.js # 真实 API 连通性检查
├── web/
│   ├── index.html
│   └── src/
│       ├── main.js       # 路由 + 鉴权守卫
│       ├── api.js        # 前端 API 封装
│       ├── ui.js         # h() 虚拟 DOM + 工具函数
│       ├── styles.css    # editorial 主题
│       └── views/
│           ├── login.js
│           ├── shell.js  # 左 rail + tabs 布局
│           ├── members.js
│           ├── bill.js
│           └── trash.js
├── .env.example
├── vite.config.js
└── package.json
```

## API 摘要

后端 BFF 提供以下接口(均需登录 cookie,除 `/api/auth/login`):

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/auth/login` | 管理员登录 |
| POST | `/api/auth/logout` | 退出登录 |
| GET | `/api/auth/me` | 探测登录状态 |
| GET | `/api/departments` | 部门列表(含成员数) |
| POST | `/api/departments` | 新建部门 |
| PATCH | `/api/departments/:id` | 重命名 |
| DELETE | `/api/departments/:id` | 软删除 |
| GET | `/api/departments/:id/members` | 部门成员 |
| POST | `/api/departments/:id/members` | 添加成员(邮箱) |
| DELETE | `/api/departments/:id/members/:userId` | 移除成员 |
| GET | `/api/trae/users` | 搜索 Trae 企业成员 |
| POST | `/api/departments/:id/bill` | 拉取部门账单 |
| GET | `/api/trash` | 回收站 |
| POST | `/api/trash/:id/restore` | 恢复部门 |
| DELETE | `/api/trash/:id` | 硬删除 |

## 数据与隐私

- 所有业务数据(部门、成员映射)存在本地 SQLite,默认路径 `./data/trae_cost.db`
- Trae `APP_ID` / `APP_SECRET` 仅通过后端环境变量读取,前端不接触
- `.env` 和 `data/` 已加入 `.gitignore`,不会提交
- Trae OpenAPI 凭据仅用于调用 `users:read` 和 `statistics:read`,不存储到数据库

## 已知限制

- JWT 无状态,退出登录只清浏览器 cookie,token 在 12h 内仍有效(复制 token 可复用)。需立即失效需引入 token 黑名单
- 账单金额仅统计 Trae 内置模型,企业自定义模型(Custom)只返回 token,不返回金额
- 单次查询时间跨度 ≤ 180 天(Trae API 限制)
- 一次最多拉 100 个成员的用量,超过自动分批(受 5 QPS 限流)
- 缓存命中 token 数 Trae API 未提供,无法展示

## License

MIT
