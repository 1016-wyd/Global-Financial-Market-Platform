import express from "express"
import fetch from "node-fetch"
import dotenv from "dotenv"
import { createHash } from "node:crypto"
import { cachedAsync } from "../utils/requestCache.js"

dotenv.config()

const router = express.Router()

function parseScoreFromText(text) {
  const m = String(text || "").match(/(?:评分|score)[^\d]{0,6}(0(?:\.\d+)?|1(?:\.0+)?)/i)
  if (!m) return null
  const n = Number(m[1])
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : null
}

function computeFinalScore(parts) {
  let weightedScoreSum = 0
  let weightSum = 0
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (typeof part?.score !== "number" || part.available === false) continue
    const weight = Number(part.weight || 0)
    if (!Number.isFinite(weight) || weight <= 0) continue
    weightSum += weight
    weightedScoreSum += part.score * weight
  }
  if (!weightSum) return null
  const value = weightedScoreSum / weightSum
  return Number(value.toFixed(3))
}

// Fact Checker
const factCheck = async (text) => {
  let risk = 0
  if (text.includes("据说")) risk += 1
  if (text.includes("可能")) risk += 1

  if (risk === 0) return { status: "较可信", score: 0.8, available: true }
  if (risk === 1) return { status: "中等可信", score: 0.6, available: true }
  return { status: "低可信", score: 0.3, available: true }
}

// Logic Checker
const logicCheck = async (text) => {
  const apiKey = process.env.OPENAI_API_KEY
  
  if (!apiKey || apiKey === "你的API_KEY") {
    return {
      analysis: "未配置 OPENAI_API_KEY，逻辑检查未执行。",
      score: null,
      available: false,
      reason: "missing_openai_api_key",
    }
  }

  try {
    const controller = new AbortController()
    const timeoutMs = Number.parseInt(String(process.env.VALIDATOR_OPENAI_TIMEOUT_MS || "8000"), 10)
    const timer = setTimeout(() => controller.abort(), Number.isFinite(timeoutMs) ? Math.max(1500, timeoutMs) : 8000)
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "user",
            content: `请分析以下内容的逻辑并仅返回简短文本，末尾单独给出“评分:0-1”的一行。\n\n${text}\n\n输出：\n1. 是否有逻辑错误\n2. 是否存在因果错误\n3. 是否缺少前提\n4. 评分:0-1`
          }
        ]
      })
    }).finally(() => {
      clearTimeout(timer)
    })

    if (!response.ok) {
      return {
        analysis: `openai_http_${response.status}`,
        score: null,
        available: false,
        reason: "openai_http_error",
      }
    }
    
    const data = await response.json()
    if (data.choices && data.choices[0]) {
      const analysis = String(data.choices[0].message?.content || "")
      const parsedScore = parseScoreFromText(analysis)
      return {
        analysis,
        score: parsedScore,
        available: parsedScore !== null,
        reason: parsedScore === null ? "score_not_parsed" : undefined,
      }
    } else {
      throw new Error("Invalid response from OpenAI")
    }
  } catch (e) {
    return {
      analysis: e.message,
      score: null,
      available: false,
      reason: "openai_request_failed",
    }
  }
}

// Bias Checker
const biasCheck = async (text) => {
  const biasFlags = []
  if (text.includes("所有人")) biasFlags.push("过度泛化")
  if (text.includes("一定")) biasFlags.push("绝对化表达")

  if (biasFlags.length === 0) return { status: "偏见较低", score: 0.8, available: true }
  return { status: "存在偏见", bias: biasFlags, score: 0.4, available: true }
}

// Backtester
const runBacktest = async (text) => {
  return {
    available: false,
    score: null,
    status: "未执行",
    reason: "backtest_requires_explicit_rules_and_historical_data",
    note: "当前输入缺少可复现的交易规则、标的、时间范围与历史数据约束，未生成伪造回测结果。",
    input_preview: String(text || "").slice(0, 80),
  }
}

// Main Analyze Route
router.post("/analyze", async (req, res) => {
  try {
    const { text, enable_backtest = false } = req.body
    const forceRefresh = String(req.query.refresh || req.body?.refresh || "") === "1"
    
    if (!text) {
      return res.status(400).json({ error: "Text is required" })
    }

    const normalizedText = String(text).trim().slice(0, 8000)
    const backtestEnabled = Boolean(enable_backtest)
    const requestHash = createHash("sha1")
      .update(JSON.stringify({ normalizedText, backtestEnabled }))
      .digest("hex")
      .slice(0, 24)
    const cacheKey = `validator_analyze:${requestHash}`

    const runAnalysis = async () => {
      const [fact, logic, bias] = await Promise.all([
        factCheck(normalizedText),
        logicCheck(normalizedText),
        biasCheck(normalizedText),
      ])

      let backtest = null
      if (backtestEnabled) backtest = await runBacktest(normalizedText)

      const finalScore = computeFinalScore([
        { score: fact.score, available: fact.available, weight: 0.3 },
        { score: logic.score, available: logic.available, weight: 0.3 },
        { score: bias.score, available: bias.available, weight: 0.2 },
        { score: backtest?.score, available: backtest?.available, weight: 0.2 },
      ])

      return {
        fact,
        logic,
        bias,
        backtest,
        final_score: finalScore,
        meta: {
          score_complete: finalScore !== null,
        },
      }
    }

    const payload = forceRefresh
      ? await runAnalysis()
      : await cachedAsync(
          cacheKey,
          { ttlMs: 60000, ttlOnEmptyMs: 1500, cacheEmpty: false, maxEntries: 512 },
          runAnalysis,
        )

    res.json({
      ...payload,
      meta: {
        ...(payload.meta || {}),
        generatedAt: new Date().toISOString(),
      },
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

export default router
