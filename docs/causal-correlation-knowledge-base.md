# 因果相关性知识库（Causal Correlation KB）

本文定义 FinStar 的“因果相关性知识库”数据结构与查询接口，目标是把“相关性猜想”沉淀为可验证、可复盘、可筛选的标准化条目。

## 1) 接口

- `GET /api/causal/knowledge-base`

支持查询参数：

- `q`：关键词（匹配标题、因、逻辑、果、标签、资产类别）
- `asset`：资产类别过滤（支持逗号分隔），例如 `equity,crypto`
- `tag`：标签过滤（支持逗号分隔，模糊匹配）
- `direction`：方向过滤，如 `risk_on`、`risk_off`、`style_rotation`
- `minConfidence`：最小置信度（0~1）
- `limit`：返回条数（1~200，默认 50）

响应结构：

```json
{
  "total": 12,
  "items": [
    {
      "id": "kb_turnover_breakout_a_share",
      "title": "三市成交额放量是A股突破可持续性的关键验证",
      "cause": "指数突破关键阻力位但成交额不足",
      "logic": "价格突破若无资金增量配合，易形成假突破并快速回落。",
      "effect": "无量突破的延续性偏弱，有量共振更可靠。",
      "direction": "execution_rule",
      "assetClasses": ["equity", "flow", "technical"],
      "lagWindow": "0-3d",
      "timeHorizon": "1d-3w",
      "tags": ["三市成交额", "量价关系", "突破"],
      "conditions": [],
      "confounders": [],
      "invalidation": [],
      "verificationChecklist": [],
      "dataSources": [],
      "confidence": 0.8,
      "updatedAt": "2026-03-25"
    }
  ],
  "filters": {
    "q": "成交额",
    "asset": ["equity"],
    "tag": ["突破"],
    "direction": "execution_rule",
    "minConfidence": 0.6,
    "limit": 20
  }
}
```

## 2) 字段规范

- `id`：稳定 ID，建议前缀 `kb_`
- `title`：一句话规则名称
- `cause`：触发条件（因）
- `logic`：中间传导机制（链路）
- `effect`：结果（果）
- `direction`：策略方向/市场状态标签
- `assetClasses`：适用资产类别
- `lagWindow`：典型滞后窗口
- `timeHorizon`：有效观察周期
- `tags`：检索标签
- `conditions`：成立前提
- `confounders`：混杂项
- `invalidation`：失效条件
- `verificationChecklist`：验证清单
- `dataSources`：推荐数据源
- `confidence`：规则置信度（0~1）
- `updatedAt`：最近更新时间（`YYYY-MM-DD`）

## 3) 使用建议

- 作为“研究起点”，不是交易结论终点：每条规则必须走验证清单。
- 同一结论至少用两类证据交叉（价格行为 + 基本面/流动性/政策）。
- 当 `invalidation` 命中时，应快速降权或停用该规则，避免叙事惯性。

## 4) 示例查询

```bash
curl "http://localhost:8787/api/causal/knowledge-base?asset=equity&minConfidence=0.7&limit=10"
```

```bash
curl "http://localhost:8787/api/causal/knowledge-base?q=BTC&tag=ETF"
```
