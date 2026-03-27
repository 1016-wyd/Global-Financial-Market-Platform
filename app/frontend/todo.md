# FinScope - 全球金融行情监控平台 (React Rebuild)

## Design Guidelines

### Design References
- **Bloomberg Terminal**: Professional data density, dark theme
- **TradingView**: Clean charts, modern financial UI
- **Style**: Premium Dark Mode + Glassmorphism + Financial Professional

### Color Palette
- Background: #04060c (Deep Space Black)
- Card: rgba(12, 18, 36, 0.65) (Glass Dark)
- Accent Primary: #6366f1 (Indigo)
- Accent Secondary: #a855f7 (Purple)
- Accent Tertiary: #06b6d4 (Cyan)
- Up/Bullish: #22c55e (Green)
- Down/Bearish: #ef4444 (Red)
- Warning: #f59e0b (Amber)
- Text Primary: #f0f2f8
- Text Secondary: #8b92a8
- Text Muted: #525a72

### Typography
- Font: Inter (Google Fonts)
- H1: 800 weight, 24px
- H2: 700 weight, 17px
- Body: 400 weight, 14px
- Data: tabular-nums, 800 weight

### Key Component Styles
- Cards: Glassmorphism with backdrop-blur, subtle gradient borders
- Buttons: Gradient primary (indigo→purple), hover lift effect
- Gauges: SVG-based semi-circle with animated needles
- Tabs: Pill-style with glow effect on active
- Animations: Smooth transitions, ticker scroll, gauge needle rotation

## Architecture (8 files max)

1. **src/main.tsx** - React entry point
2. **src/index.css** - Tailwind + CSS variables + custom animations
3. **src/lib/utils.ts** - cn() utility
4. **src/data/market-data.ts** - All mock data (market, news, events, indicators)
5. **src/App.tsx** - Main layout: Header, Ticker, Tab navigation, Footer
6. **src/components/MarketTab.tsx** - 实时行情 tab (stats, grid, search, sort, AI analysis)
7. **src/components/AnalysisTab.tsx** - 异常监控 + 新闻预警 + 技术指标 + 因果推断 tabs
8. **src/components/DashboardTab.tsx** - 市场情绪 + 数据日历 + 策略买入 tabs

## Features per Tab
- 实时行情: Stats cards, market grid with search/sort/add/delete, category filter, AI analysis panel
- 异常监控: Real-time anomaly alerts with severity levels
- 新闻预警: Signal carousel, hot news ranking with category filter, latest news
- 技术指标: Best recommendation, single asset analysis with MACD/MA/KDJ/RSI/Volume/Bollinger
- 因果推断: Causal logic editor (CRUD + AI verify), factor search, correlation matrix
- 市场情绪: Animated SVG gauges (total + 3 dimensions + 5 categories), custom category selector
- 数据日历: Economic events calendar with alarm setting
- 策略买入: Strategy editor (combine factors), backtest verification

## Responsive
- Desktop: Full grid layouts (4-col stats, multi-col grids)
- Tablet: 2-col stats, adjusted grids
- Mobile: Single column, stacked layouts, horizontal scroll tabs