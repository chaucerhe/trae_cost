# Checklist

## 数据模型
- [x] departments 表含软删除字段 deleted_at,正常查询自动过滤已删除记录
- [x] department_members 表含软删除字段,删除部门时级联软删成员
- [x] 部门 name 在未删除记录中唯一(应用层校验,回收站内可重名)
- [x] 回收站可列出已删除部门并支持恢复
- [x] 成员唯一归属:添加成员时校验该邮箱/user_id 不在任何未删除部门中(全局唯一,非部门内唯一)

## Trae OpenAPI 集成
- [x] access_token 内存缓存,过期前 5 分钟主动刷新
- [x] 收到 code=1002 自动重新取 token 并重试一次
- [x] 读接口节流 5 QPS,写接口 3 QPS(单应用凭据全局)
- [x] 收到 429 / code=64290 读 Retry-After 等待后重试一次
- [x] listUsers 透传分页,page_size 默认 100
- [x] queryUserModelUsage 单批 > 100 人自动分批,合并结果
- [x] Trae 凭据(app_id/app_secret)仅存服务端 env,不返回前端

## BFF 接口
- [x] 本地口令鉴权中间件生效,未登录请求 401
- [x] 部门 CRUD 全部走软删除
- [x] 添加部门成员时校验邮箱在 Trae 成员列表(防止脏数据)
- [x] 账单接口校验时间跨度 ≤ 180 天,超限返回明确错误
- [x] 账单接口并行调用量用接口,合并去重

## 账单口径
- [x] 内置模型(model_source=Trae):按模型逐行展示 input/output tokens + 金额(basic/pay_go/total)
- [x] 自定义模型(model_source=Custom):仅按模型展示 token 总数,不展示金额(金额字段在响应中不返回)
- [x] 金额按 currency(CNY/USD)分组汇总,不混合
- [x] 部门合计金额 = 各内置模型 total_amount 按币种分别求和
- [x] 部门合计 Token = 所有来源 input+output 求和
- [x] 时间戳单位正确:join_time 毫秒,start_time/end_time 秒
- [x] user_id 按 string 处理(避免 JS 精度丢失)

## 前端
- [x] 使用 frontend-design skill 产出页面,浅色现代风格
- [x] 部门列表 + 成员管理 + 账单视图三区联动
- [x] 时间区间选择器默认值合理(如本月)
- [x] 成员明细表支持按 token/金额列排序
- [x] 合计卡片按币种分别展示总额
- [x] 错误态:429/1002/超限/网络错误有明确文案

## 部署与配置
- [x] env 含 TRAPE_APP_ID / TRAPE_APP_SECRET / TRAE_HOST / ADMIN_PASSWORD / PORT / DB_PATH
- [x] TRAE_HOST 默认 https://console.enterprise.trae.cn,可被企业专属域名覆盖
- [x] `npm run dev` 单命令起前后端
- [x] SQLite 文件可指定路径,不进 git

## 范围合规
- [x] 不含 SSO/LDAP
- [x] 不含部门层级
- [x] 不含 quota / audit 接口
- [x] 不含汇率换算
- [x] 不含多租户
