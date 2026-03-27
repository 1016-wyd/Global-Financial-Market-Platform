export const marketSummaryCache = {
  data: null,
  generatedAt: 0,
  lastError: null,
  lastSuccessAt: 0,
  lastFailureAt: 0,
  stats: {
    quoteStatus: {},
    turnoverSource: null,
    fetchTimeoutMs: null,
  },
}

export const macroSummaryCache = {
  data: null,
  generatedAt: 0,
  lastError: null,
  lastSuccessAt: 0,
  lastFailureAt: 0,
  stats: {
    sourceStatus: null,
    availabilitySummary: null,
  },
}

export function getMarketSummaryCacheState() {
  return {
    hasData: Boolean(marketSummaryCache.data),
    generatedAt: marketSummaryCache.generatedAt || null,
    lastError: marketSummaryCache.lastError || null,
    lastSuccessAt: marketSummaryCache.lastSuccessAt || null,
    lastFailureAt: marketSummaryCache.lastFailureAt || null,
    stats: marketSummaryCache.stats,
  }
}

export function getMacroSummaryCacheState() {
  return {
    hasData: Boolean(macroSummaryCache.data),
    generatedAt: macroSummaryCache.generatedAt || null,
    lastError: macroSummaryCache.lastError || null,
    lastSuccessAt: macroSummaryCache.lastSuccessAt || null,
    lastFailureAt: macroSummaryCache.lastFailureAt || null,
    stats: macroSummaryCache.stats,
  }
}
