# 信息源接入指南（防虚假源 + 快速排查）

## 1) 为什么“新信息源添加不了”

常见不是“你填错了”，而是接入链路缺一环：

- 后端没有对应 adaptor：只填 URL/KEY 但代码没实现解析。
- 认证方式不匹配：`Bearer`、`x-api-key`、`cookie` 混用导致 401/403。
- 源站反爬：需要特定 `User-Agent`、`Referer`、签名或动态参数。
- 数据格式不统一：A 源返回 `timestamp`，B 源返回 `time`，未做 normalize。
- 频控触发：免费套餐 QPS 太低，批量轮询会被封。
- 网络策略限制：部署环境无法访问外网或 DNS 被拦截。
- 源可信度不足：同一事件多源冲突，系统被风控规则拒绝入库。

## 2) 你现在直接要填的两个文件

- API清单模板（业务字段）：[source-api-checklist-template.csv](/Users/yangyang/Downloads/全球金融行情平台/docs/source-api-checklist-template.csv)
- 环境变量模板（系统键名）：[.env.sources.example](/Users/yangyang/Downloads/全球金融行情平台/app/backend/.env.sources.example)

## 3) 填写顺序（建议）

1. 先填 `P0/P1` 且 `trust_tier=T1/T2` 的源（官方、交易所、监管、主流商业 API）。
2. 每个源至少填写：`api_base_url`、`api_path`、`auth_type`、`api_key_or_token`、`fields_needed`。
3. `cross_verify_with` 必填，至少指定 1 个交叉验证源。
4. `enabled` 先设为 `false`，跑通验证后再改 `true`。

### 建议直接启用的 Starter Pack（公开优先，工作量最小）

- `worldbank`（世界银行）
- `oecd`
- `sec`（EDGAR）
- `hkex`（RSS）
- `vix`（CBOE CSV）
- `ecb`
- `gdelt`（新闻补充，低权重）
- `fred`（你项目已内置调用）

这 8 个里，大部分公开可用，不需要你当天注册大量账号。

## 4) 反虚假信息准入规则（建议）

- T1（官方/交易所）可单源入库。
- T2（商业终端）需与 T1 或同级源一致才入库。
- T3（聚合/媒体）不能直接驱动交易信号，只能做辅助特征。
- 同一事件冲突时，按 `T1 > T2 > T3` 决策，保留冲突证据。

## 5) 你填完后我可以继续做什么

- 按你填写结果自动生成 adaptor 清单（先接 P0）。
- 给每个源加健康检查和失败告警（401、429、超时、格式错误）。
- 把通过验证的源挂到统一接口：`/api/v1/*`。

## 6) 新增“减工作量”接口（已可用）

- `GET /api/source-onboarding/workload-plan`
  - 自动分三阶段：
  - `phase1_no_registration`：免注册、可先接
  - `phase2_public_but_need_fix`：公开源但配置不完整
  - `phase3_need_key_registration`：需要 key 的商业源
- `GET /api/source-onboarding/diagnostics`
  - 快速定位为什么接不上
- `POST /api/source-onboarding/probe`
  - 单源连通探测，直接看 401/403/超时
- `GET /api/source-onboarding/fix-template`
  - 自动生成修复模板：
  - `templates.csvPatch`：可合并回清单 CSV 的修复行
  - `templates.envAppend`：可追加到 `.env` 的变量建议

## 7) 一站式聚合接口（前端只调一个）

- `GET /api/v1/public-data-hub`
  - 仅聚合：`enabled=true` + `auth_type=none` 的公开源
  - 默认仅返回 `T1/T2`（`T3` 默认排除）

常用参数：

- `limit`：最多拉取多少个源（默认 24）
- `timeout_ms`：单源超时（默认 7000）
- `cache_ttl_ms`：结果缓存（默认 90000）
- `layer`：按 `大面|中面|小面` 过滤
- `min_trust_tier`：`T1|T2|T3`（默认 `T2`）
- `include_t3=1`：包含 T3 媒体聚合源
- `refresh=1`：强制刷新

## 8) 低算力因子接口

- `GET /api/v1/factors/lite`
  - 输入：`asset`、`min_confidence`、`min_trust_tier`、`include_t3`
  - 输出：规则提取后的可交易因子卡片（新闻/研报/日历）
  - 目标：低算力快速筛选与随时调用，不依赖高成本模型推理
