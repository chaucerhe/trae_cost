# Tasks

- [x] Task 1: 项目脚手架与配置
  - [x] 1.1 初始化 Node.js + Express 后端,目录结构 `server/`
  - [x] 1.2 初始化 Vite + 原生 HTML/JS 前端,目录结构 `web/`
  - [x] 1.3 配置 env:TRAPE_APP_ID / TRAE_APP_SECRET / TRAE_HOST / ADMIN_PASSWORD / PORT / DB_PATH
  - [x] 1.4 健康检查接口 `GET /api/health`

- [x] Task 2: 数据层(SQLite + 软删除)
  - [x] 2.1 建表:departments(id, name, status, created_at, updated_at, deleted_at)、department_members(id, department_id, email, user_id_str, user_name, created_at, deleted_at)
  - [x] 2.2 DAO:部门 CRUD(软删除)、成员关联 CRUD(软删除)、回收站查询/恢复
  - [x] 2.3 name 唯一约束(仅对未删除记录生效,应用层校验)
  - [x] 2.4 成员全局唯一归属:添加前查询 email/user_id_str 在所有未删除部门中的归属,如存在返回当前部门 ID

- [x] Task 3: Trae OpenAPI 客户端
  - [x] 3.1 token 获取与内存缓存(过期前 5 分钟刷新,1002 自动重试一次)
  - [x] 3.2 `listUsers(page, pageSize)` 透传分页
  - [x] 3.3 `queryUserModelUsage(startTime, endTime, emails, userIds)` — 单批 ≤ 100 人,超出自动分批
  - [x] 3.4 全局节流:5 QPS(读)/ 3 QPS(写),429 读 Retry-After 退避重试一次

- [x] Task 4: BFF 接口
  - [x] 4.1 本地鉴权中间件:口令校验,签发 session cookie/JWT
  - [x] 4.2 部门:`POST/GET/PATCH/DELETE /api/departments`,软删除 + 回收站 `GET /api/departments/trash` + `POST /api/departments/:id/restore`
  - [x] 4.3 成员:`POST/GET/DELETE /api/departments/:id/members`,添加时双重校验:(a) 邮箱在 Trae 成员列表 (b) 邮箱/user_id 不在任何未删除部门中,冲突时返回 409 + 当前归属部门名
  - [x] 4.4 Trae 成员搜索:`GET /api/trae/users?q=`,代理 listUsers 分页
  - [x] 4.5 账单:`GET /api/departments/:id/bill?start=&end=`,聚合用量,返回明细 + 按币种/模型分组合计(内置模型含金额,自定义模型仅 token)

- [x] Task 5: 账单聚合逻辑
  - [x] 5.1 拉部门成员 → 分批调用量用接口 → 合并
  - [x] 5.2 内置模型分组:按 (成员, model_name) 展示 tokens + amount{basic,pay_go,total,currency}
  - [x] 5.3 自定义模型分组:按 (成员, model_name) 仅展示 tokens,无金额字段
  - [x] 5.4 部门合计:Token 合计(所有来源)+ 金额合计(仅 Trae 来源,按 currency 分组求和 total_amount)

- [x] Task 6: 前端页面(frontend-design skill 产出)
  - [x] 6.1 登录页(口令)
  - [x] 6.2 主布局:左部门列表 + 右内容区(成员管理 / 账单视图 切换)
  - [x] 6.3 部门 CRUD 交互 + 回收站恢复入口
  - [x] 6.4 成员管理:搜索 Trae 成员下拉 + 手动邮箱输入、列表展示、移除;添加冲突时提示"已在部门 X"
  - [x] 6.5 账单视图:日期区间选择、合计卡片(分币种金额 + 总 token)、内置模型明细表(每模型 tokens+金额)、自定义模型表(仅 tokens)
  - [x] 6.6 错误态:限流提示、时间跨度超 180 天校验、Token 失效重登提示

- [x] Task 7: 端到端验证
  - [x] 7.1 启动脚本 `npm run dev` 同时起 server + vite
  - [x] 7.2 用 mock Trae 响应跑通:建部门 → 加成员 → 拉账单
  - [x] 7.3 429 / 1002 / 跨度超限 三类边界用例验证

# Task Dependencies

- Task 2 → Task 3 → Task 4(接口依赖 DAO 与 Trae 客户端)
- Task 5 依赖 Task 3 + Task 4
- Task 6 依赖 Task 4 接口契约确定(可并行起步,联调时对齐)
- Task 7 依赖全部
