# 部门成本看板 Spec

## Why

TRAE 企业版 OpenAPI 当前只暴露成员级别的 Token 用量与扣费金额,客户实际需要按"部门"维度核算成本。系统无部门概念,需在 Trae 之上做一层薄封装:管理员在 Web 页面维护「部门 → 成员(TRADE 账号)」映射,按时间区间拉取部门账单,展示成员花费与部门合计。

## What Changes

- 新增 Web 应用(前端 + 后端 BFF),独立于 Trae 控制台
- 后端 BFF 封装 Trae OpenAPI 三件事:换 token、查成员列表、查成员模型用量
- 数据模型:部门 + 部门成员关联(软删除,可追溯)
- 部门 CRUD,部门成员增删
- 按时间区间拉取部门账单:成员明细 + 部门合计,支持按模型/模型类型/币种分组
- 鉴权:本地账号口令(单租户管理员),Trape OpenAPI 凭据存服务端

## Impact

- Affected specs: 无(全新项目)
- Affected code: 全新仓库 `cost_ctl/`
- 外部依赖: Trae 企业版 OpenAPI(需客户提供 `app_id` / `app_secret`,权限至少含 `users:read` + `statistics:read`)

## ADDED Requirements

### Requirement: 部门管理

系统 SHALL 提供部门的创建、查询、更新、删除能力,删除走软删除(回收站)。

#### Scenario: 创建部门
- **WHEN** 管理员提交部门名称(必填,唯一)
- **THEN** 创建部门记录,返回部门 ID

#### Scenario: 删除部门
- **WHEN** 管理员删除部门
- **THEN** 部门进入回收站,关联成员关系一并标记删除,可在回收站恢复

### Requirement: 部门成员管理

系统 SHALL 支持为部门添加/移除成员,成员以 Trae 账号(邮箱或 user_id)为唯一标识。

#### Scenario: 添加成员
- **WHEN** 管理员在部门下添加成员(输入邮箱或从 Trae 成员列表搜索选择)
- **THEN** 校验该成员存在 Trae 成员列表中,建立部门-成员关联

#### Scenario: 成员唯一归属
- **WHEN** 管理员尝试将某成员加入部门 B,而该成员已在部门 A 中
- **THEN** 拒绝操作,返回错误"该成员已属于部门 A,如需调整请先从 A 移除"
- **约束**: 同一成员同一时间仅属一个部门(非矩阵式组织)

### Requirement: Trae OpenAPI 集成

系统 SHALL 通过 BFF 代理调用 Trae OpenAPI,凭据不暴露到前端。

#### Scenario: Token 缓存
- **WHEN** 调用业务接口
- **THEN** 复用缓存的 access_token,过期前 5 分钟自动刷新,过期码 1002 触发一次重试

#### Scenario: 限流退避
- **WHEN** 收到 429 / code 64290
- **THEN** 读取 `Retry-After` 头,等待后重试一次;批量查用量时按 5 QPS 节流(单应用凭据全局)

### Requirement: 部门账单查询

系统 SHALL 按时间区间(start_time / end_time,Unix 秒)拉取部门成员用量并汇总。

#### Scenario: 拉取账单
- **WHEN** 管理员选择部门 + 开始/结束时间(跨度 ≤ 180 天)
- **THEN** 并行调用 `/statistics/user-model-usage`,按邮箱/uid 批量(单次 ≤ 100 人,超出分批)
- **THEN** 返回成员明细(每成员每模型 input/output tokens、金额)+ 部门合计

#### Scenario: 金额与 Token 口径
- **WHEN** 汇总账单
- **THEN** **内置模型(model_source=Trae)**:按模型逐个展示 input/output tokens + 金额(basic/pay_go/total),并提供该币种的部门合计
- **THEN** **自定义模型(model_source=Custom)**:仅按模型展示 input/output token 总数,**不展示金额**(OpenAPI 不返回 Custom 金额)
- **THEN** 按币种 CNY/USD 分组汇总金额,不混合
- **THEN** 部门合计 = 各内置模型 total_amount 按币种分别求和;Token 合计 = 所有来源 input+output 求和

### Requirement: 前端界面(frontend-design)

使用 `frontend-design` skill 产出页面,现代专业风格,浅色方案。

- 部门列表页:左侧部门树/列表,右侧选中部门的成员管理 + 账单操作
- 成员管理:添加(搜索 Trae 成员 + 手动输入邮箱)、移除、批量操作
- 账单视图:时间区间选择器、成员明细表(可排序)、合计卡片(按模型/按币种)、可选按模型类型(Chat/CUE)筛选
- 回收站入口:恢复已删除部门

## 待确认假设(请你确认)

1. **部署形态**:单租户本地部署(一个 BFF 实例服务一个企业),不做 SaaS 多租户。✅ 默认假设
2. **技术栈**:后端 Node.js + Express,前端原生 HTML/JS + Vite(符合你 user_profile)。✅ 默认假设
3. **数据存储**:SQLite(软删除 + 单文件零运维)。需要 MySQL/PG 请说。
4. **本地鉴权**:单一管理员口令(env 注入),无多用户/SSO。需要更复杂请说。
5. **成员唯一归属**:同一成员同一时间仅属一个部门,跨部门需先移除再加入。✅ 已确认
6. **凭据来源**:已提供 `trae_B6s63eeLNEWIyuyAwNfEMXFM` / `70e9250ad5d0494ccffbfe32647c7438`,存入 `.env`(不入 git),前端不存。✅ 已确认
7. **TRAE 控制台域名**:默认 `https://console.enterprise.trae.cn`,企业专属域名通过 env 覆盖。✅ 默认假设

## 范围外(明确不做)

- 不做 SSO / LDAP 集成
- 不做部门层级(父子部门)
- 不做用量配额管理(quota 接口在 OpenAPI 里但本期不接)
- 不做审计日志(audit 接口本期不接)
- 不做实时推送,全部主动查询
- 不做汇率换算
- 不做多租户
