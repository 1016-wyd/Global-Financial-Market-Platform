import { useState, useEffect, useCallback, useRef, useMemo } from "react"
import { TrendingUp, Clock, Activity, Bell, BellOff, Volume2, VolumeX, X, Cloud, Copy, User, LogOut, Sun, Moon, Leaf, Monitor } from "lucide-react"
import { io, type Socket } from "socket.io-client"
import {
  defaultAssets, type MarketAsset, type AbnormalAlert,
  generateAlertFromPriceChange,
  requestNotificationPermission, sendDesktopNotification, defaultAlerts,
  simulatePriceUpdate,
} from "./data/market-data"
import MarketTab from "./components/MarketTab"
import AnalysisTab from "./components/AnalysisTab"
import DashboardTab from "./components/DashboardTab"
import MacroTab from "./components/MacroTab"
import AnalysisEngineTab from "./components/AnalysisEngineTab"
import PublicHubTab from "./components/PublicHubTab"
import DataSourcesTab from "./components/DataSourcesTab"
import { I18nProvider, useI18n } from "./lib/i18n"

const BASE_TABS = [
  { id: "market", icon: "📊", labelKey: "tab.market" },
  { id: "sentiment", icon: "🎯", labelKey: "tab.sentiment" },
  { id: "news", icon: "📰", labelKey: "tab.news" },
  { id: "macro", icon: "🏛️", labelKey: "tab.macro" },
  { id: "publichub", icon: "🧭", labelKey: "tab.publichub" },
  { id: "analysis", icon: "🧠", labelKey: "tab.analysis" },
  { id: "indicator", icon: "📈", labelKey: "tab.indicator" },
  { id: "corr", icon: "🧠", labelKey: "tab.corr" },
  { id: "strategy", icon: "⚡", labelKey: "tab.strategy" },
]

function getStoredAssets(): MarketAsset[] {
  try {
    const stored = localStorage.getItem("finscope_assets")
    if (stored) return JSON.parse(stored)
  } catch { /* ignore */ }
  return [...defaultAssets]
}

function getStoredAssetsUpdatedAt(): number {
  try {
    const raw = localStorage.getItem("finscope_assets_updated_at")
    if (!raw) return 0
    const n = Number(raw)
    return Number.isFinite(n) ? n : 0
  } catch {
    return 0
  }
}

function getOrCreateProfileId(): string {
  try {
    const fromUrl = new URL(window.location.href).searchParams.get("profileId")
    if (fromUrl && /^[a-zA-Z0-9_-]{3,64}$/.test(fromUrl)) {
      localStorage.setItem("finscope_profile_id", fromUrl)
      return fromUrl
    }
  } catch {}
  try {
    const existing = localStorage.getItem("finscope_profile_id")
    if (existing && /^[a-zA-Z0-9_-]{3,64}$/.test(existing)) return existing
  } catch {}
  const id = (globalThis.crypto && "randomUUID" in globalThis.crypto)
    ? (globalThis.crypto as Crypto).randomUUID()
    : `p_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || `p_${Date.now()}`
  try { localStorage.setItem("finscope_profile_id", safe) } catch {}
  return safe
}

function getDeveloperModeEnabled(): boolean {
  try {
    const url = new URL(window.location.href)
    const raw = String(url.searchParams.get("dev") || url.searchParams.get("developer") || "").trim().toLowerCase()
    if (raw === "1" || raw === "true") {
      localStorage.setItem("finstar_dev_mode", "1")
      return true
    }
    if (raw === "0" || raw === "false") {
      localStorage.setItem("finstar_dev_mode", "0")
      return false
    }
  } catch {}
  try {
    const stored = localStorage.getItem("finstar_dev_mode")
    if (stored === "1") return true
    if (stored === "0") return false
  } catch {
    // ignore
  }
  try {
    const host = String(window.location.hostname || "").toLowerCase()
    if (host === "localhost" || host === "127.0.0.1") return true
  } catch {}
  return false
}

function LogoMark() {
  const [failed, setFailed] = useState(false)
  const [fallbackSvg, setFallbackSvg] = useState(false)

  if (failed) {
    return (
      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center shadow-[0_4px_24px_rgba(99,102,241,0.35)] relative">
        <TrendingUp className="w-5 h-5 text-white" />
        <div className="absolute -inset-0.5 rounded-[14px] bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 opacity-25 blur-[10px] -z-10" />
      </div>
    )
  }

  if (fallbackSvg) {
    return (
      <div className="w-[56px] h-[56px] sm:w-[72px] sm:h-[72px] rounded-[22px] sm:rounded-[26px] overflow-hidden bg-gradient-to-br from-black via-[#0a0b14] to-black">
        <img
          src="/finstar-logo.svg?v=2"
          width={72}
          height={72}
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
          alt="FinStar"
        />
      </div>
    )
  }

  return (
    <div className="w-[56px] h-[56px] sm:w-[72px] sm:h-[72px] rounded-[22px] sm:rounded-[26px] overflow-hidden bg-gradient-to-br from-black via-[#0a0b14] to-black">
      <img
        src="/finstar-logo.png?v=3"
        width={72}
        height={72}
        onError={() => setFallbackSvg(true)}
        className="w-full h-full object-cover"
        alt="FinStar"
      />
    </div>
  )
}

interface ToastNotification {
  id: string
  title: string
  body: string
  severity: "high" | "medium" | "low"
  timestamp: number
  exiting?: boolean
}

function MainApp() {
  const { lang, setLang, t } = useI18n()
  const localOnly = true
  const [developerMode] = useState<boolean>(() => getDeveloperModeEnabled())
  const tabs = developerMode
    ? [...BASE_TABS, { id: "developer", icon: "🛠️", labelKey: "tab.developer" }]
    : BASE_TABS
  const [themeMode, setThemeMode] = useState<"auto" | "dark" | "light" | "green">(() => {
    try {
      const v = String(localStorage.getItem("finstar_theme_mode") || "").trim()
      if (v === "dark" || v === "light" || v === "green" || v === "auto") return v
    } catch {}
    return "auto"
  })
  const [activeTab, setActiveTab] = useState("market")
  const [time, setTime] = useState("")
  const [assets, setAssets] = useState<MarketAsset[]>(getStoredAssets)
  const [selectedAsset, setSelectedAsset] = useState<MarketAsset | null>(() => assets[0] || null)
  const [alerts, setAlerts] = useState<AbnormalAlert[]>(defaultAlerts)
  const [isLive, setIsLive] = useState(true)
  const [notificationsEnabled, setNotificationsEnabled] = useState(false)
  const [toasts, setToasts] = useState<ToastNotification[]>([])
  const [updateCount, setUpdateCount] = useState(0)
  const [profileId, setProfileId] = useState<string>(() => getOrCreateProfileId())
  const [authUser, setAuthUser] = useState<{ id: string; email: string } | null>(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<"login" | "register">("login")
  const [authEmail, setAuthEmail] = useState("")
  const [authPassword, setAuthPassword] = useState("")
  const [authLoading, setAuthLoading] = useState(false)
  const [authError, setAuthError] = useState("")
  const [syncOpen, setSyncOpen] = useState(false)
  const [syncEditId, setSyncEditId] = useState("")
  const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "ok" | "error">("idle")
  const prevAssetsRef = useRef<MarketAsset[]>(assets)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const socketRef = useRef<Socket | null>(null)
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const assetsUpdatedAtRef = useRef<number>(getStoredAssetsUpdatedAt())
  const bootstrappedRef = useRef(false)

  useEffect(() => {
    if (bootstrappedRef.current) return
    bootstrappedRef.current = true
    const hasStored = Boolean(localStorage.getItem("finscope_assets"))
    if (hasStored) return
    const load = async () => {
      try {
        const r = await fetch("/api/market/assets?limit=200")
        if (!r.ok) return
        const data = await r.json()
        const items: MarketAsset[] = Array.isArray((data as any)?.items) ? (data as any).items : []
        if (items.length === 0) return
        setAssets(items)
        prevAssetsRef.current = items
        localStorage.setItem("finscope_assets", JSON.stringify(items))
        const ts = Date.now()
        assetsUpdatedAtRef.current = ts
        localStorage.setItem("finscope_assets_updated_at", String(ts))
      } catch {}
    }
    load()
  }, [])

  useEffect(() => {
    const resolve = () => {
      if (themeMode !== "auto") return themeMode
      const h = new Date().getHours()
      return h >= 7 && h < 19 ? "light" : "dark"
    }
    const apply = () => {
      const t = resolve()
      document.documentElement.dataset.theme = t
      try { localStorage.setItem("finstar_theme_mode", themeMode) } catch {}
    }
    apply()
    if (themeMode !== "auto") return
    const id = setInterval(apply, 5 * 60 * 1000)
    return () => clearInterval(id)
  }, [themeMode])

  const loadMe = useCallback(async () => {
    const token = localStorage.getItem("finstar_auth_token") || ""
    if (!token) {
      setAuthUser(null)
      return
    }
    try {
      const r = await fetch("/api/auth/me", { headers: { Authorization: `Bearer ${token}` } })
      if (!r.ok) throw new Error("unauth")
      const data = await r.json()
      const user = data?.user
      if (user && typeof user.id === "string" && typeof user.email === "string") {
        setAuthUser({ id: user.id, email: user.email })
        return
      }
      throw new Error("bad")
    } catch {
      localStorage.removeItem("finstar_auth_token")
      setAuthUser(null)
    }
  }, [])

  useEffect(() => {
    loadMe()
  }, [loadMe])

  const openAuth = (mode: "login" | "register") => {
    setAuthMode(mode)
    setAuthError("")
    setAuthOpen(true)
  }

  const closeAuth = () => {
    setAuthOpen(false)
    setAuthLoading(false)
    setAuthError("")
    setAuthPassword("")
  }

  const submitAuth = async () => {
    setAuthLoading(true)
    setAuthError("")
    try {
      const path = authMode === "login" ? "/api/auth/login" : "/api/auth/register"
      const r = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: authEmail.trim(), password: authPassword }),
      })
      if (!r.ok) throw new Error("http")
      const data = await r.json()
      const token = typeof data?.token === "string" ? data.token : ""
      if (!token) throw new Error("no_token")
      localStorage.setItem("finstar_auth_token", token)
      await loadMe()
      closeAuth()
    } catch {
      setAuthError(t("auth.error"))
    } finally {
      setAuthLoading(false)
    }
  }

  const logout = async () => {
    const token = localStorage.getItem("finstar_auth_token") || ""
    localStorage.removeItem("finstar_auth_token")
    setAuthUser(null)
    if (!token) return
    try {
      await fetch("/api/auth/logout", { method: "POST", headers: { Authorization: `Bearer ${token}` } })
    } catch {}
  }

  const closeSync = () => {
    setSyncOpen(false)
    setSyncStatus("idle")
    setSyncEditId("")
  }

  const openSync = () => {
    if (localOnly) return
    setSyncEditId(profileId)
    setSyncStatus("idle")
    setSyncOpen(true)
  }

  const applySyncId = async () => {
    if (localOnly) return
    const next = syncEditId.trim()
    if (!/^[a-zA-Z0-9_-]{3,64}$/.test(next)) {
      setSyncStatus("error")
      return
    }
    localStorage.setItem("finscope_profile_id", next)
    setProfileId(next)
    await pullProfileAssets(next)
  }

  const copySyncId = async () => {
    if (localOnly) return
    try {
      await navigator.clipboard.writeText(profileId)
      setSyncStatus("ok")
    } catch {
      setSyncStatus("error")
    }
  }

  useEffect(() => {
    const update = () => {
      const now = new Date()
      setTime(
        now.toLocaleString("zh-CN", {
          year: "numeric", month: "2-digit", day: "2-digit",
          hour: "2-digit", minute: "2-digit", second: "2-digit",
          hour12: false,
        })
      )
    }
    update()
    const id = setInterval(update, 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (!isLive) {
      if (intervalRef.current) clearInterval(intervalRef.current)
      if (socketRef.current) {
        socketRef.current.disconnect()
        socketRef.current = null
      }
      return
    }

    const applyQuotes = (incoming: unknown) => {
      type MarketQuote = {
        id?: string
        name: string
        category?: string
        provider?: string
        symbol?: string
        price: number
        change?: number
        prevPrice?: number
        volume?: number
        high24h?: number
        low24h?: number
        weekChange?: number | null
        monthChange?: number | null
        yearChange?: number | null
        sourceName?: string
        sourceUrl?: string
        ts?: number
      }

      const rawItems: unknown[] = Array.isArray(incoming)
        ? incoming
        : (Array.isArray((incoming as any)?.items) ? (incoming as any).items : [])

      const items: MarketQuote[] = rawItems
        .filter((x: any) => x && typeof x.name === "string" && typeof x.price === "number")
        .map((x: any) => x as MarketQuote)

      if (items.length === 0) return
      const byName = new Map<string, MarketQuote>(items.map((x) => [x.name, x]))

      setAssets((prev) => {
        const updated = prev.map((asset) => {
          const q = byName.get(asset.name)
          const price = typeof q?.price === "number" ? q.price : null
          if (price === null) return asset
          const base = Array.isArray(asset.sparkline) ? asset.sparkline : []
          const sparkline = [...base, price].slice(-32)
          return {
            ...asset,
            id: q?.id ? String(q.id) : asset.id,
            provider: q?.provider ? String(q.provider) : asset.provider,
            symbol: q?.symbol ? String(q.symbol) : asset.symbol,
            prevPrice: asset.price,
            price,
            change: typeof q?.change === "number" ? q.change : asset.change,
            volume: typeof q?.volume === "number" ? q.volume : asset.volume,
            high24h: typeof q?.high24h === "number" ? q.high24h : asset.high24h,
            low24h: typeof q?.low24h === "number" ? q.low24h : asset.low24h,
            weekChange: typeof q?.weekChange === "number" ? q.weekChange : asset.weekChange,
            monthChange: typeof q?.monthChange === "number" ? q.monthChange : asset.monthChange,
            yearChange: typeof q?.yearChange === "number" ? q.yearChange : asset.yearChange,
            sourceName: q?.sourceName ? String(q.sourceName) : asset.sourceName,
            sourceUrl: q?.sourceUrl ? String(q.sourceUrl) : asset.sourceUrl,
            sparkline,
          }
        })

        const newAlerts: AbnormalAlert[] = []
        updated.forEach((asset, idx) => {
          const prevAsset = prev[idx]
          if (prevAsset) {
            const alert = generateAlertFromPriceChange(asset, prevAsset.price)
            if (alert) newAlerts.push(alert)
          }
        })

        if (newAlerts.length > 0) {
          setAlerts((prevAlerts) => [...newAlerts, ...prevAlerts].slice(0, 50))
          newAlerts.forEach((alert) => {
            if (alert.severity === "high") {
              if (notificationsEnabled) {
                sendDesktopNotification(
                  `🚨 ${alert.type} · ${alert.name}`,
                  `${alert.desc}\n${t("变动")}: ${alert.change}`
                )
              }
              const toast: ToastNotification = {
                id: alert.id,
                title: `${alert.type} · ${alert.name}`,
                body: alert.change,
                severity: alert.severity,
                timestamp: Date.now(),
              }
              setToasts((prevToasts) => [toast, ...prevToasts].slice(0, 5))
            }
          })
        }

        prevAssetsRef.current = updated
        setUpdateCount((c) => c + 1)
        return updated
      })
    }

    const env: any = (import.meta as any).env || {}
    const abortRef: { current: AbortController | null } = { current: null }
    let inFlight = false
    let offlineUntil = 0
    let socketEnabled = false

    const tick = async () => {
      const names = prevAssetsRef.current.map((a) => a.name).filter(Boolean).slice(0, 200)
      if (names.length === 0) return
      if (inFlight) return
      inFlight = true
      try {
        if (Date.now() < offlineUntil) {
          return
        }
        if (abortRef.current) abortRef.current.abort()
        const controller = new AbortController()
        abortRef.current = controller
        const urlBase = (typeof env.VITE_API_TARGET === "string" && env.VITE_API_TARGET.trim()) ? env.VITE_API_TARGET.trim().replace(/\/+$/, "") : ""
        const url = urlBase ? `${urlBase}/api/market/quotes` : "/api/market/quotes"
        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ names }),
          signal: controller.signal,
        })
        if (!r.ok) throw new Error(`http_${r.status}`)
        const data = await r.json()
        applyQuotes(data)
        offlineUntil = 0
      } catch (e: any) {
        if (e && typeof e === "object" && (e as any).name === "AbortError") return
        offlineUntil = Date.now() + 30_000
      } finally {
        inFlight = false
      }
    }

    const startPolling = () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
      tick()
      intervalRef.current = setInterval(() => { tick() }, 5000)
    }

    const stopPolling = () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
      intervalRef.current = null
    }

    const connectSocket = () => {
      if (socketRef.current) return
      if (socketEnabled) return
      const wsUrl = (typeof env.VITE_WS_URL === "string" && env.VITE_WS_URL.trim())
        ? env.VITE_WS_URL.trim()
        : ((typeof env.VITE_API_TARGET === "string" && env.VITE_API_TARGET.trim()) ? env.VITE_API_TARGET.trim() : "")
      if (!wsUrl) return
      socketEnabled = true

      const s = io(wsUrl, { transports: ["websocket"], autoConnect: true })
      socketRef.current = s

      s.on("connect", () => {
        stopPolling()
      })
      s.on("disconnect", () => {
        startPolling()
      })
      s.on("market_snapshot", (payload: unknown) => {
        applyQuotes(payload)
      })
      s.on("market_update", (payload: unknown) => {
        applyQuotes(payload)
      })
      s.on("symbol_update", (payload: unknown) => {
        applyQuotes([payload])
      })
    }

    connectSocket()
    startPolling()
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
      if (socketRef.current) {
        socketRef.current.disconnect()
        socketRef.current = null
      }
    }
  }, [isLive, notificationsEnabled])

  useEffect(() => {
    if (toasts.length === 0) return
    const timer = setTimeout(() => {
      setToasts((prev) => {
        if (prev.length === 0) return prev
        const last = prev[prev.length - 1]
        return prev.map((t) => t.id === last.id ? { ...t, exiting: true } : t)
      })
      setTimeout(() => {
        setToasts((prev) => prev.slice(0, -1))
      }, 300)
    }, 4000)
    return () => clearTimeout(timer)
  }, [toasts])

  const pushProfileAssets = useCallback(async (pid: string, items: MarketAsset[]) => {
    if (localOnly) return
    setSyncStatus("syncing")
    try {
      const r = await fetch("/api/profile/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: pid, items }),
      })
      if (!r.ok) throw new Error("http")
      const data = await r.json()
      if (data && data.updatedAt) {
        localStorage.setItem("finscope_assets_last_server_at", String(data.updatedAt))
      }
      setSyncStatus("ok")
    } catch {
      setSyncStatus("error")
    }
  }, [localOnly])

  const pullProfileAssets = useCallback(async (pid: string) => {
    if (localOnly) return
    setSyncStatus("syncing")
    try {
      const url = new URL("/api/profile/assets", window.location.origin)
      url.searchParams.set("profileId", pid)
      const r = await fetch(url)
      if (!r.ok) throw new Error("http")
      const data = await r.json()
      const serverItems: MarketAsset[] = Array.isArray(data?.items) ? data.items : []
      const serverUpdatedAt = typeof data?.updatedAt === "number" ? data.updatedAt : 0
      if (serverItems.length > 0) {
        setAssets(serverItems)
        prevAssetsRef.current = serverItems
        localStorage.setItem("finscope_assets", JSON.stringify(serverItems))
        localStorage.setItem("finscope_assets_updated_at", String(serverUpdatedAt || Date.now()))
        assetsUpdatedAtRef.current = serverUpdatedAt || Date.now()
      }
      localStorage.setItem("finscope_assets_last_server_at", String(serverUpdatedAt || 0))
      setSyncStatus("ok")
    } catch {
      setSyncStatus("error")
    }
  }, [localOnly])

  const updateAssets = useCallback((newAssets: MarketAsset[]) => {
    setAssets(newAssets)
    localStorage.setItem("finscope_assets", JSON.stringify(newAssets))
    prevAssetsRef.current = newAssets
    const ts = Date.now()
    assetsUpdatedAtRef.current = ts
    localStorage.setItem("finscope_assets_updated_at", String(ts))
    if (localOnly) return
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current)
    syncTimerRef.current = setTimeout(() => {
      pushProfileAssets(profileId, newAssets)
    }, 800)
  }, [profileId, pushProfileAssets, localOnly])

  useEffect(() => {
    if (localOnly) return
    const localUpdatedAt = assetsUpdatedAtRef.current
    const init = async () => {
      try {
        const url = new URL("/api/profile/assets", window.location.origin)
        url.searchParams.set("profileId", profileId)
        const r = await fetch(url)
        if (!r.ok) return
        const data = await r.json()
        const serverItems: MarketAsset[] = Array.isArray(data?.items) ? data.items : []
        const serverUpdatedAt = typeof data?.updatedAt === "number" ? data.updatedAt : 0
        localStorage.setItem("finscope_assets_last_server_at", String(serverUpdatedAt || 0))
        if (serverItems.length > 0 && serverUpdatedAt > localUpdatedAt) {
          setAssets(serverItems)
          prevAssetsRef.current = serverItems
          localStorage.setItem("finscope_assets", JSON.stringify(serverItems))
          localStorage.setItem("finscope_assets_updated_at", String(serverUpdatedAt))
          assetsUpdatedAtRef.current = serverUpdatedAt
          return
        }
        if (localUpdatedAt > serverUpdatedAt) {
          pushProfileAssets(profileId, prevAssetsRef.current)
        }
      } catch {}
    }
    init()
  }, [profileId, pushProfileAssets, localOnly])

  const toggleNotifications = async () => {
    if (!notificationsEnabled) {
      const granted = await requestNotificationPermission()
      setNotificationsEnabled(granted)
    } else {
      setNotificationsEnabled(false)
    }
  }

  const cycleTheme = () => {
    setThemeMode((prev) => prev === "dark" ? "light" : prev === "light" ? "green" : prev === "green" ? "auto" : "dark")
  }

  const themeMeta = (() => {
    if (themeMode === "light") return { label: t("白"), Icon: Sun }
    if (themeMode === "green") return { label: t("绿"), Icon: Leaf }
    if (themeMode === "auto") return { label: t("自动"), Icon: Monitor }
    return { label: t("黑"), Icon: Moon }
  })()

  const removeToast = (id: string) => {
    setToasts((prev) => prev.map((t) => t.id === id ? { ...t, exiting: true } : t))
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 300)
  }

  const tickerItems = useMemo(() => {
    const live = []
    for (const asset of assets) {
      if (asset.price > 0 && typeof asset.ts === "number") live.push(asset)
    }
    return [...live, ...live]
  }, [assets])

  return (
    <div className="finstar-readable min-h-screen relative bg-[var(--finstar-deep)] text-foreground">
      <div className="fixed inset-0 bg-grid-pattern pointer-events-none z-0" />
      <div className="finstar-bg-orb finstar-bg-orb--blue fixed w-[700px] h-[700px] rounded-full bg-[rgba(0,166,255,0.10)] blur-[160px] -top-[250px] -left-[150px] pointer-events-none z-0 animate-glow-float" />
      <div className="finstar-bg-orb finstar-bg-orb--violet fixed w-[600px] h-[600px] rounded-full bg-[rgba(167,139,250,0.10)] blur-[160px] -bottom-[250px] -right-[150px] pointer-events-none z-0 animate-glow-float" style={{ animationDelay: "-10s" }} />
      <div className="finstar-bg-orb finstar-bg-orb--gold fixed w-[420px] h-[420px] rounded-full bg-[rgba(255,211,106,0.07)] blur-[140px] top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-0 animate-glow-float" style={{ animationDelay: "-5s" }} />

      <div className="fixed top-20 right-4 z-[100] flex flex-col gap-2 max-w-[360px]">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`${toast.exiting ? "animate-slide-out" : "animate-slide-in"} flex items-start gap-3 p-4 rounded-xl border backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.5)] ${
              toast.severity === "high"
                ? "bg-red-500/[0.12] border-red-500/25"
                : toast.severity === "medium"
                ? "bg-amber-500/[0.12] border-amber-500/25"
                : "bg-indigo-500/[0.12] border-indigo-500/25"
            }`}
          >
            <span className="text-lg shrink-0">🚨</span>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-foreground mb-0.5">{toast.title}</div>
              <div className={`text-xs font-bold tabular-nums ${toast.body.startsWith("+") ? "text-green-400" : "text-red-400"}`}>
                {toast.body}
              </div>
            </div>
            <button onClick={() => removeToast(toast.id)} className="text-muted-foreground hover:text-foreground transition-colors shrink-0">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-6 pb-10">
        <header className="sticky top-0 z-50 backdrop-blur-2xl bg-[var(--finstar-surface)] border-b border-[color:var(--finstar-border-soft)] -mx-4 sm:-mx-6 px-4 sm:px-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-0 sm:justify-between py-5 max-w-[1440px] mx-auto">
            <div className="flex items-center gap-2 sm:gap-3">
              <LogoMark />
              <div className="flex flex-col">
                <span className="text-[19px] leading-none font-black tracking-tight finstar-wordmark">FinStar</span>
                <span className="text-[10px] text-muted-foreground font-medium tracking-widest hidden lg:block">GLOBAL FINANCIAL MONITOR</span>
                <span className="text-[11px] text-muted-foreground font-semibold mt-1">{t("app.intro")}</span>
              </div>
            </div>

            <div className="flex items-center flex-wrap justify-end gap-2">
              <button
                onClick={toggleNotifications}
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ${
                  notificationsEnabled
                    ? "bg-indigo-500/15 text-indigo-400 border border-indigo-500/20"
                    : "bg-[var(--finstar-panel)] text-muted-foreground border border-[color:var(--finstar-border-soft)] hover:bg-white/[0.06]"
                }`}
                title={notificationsEnabled ? t("关闭桌面通知") : t("开启桌面通知")}
              >
                {notificationsEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
              </button>

              <button
                onClick={() => setIsLive(!isLive)}
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-bold tracking-wider transition-all border ${
                  isLive
                    ? "bg-green-500/[0.08] border-green-500/20 text-green-400"
                    : "bg-[var(--finstar-panel)] border-[color:var(--finstar-border-soft)] text-muted-foreground"
                }`}
              >
                <div className={`w-[6px] h-[6px] rounded-full ${isLive ? "bg-green-500 animate-pulse-glow" : "bg-slate-600"}`} />
                <span className="hidden sm:inline">{isLive ? t("btn.live") : t("btn.paused")}</span>
              </button>

              {!localOnly && (
                <button
                  onClick={openSync}
                  className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-bold tracking-wider transition-all border bg-[rgba(0,166,255,0.06)] text-foreground border-[rgba(0,166,255,0.14)] hover:bg-[rgba(0,166,255,0.10)]"
                  title={t("跨设备同步配置")}
                >
                  <Cloud className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t("btn.sync")}</span>
                </button>
              )}

              <button
                onClick={cycleTheme}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-bold tracking-wider transition-all border bg-[var(--finstar-panel)] text-foreground border-[color:var(--finstar-border-soft)] hover:bg-white/[0.06]"
                title={t("主题")}
              >
                <themeMeta.Icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t("主题")}{themeMeta.label}</span>
                <span className="sm:hidden">{themeMeta.label}</span>
              </button>

              <button
                onClick={() => setLang(lang === "zh" ? "en" : "zh")}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-bold tracking-wider transition-all border bg-[rgba(167,139,250,0.06)] text-foreground border-[rgba(167,139,250,0.14)] hover:bg-[rgba(167,139,250,0.10)]"
                title="Language"
              >
                {lang === "zh" ? t("lang.en") : t("lang.zh")}
              </button>

              <button
                onClick={() => setAuthOpen(true)}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-bold tracking-wider transition-all border bg-[rgba(255,211,106,0.06)] text-foreground border-[rgba(255,211,106,0.16)] hover:bg-[rgba(255,211,106,0.10)]"
                title={t("auth.account")}
              >
                <User className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{authUser ? authUser.email : t("auth.guest")}</span>
              </button>
            </div>
          </div>
        </header>
        {!localOnly && syncOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 finstar-overlay backdrop-blur-sm" onClick={closeSync} />
            <div className="relative w-full max-w-lg rounded-2xl border border-[color:var(--finstar-border-soft)] bg-[var(--finstar-modal)] shadow-[0_24px_80px_rgba(0,0,0,0.55)]">
              <div className="flex items-start justify-between p-5 border-b border-white/[0.06]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Cloud className="w-4 h-4 text-indigo-300" />
                    <div className="text-[14px] font-bold text-foreground">{t("配置同步")}</div>
                  </div>
                  <div className="text-[12px] text-muted-foreground mt-1 break-words">
                    {t("同步码用于跨设备拉取/推送你的自定义资产列表与信息来源")}
                  </div>
                </div>
                <button onClick={closeSync} className="p-2 rounded-lg hover:bg-white/[0.04] text-muted-foreground hover:text-foreground transition-all">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3">
                <div className="rounded-xl finstar-soft-block p-4">
                  <div className="text-[10px] text-muted-foreground font-semibold">{t("当前同步码")}</div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <div className="text-[12px] text-foreground font-semibold break-all">{profileId}</div>
                    <button onClick={copySyncId} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg finstar-soft-block text-[12px] text-foreground font-semibold transition-all">
                      <Copy className="w-4 h-4" />
                      {t("复制")}
                    </button>
                  </div>
                </div>

                <div className="rounded-xl finstar-soft-block p-4">
                  <div className="text-[10px] text-muted-foreground font-semibold">{t("切换同步码（在另一台设备输入同一同步码）")}</div>
                  <div className="mt-2 flex gap-2">
                    <input
                      value={syncEditId}
                      onChange={(e) => setSyncEditId(e.target.value)}
                      placeholder={t("输入同步码")}
                      className="flex-1 px-3 py-2 rounded-lg finstar-input-surface text-sm placeholder:text-muted-foreground focus:border-indigo-500/50 outline-none transition-all"
                    />
                    <button onClick={applySyncId} className="px-3.5 py-2 rounded-lg bg-indigo-500/12 hover:bg-indigo-500/18 border border-indigo-500/20 text-[12px] text-indigo-200 font-semibold transition-all">
                      {t("应用")}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    onClick={() => pullProfileAssets(profileId)}
                    className="flex-1 px-3.5 py-2 rounded-lg finstar-soft-block text-[12px] text-foreground font-semibold transition-all"
                    disabled={syncStatus === "syncing"}
                  >
                    {t("从云端拉取")}
                  </button>
                  <button
                    onClick={() => pushProfileAssets(profileId, prevAssetsRef.current)}
                    className="flex-1 px-3.5 py-2 rounded-lg bg-indigo-500/12 hover:bg-indigo-500/18 border border-indigo-500/20 text-[12px] text-indigo-200 font-semibold transition-all"
                    disabled={syncStatus === "syncing"}
                  >
                    {t("推送到云端")}
                  </button>
                </div>

                {syncStatus !== "idle" && (
                  <div className={`text-[11px] font-semibold ${syncStatus === "ok" ? "text-emerald-400" : syncStatus === "error" ? "text-red-400" : "text-slate-500"}`}>
                    {syncStatus === "syncing" ? t("同步中...") : syncStatus === "ok" ? t("已完成") : t("同步失败（检查后端是否启动）")}
                  </div>
                )}
              </div>
              <div className="p-5 pt-0 flex items-center justify-end gap-2">
                <button onClick={closeSync} className="px-3.5 py-2 rounded-lg finstar-soft-block text-[12px] text-foreground font-semibold transition-all">
                  {t("关闭")}
                </button>
              </div>
            </div>
          </div>
        )}

        {authOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 finstar-overlay backdrop-blur-sm" onClick={closeAuth} />
            <div className="relative w-full max-w-lg rounded-2xl border border-[color:var(--finstar-border-soft)] bg-[var(--finstar-modal)] shadow-[0_24px_80px_rgba(0,0,0,0.55)]">
              <div className="flex items-start justify-between p-5 border-b border-white/[0.06]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-indigo-300" />
                    <div className="text-[14px] font-bold text-foreground">{t("auth.account")}</div>
                  </div>
                  <div className="text-[12px] text-muted-foreground mt-1 break-words">
                    {authUser ? authUser.email : t("auth.guest")}
                  </div>
                </div>
                <button onClick={closeAuth} className="p-2 rounded-lg hover:bg-white/[0.04] text-muted-foreground hover:text-foreground transition-all">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-3">
                {!authUser ? (
                  <>
                    <div className="flex gap-2">
                      <button onClick={() => setAuthMode("login")} className={`flex-1 px-3 py-2 rounded-xl text-[12px] font-bold border transition-all ${authMode === "login" ? "bg-indigo-500/12 text-indigo-200 border-indigo-500/20" : "bg-[var(--finstar-panel)] text-muted-foreground border-[color:var(--finstar-border-soft)] hover:bg-white/[0.05]"}`}>
                        {t("auth.login")}
                      </button>
                      <button onClick={() => setAuthMode("register")} className={`flex-1 px-3 py-2 rounded-xl text-[12px] font-bold border transition-all ${authMode === "register" ? "bg-amber-500/12 text-amber-200 border-amber-500/20" : "bg-[var(--finstar-panel)] text-muted-foreground border-[color:var(--finstar-border-soft)] hover:bg-white/[0.05]"}`}>
                        {t("auth.register")}
                      </button>
                    </div>

                    <input value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} placeholder={t("auth.email")} className="w-full px-3 py-2 rounded-lg finstar-input-surface text-sm placeholder:text-muted-foreground focus:border-indigo-500/50 outline-none transition-all" />
                    <input type="password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} placeholder={t("auth.password")} className="w-full px-3 py-2 rounded-lg finstar-input-surface text-sm placeholder:text-muted-foreground focus:border-indigo-500/50 outline-none transition-all" />

                    <button disabled={authLoading} onClick={submitAuth} className="w-full px-3 py-2 rounded-lg bg-indigo-500/12 hover:bg-indigo-500/18 border border-indigo-500/20 text-[12px] text-indigo-200 font-bold transition-all disabled:opacity-60 disabled:cursor-not-allowed">
                      {authLoading ? "..." : t("auth.submit")}
                    </button>
                    {authError && <div className="text-[11px] text-red-400 font-semibold">{authError}</div>}
                  </>
                ) : (
                  <button onClick={logout} className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-lg finstar-soft-block text-[12px] text-foreground font-semibold transition-all">
                    <LogOut className="w-4 h-4" />
                    {t("auth.logout")}
                  </button>
                )}
              </div>

              <div className="p-5 pt-0 flex items-center justify-end gap-2">
                {!authUser && (
                  <>
                    <button onClick={() => openAuth("login")} className="px-3.5 py-2 rounded-lg finstar-soft-block text-[12px] text-foreground font-semibold transition-all">
                      {t("auth.login")}
                    </button>
                    <button onClick={() => openAuth("register")} className="px-3.5 py-2 rounded-lg bg-indigo-500/12 hover:bg-indigo-500/18 border border-indigo-500/20 text-[12px] text-indigo-200 font-semibold transition-all">
                      {t("auth.register")}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="finstar-price-ticker-wrap overflow-hidden mt-2">
          {tickerItems.length === 0 ? (
            <div className="text-xs text-muted-foreground font-semibold py-2">
              暂无真实行情数据
            </div>
          ) : (
            <div className="finstar-price-ticker-track flex gap-8 animate-ticker whitespace-nowrap text-xs font-medium">
              {tickerItems.map((c, i) => {
                const isUp = c.change >= 0
                return (
                  <span key={i} className="finstar-price-ticker-item inline-flex items-center gap-1.5 text-muted-foreground">
                    <span className="text-[12px] tracking-[0.01em] text-foreground font-semibold">{c.name}</span>
                    <span className="tabular-nums text-[11px]">${Number(c.price).toLocaleString()}</span>
                    <span className={`tabular-nums text-[11px] font-bold ${isUp ? "text-green-400" : "text-red-400"}`}>
                      {isUp ? "+" : ""}{c.change.toFixed(2)}%
                    </span>
                    {c.prevPrice && c.prevPrice !== c.price && (
                      <span className={`text-[10px] ${c.price > c.prevPrice ? "text-green-500" : "text-red-500"}`}>
                        {c.price > c.prevPrice ? "▲" : "▼"}
                      </span>
                    )}
                  </span>
                )
              })}
            </div>
          )}
        </div>

        <nav className="sticky top-[168px] sm:top-[110px] z-40 backdrop-blur-2xl bg-[var(--finstar-surface)] -mx-4 sm:-mx-6 px-4 sm:px-6 py-4 border-b border-[color:var(--finstar-border-soft)] mt-3">
          <div className="flex gap-1 overflow-x-auto scrollbar-hide max-w-[1440px] mx-auto">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id
              const hasAlertBadge = tab.id === "abnormal" && alerts.some((a) => a.isNew)
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12px] font-medium whitespace-nowrap transition-all duration-200 relative shrink-0 ${
                    isActive
                    ? "bg-gradient-to-b from-[rgba(0,166,255,0.16)] via-[rgba(167,139,250,0.14)] to-[rgba(255,211,106,0.10)] text-white font-semibold shadow-[0_0_22px_rgba(0,166,255,0.10)] tab-active-indicator"
                      : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground border border-transparent"
                  }`}
                >
                  <span className="text-sm">{tab.icon}</span>
                  <span className="tracking-wide">{t(tab.labelKey)}</span>
                  {hasAlertBadge && (
                    <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  )}
                </button>
              )
            })}
          </div>
        </nav>

        <main className="mt-8">
          {activeTab === "market" && (
            <MarketTab assets={assets} onUpdateAssets={updateAssets} isLive={isLive} />
          )}
          {(activeTab === "news" || activeTab === "indicator" || activeTab === "corr") && (
            <AnalysisTab activeTab={activeTab} assets={assets} alerts={alerts} selectedAsset={selectedAsset} />
          )}
          {(activeTab === "sentiment" || activeTab === "strategy") && (
            <DashboardTab activeTab={activeTab} alerts={alerts} assets={assets} />
          )}
          {activeTab === "macro" && (
            <MacroTab assets={assets} />
          )}
          {activeTab === "publichub" && (
            <PublicHubTab />
          )}
          {activeTab === "analysis" && (
            <AnalysisEngineTab />
          )}
          {activeTab === "developer" && (
            <DataSourcesTab />
          )}
        </main>

        <footer className="mt-10 pt-5 border-t border-[color:var(--finstar-border-soft)]">
          <div className="flex flex-col sm:flex-row justify-between items-center text-[11px] text-muted-foreground gap-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-muted-foreground/80">{t("app.name")}</span>
              <span>© 2026 · {t("app.tagline")}</span>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <Activity className="w-3 h-3 text-green-500" />
                <span className="text-green-500/70">{t("系统正常")}</span>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <I18nProvider>
      <MainApp />
    </I18nProvider>
  )
}
