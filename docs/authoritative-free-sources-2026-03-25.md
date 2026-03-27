# 权威免费信息源清单（2026-03-25）

目标：优先“官方/交易所/监管”来源，尽量满足免费与高时效。  
说明：完全同时满足“权威+实时+免费”的源并不多，以下按可用性筛选。

## A. 强推荐（免费 + 权威 + 高时效）

| 来源 | 类型 | 时效 | 鉴权 | 入口 |
|---|---|---|---|---|
| SEC EDGAR `data.sec.gov` | 监管/公司披露 | 实时更新（秒级到分钟） | 无需 key | https://www.sec.gov/edgar/sec-api-documentation |
| US Treasury FiscalData | 官方财政/利率/债务 | 日更到高频（按数据集） | 无需 key | https://fiscaldata.treasury.gov/api-documentation/ |
| ECB Data API | 央行官方统计 | 按发布节奏更新 | 无需 key | https://data.ecb.europa.eu/help/api/data |
| OECD Data API | 国际组织宏观数据 | 按发布节奏更新 | 无需 key（有速率限制） | https://www.oecd.org/en/data/insights/data-explainers/2024/09/api.html |
| BIS SDMX API | 国际清算银行统计 | 按发布节奏更新 | 无需 key | https://data.bis.org/help/tools |
| World Bank Indicators API | 国际组织指标 | 按发布节奏更新 | 无需 key | https://datahelpdesk.worldbank.org/knowledgebase/articles/889392-about-the-indicators-api-documentation |
| BLS Public API | 美国劳工统计 | 按发布节奏更新 | 公开可用 | https://www.bls.gov/bls/api_features.htm |
| HKEX RSS Feeds | 交易所公告/新闻 | 准实时（RSS） | 无需 key | https://www.hkex.com.hk/Services/RSS-Feeds?sc_lang=en |

## B. 强推荐（免费但部分需 key）

| 来源 | 类型 | 时效 | 鉴权 | 入口 |
|---|---|---|---|---|
| FRED API | 宏观时间序列聚合 | 高频至月度（按序列） | 需免费 key | https://fred.stlouisfed.org/docs/api/fred/ |
| EIA API v2 | 美国能源官方数据 | 小时/日/周（按数据集） | 需免费 key | https://www.eia.gov/opendata/documentation.php |

## C. 可作为实时补充（交易所官方市场数据）

| 来源 | 类型 | 时效 | 鉴权 | 入口 |
|---|---|---|---|---|
| OKX Market/Public Data API | 交易所行情/公共数据 | 实时 | 市场数据接口无需鉴权 | https://www.okx.com/docs-v5/en |
| Kraken Market Data API | 交易所行情/盘口/成交 | 实时 | 公共市场数据接口可直接调用 | https://docs.kraken.com/api/docs/category/rest-api/market-data/ |
| Coinbase Exchange Market Data | 交易所行情 | 实时 | 公共市场数据接口可用 | https://docs.cdp.coinbase.com/exchange/docs/rest-requests |

## D. 高频事件流（免费官方 RSS）

| 来源 | 类型 | 时效 | 入口 |
|---|---|---|---|
| Federal Reserve RSS | 货币政策/统计公告 | 准实时 | https://www.federalreserve.gov/feeds/feeds.htm |
| Fed DDP Announcements RSS | 数据发布变更 | 准实时 | https://www.federalreserve.gov/feeds/datadownload.html |
| BIS Release RSS | 统计发布日历 | 准实时 | https://data.bis.org/feed.xml |

## E. 质量门禁建议（避免虚假源）

1. 交易信号只允许 `T1/T2` 源（官方、监管、交易所、头部机构 API）。
2. `T3`（媒体聚合）只做辅助特征，不直接触发交易动作。
3. 关键事件至少双源一致：官方源 + 国际组织或交易所源。
4. 记录每条数据的 `source_url / asOf / confidence / cross_verify_with`。
