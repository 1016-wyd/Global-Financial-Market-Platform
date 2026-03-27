import express from "express"
import dotenv from "dotenv"
import fetch from "node-fetch"
import { createHash } from "node:crypto"
import { causalOptionCatalog, listAnalysisMethods, listCausalCorrelationKnowledgeBase } from "../services/causalCatalog.js"
import { cachedAsync } from "../utils/requestCache.js"

const router = express.Router()
dotenv.config()

function labelsOf(items) {
  const out = []
  for (let i = 0; i < items.length; i++) {
    const label = String(items[i]?.label || "").trim()
    if (!label) continue
    out.push(label)
  }
  return out
}

function methodNames(methods) {
  const out = new Array(methods.length)
  for (let i = 0; i < methods.length; i++) out[i] = String(methods[i]?.name || "")
  return out
}

function methodNamesWithCategory(methods) {
  const out = new Array(methods.length)
  for (let i = 0; i < methods.length; i++) {
    const m = methods[i]
    out[i] = `${m.name}(${m.category})`
  }
  return out
}

function formatSelectedOptions(items, catalogKey) {
  const catalog = Array.isArray(causalOptionCatalog?.[catalogKey]) ? causalOptionCatalog[catalogKey] : []
  const map = new Map()
  for (let i = 0; i < catalog.length; i++) {
    const item = catalog[i]
    map.set(item.id, item)
  }
  const out = []
  const list = Array.isArray(items) ? items : []
  for (let i = 0; i < list.length; i++) {
    const matched = map.get(String(list[i]))
    if (matched) out.push(matched)
  }
  return out
}

function buildContextSummary(context) {
  const sources = formatSelectedOptions(context?.informationSources, "informationSources")
  const concepts = formatSelectedOptions(context?.marketConcepts, "marketConcepts")
  const indicators = formatSelectedOptions(context?.technicalIndicators, "technicalIndicators")
  const roles = formatSelectedOptions(context?.participantRoles, "participantRoles")
  const sourceLabels = labelsOf(sources)
  const conceptLabels = labelsOf(concepts)
  const indicatorLabels = labelsOf(indicators)
  const roleLabels = labelsOf(roles)
  const summaryParts = []
  if (sourceLabels.length) summaryParts.push(`信息源：${sourceLabels.join("、")}`)
  if (conceptLabels.length) summaryParts.push(`市场概念：${conceptLabels.join("、")}`)
  if (indicatorLabels.length) summaryParts.push(`技术/市场指标：${indicatorLabels.join("、")}`)
  if (roleLabels.length) summaryParts.push(`分析视角：${roleLabels.join("、")}`)
  const customNotes = String(context?.customNotes || "").trim()
  if (customNotes) summaryParts.push(`补充约束：${customNotes}`)

  return {
    sources,
    concepts,
    indicators,
    roles,
    sourceLabels,
    conceptLabels,
    indicatorLabels,
    roleLabels,
    summaryText: summaryParts.join("；"),
  }
}

function buildDeterministicAnalysis({ input, inputType, methods, contextSummary }) {
  const sourceLabels = contextSummary.sourceLabels
  const conceptLabels = contextSummary.conceptLabels
  const indicatorLabels = contextSummary.indicatorLabels
  const roleLabels = contextSummary.roleLabels
  const methodLabelList = methodNames(methods)
  const chain = [
    { step: "范围定义", result: `识别输入类型为 ${inputType || "text"}，问题核心围绕“${String(input).slice(0, 48)}”展开。` },
    { step: "信息源校验", result: sourceLabels.length ? `优先参考 ${sourceLabels.join("、")} 的数据口径，并交叉验证一致性。` : "当前未指定信息源，建议先补充权威数据口径后再做强结论。" },
    { step: "市场结构拆解", result: conceptLabels.length ? `用 ${conceptLabels.join("、")} 框架拆分宏观主导、板块传导和个股执行层。` : "先区分宏观、行业、个股三个层级，避免把大面噪音误判成个股逻辑。" },
    { step: "指标验证", result: indicatorLabels.length ? `用 ${indicatorLabels.join("、")} 验证趋势强度、资金活跃度和风险偏好。` : "补充量能、三市成交额和全球指数可显著提高验证质量。" },
    { step: "方法执行", result: `已调用 ${methodLabelList.join("、")}，用于归因、验证和情景推演。` },
  ]

  const conclusion = roleLabels.length
    ? `从 ${roleLabels.join("、")} 视角看，当前更适合先确认数据一致性与量价结构，再决定是顺势参与、等待黄金坑，还是规避游资陷阱。`
    : "建议先确认宏观驱动是否改变基本面，再用量能和指数联动判断趋势强弱，避免单条消息直接下结论。"

  const verification = indicatorLabels.length
    ? `验证路径建议按“权威信息源 → 量能/三市成交额 → 全球指数联动 → 财报/公告/研报”顺序执行，重点核对 ${indicatorLabels.join("、")} 是否共振。`
    : "验证路径建议按“权威信息源 → 量能/三市成交额 → 全球指数联动 → 财报/公告/研报”顺序执行。"

  return {
    summary: `${contextSummary.summaryText ? `${contextSummary.summaryText}。` : ""}系统已按所选方法对输入进行结构化拆解，并生成因果、验证与执行建议。`,
    causalChain: chain,
    conclusion,
    verification,
    methodsUsed: methodLabelList,
    contextUsed: {
      sources: sourceLabels,
      concepts: conceptLabels,
      indicators: indicatorLabels,
      roles: roleLabels,
    },
    llmEnhanced: false,
  }
}

async function buildOpenAIAnalysis({ input, inputType, methods, contextSummary }) {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey || apiKey === "你的API_KEY") return null

  const prompt = [
    "你是一个金融因果分析助手。请基于给定输入、所选分析方法和研究选项，输出 JSON。",
    "JSON 字段必须包含：summary(string), causalChain(array<{step,result}>), conclusion(string), verification(string)。",
    "要求：",
    "1. 明确区分宏观主导、板块传导、个股执行。",
    "2. 若提到黄金坑、游资、量能、三市成交额、全球指数，要说明它们在验证中的作用。",
    "3. 不要编造具体事实；若信息不足，要写成“需验证”。",
    `输入类型: ${inputType || "text"}`,
    `输入内容: ${input}`,
    `分析方法: ${methodNamesWithCategory(methods).join("；")}`,
    `研究上下文: ${contextSummary.summaryText || "未额外指定"}`,
  ].join("\n")

  try {
    const controller = new AbortController()
    const timeoutMs = Number.parseInt(String(process.env.CAUSAL_OPENAI_TIMEOUT_MS || "8000"), 10)
    const timer = setTimeout(() => controller.abort(), Number.isFinite(timeoutMs) ? Math.max(1500, timeoutMs) : 8000)
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: prompt }],
      }),
    }).finally(() => {
      clearTimeout(timer)
    })
    if (!response.ok) return null
    const data = await response.json()
    const content = String(data?.choices?.[0]?.message?.content || "")
    if (!content) return null
    const parsed = JSON.parse(content)
    if (!parsed || typeof parsed !== "object") return null
    const causalChain = []
    if (Array.isArray(parsed.causalChain)) {
      for (let i = 0; i < parsed.causalChain.length && causalChain.length < 8; i++) {
        const x = parsed.causalChain[i]
        const step = String(x?.step || "")
        const result = String(x?.result || "")
        if (!step || !result) continue
        causalChain.push({ step, result })
      }
    }
    const methodLabelList = methodNames(methods)
    return {
      summary: String(parsed.summary || ""),
      causalChain,
      conclusion: String(parsed.conclusion || ""),
      verification: String(parsed.verification || ""),
      methodsUsed: methodLabelList,
      contextUsed: {
        sources: contextSummary.sourceLabels,
        concepts: contextSummary.conceptLabels,
        indicators: contextSummary.indicatorLabels,
        roles: contextSummary.roleLabels,
      },
      llmEnhanced: true,
    }
  } catch {
    return null
  }
}

router.get("/methods", (req, res) => {
  res.json({ methods: listAnalysisMethods(), catalog: causalOptionCatalog })
})

router.get("/knowledge-base", (req, res) => {
  const response = listCausalCorrelationKnowledgeBase({
    q: req.query.q,
    asset: req.query.asset,
    tag: req.query.tag,
    direction: req.query.direction,
    minConfidence: req.query.minConfidence,
    limit: req.query.limit,
  })
  res.json(response)
})

router.post("/analyze", async (req, res) => {
  const { input, inputType, selectedMethods, analysisContext } = req.body
  const forceRefresh = String(req.query.refresh || req.body?.refresh || "") === "1"
  
  if (!input) {
    return res.status(400).json({ error: "Input is required" })
  }

  const selected = []
  if (Array.isArray(selectedMethods)) {
    for (let i = 0; i < selectedMethods.length; i++) selected.push(String(selectedMethods[i]))
  }
  if (selected.length === 0) {
    return res.status(400).json({ error: "At least one method must be selected" })
  }
  const allMethods = listAnalysisMethods()
  const methodById = new Map()
  const methodByName = new Map()
  for (let i = 0; i < allMethods.length; i++) {
    const method = allMethods[i]
    methodById.set(method.id, method)
    methodByName.set(method.name, method)
  }
  const methods = []
  for (let i = 0; i < selected.length; i++) {
    const key = selected[i]
    const method = methodById.get(key) || methodByName.get(key)
    if (method) methods.push(method)
  }

  if (methods.length === 0) {
    return res.status(400).json({ error: "Selected methods are invalid" })
  }

  const contextSummary = buildContextSummary(analysisContext)
  const requestHash = createHash("sha1")
    .update(JSON.stringify((() => {
      const methodIds = new Array(methods.length)
      for (let i = 0; i < methods.length; i++) methodIds[i] = String(methods[i].id || methods[i].name)
      return {
        input: String(input).trim().slice(0, 8000),
        inputType: String(inputType || "text"),
        methods: methodIds,
        context: contextSummary.summaryText,
      }
    })()))
    .digest("hex")
    .slice(0, 24)
  const cacheKey = `causal_analyze:${requestHash}`

  const runAnalysis = async () => {
    const llmResult = await buildOpenAIAnalysis({ input, inputType, methods, contextSummary })
    const fallbackResult = buildDeterministicAnalysis({ input, inputType, methods, contextSummary })
    return llmResult || fallbackResult
  }
  const result = forceRefresh
    ? await runAnalysis()
    : await cachedAsync(
        cacheKey,
        { ttlMs: 60000, ttlOnEmptyMs: 1500, cacheEmpty: false, maxEntries: 512 },
        runAnalysis,
      )

  res.json({
    result,
    meta: {
      llmEnhanced: Boolean(result.llmEnhanced),
      methodCount: methods.length,
    },
  })
})

export default router
