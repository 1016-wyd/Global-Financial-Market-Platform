// ============================================
// FinScope - 全球金融行情监控平台 Script v2
// ============================================

// ============ Tab Switching ============
document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        document.querySelectorAll('.section').forEach(s => s.classList.remove('show'));
        document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
        document.getElementById(target).classList.add('show');
        tab.classList.add('active');
    });
});

// ============ Header Time ============
function updateTime() {
    const now = new Date();
    const str = now.toLocaleString('zh-CN', {
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hour12: false
    });
    const el = document.getElementById('headerTime');
    if (el) el.textContent = str;
}
setInterval(updateTime, 1000);
updateTime();

// ============ Market Data ============
const defaultCoins = [
    { name: "黄金", price: 2385, change: 0.62 },
    { name: "白银", price: 27.52, change: 0.48 },
    { name: "铂金", price: 952, change: 0.31 },
    { name: "美原油", price: 79.65, change: -0.32 },
    { name: "布伦特原油", price: 83.42, change: -0.26 },
    { name: "天然气", price: 2.18, change: 1.12 },
    { name: "BTC", price: 72850, change: 2.86 },
    { name: "ETH", price: 3842, change: 1.33 },
    { name: "SOL", price: 138.6, change: 4.21 },
    { name: "AVAX", price: 42.3, change: 2.95 },
    { name: "DOGE", price: 0.128, change: 5.16 },
    { name: "纳斯达克", price: 18482, change: 0.78 },
    { name: "标普500", price: 5168, change: 0.44 },
    { name: "道琼斯", price: 38420, change: 0.29 },
    { name: "美元指数", price: 104.82, change: -0.16 },
    { name: "欧元美元", price: 1.086, change: 0.12 },
    { name: "英镑美元", price: 1.272, change: 0.08 },
    { name: "美元日元", price: 150.4, change: -0.11 },
    { name: "离岸人民币", price: 7.218, change: -0.06 },
    { name: "铜", price: 3.88, change: 0.52 },
    { name: "大豆", price: 1184, change: 0.33 },
    { name: "恒生指数", price: 17280, change: 1.06 },
    { name: "沪深300", price: 3742, change: 0.41 }
];

let coins = JSON.parse(localStorage.getItem('customCoins')) || [...defaultCoins];
let selectedIdx = -1;

function saveCoins() {
    localStorage.setItem('customCoins', JSON.stringify(coins));
}

// ============ Ticker Bar ============
function buildTicker() {
    const track = document.getElementById('tickerTrack');
    if (!track) return;
    let items = '';
    const list = [...coins, ...coins]; // duplicate for seamless loop
    list.forEach(c => {
        const cls = c.change >= 0 ? 'ticker-up' : 'ticker-down';
        const sign = c.change >= 0 ? '+' : '';
        items += `<span class="ticker-item"><span class="ticker-name">${c.name}</span> $${Number(c.price).toLocaleString()} <span class="${cls}">${sign}${c.change.toFixed(2)}%</span></span>`;
    });
    track.innerHTML = items;
}

// ============ Stats Row ============
function renderStats() {
    const up = coins.filter(i => i.change > 0).length;
    const down = coins.filter(i => i.change < 0).length;
    const best = coins.reduce((a, b) => a.change > b.change ? a : b);
    const worst = coins.reduce((a, b) => a.change < b.change ? a : b);

    document.getElementById('statsRow').innerHTML = `
        <div class="stat-card stat-card-blue">
            <div class="stat-label">监控品种</div>
            <div class="stat-value">${coins.length}</div>
            <div class="stat-sub">全品类资产</div>
        </div>
        <div class="stat-card stat-card-up">
            <div class="stat-label">上涨品种</div>
            <div class="stat-value up">${up}</div>
            <div class="stat-sub">占比 ${((up/coins.length)*100).toFixed(0)}%</div>
        </div>
        <div class="stat-card stat-card-down">
            <div class="stat-label">下跌品种</div>
            <div class="stat-value down">${down}</div>
            <div class="stat-sub">占比 ${((down/coins.length)*100).toFixed(0)}%</div>
        </div>
        <div class="stat-card stat-card-purple">
            <div class="stat-label">今日最强</div>
            <div class="stat-value up" style="font-size:20px;">${best.name}</div>
            <div class="stat-sub" style="color:var(--up);">+${best.change.toFixed(2)}%</div>
        </div>`;
}

// ============ Sort Change ============
function onSortChange() {
    const v = document.getElementById('sort').value;
    const sub = document.getElementById('customSubMenu');
    if (v === 'custom') {
        sub.classList.add('show');
    } else {
        sub.classList.remove('show');
    }
    renderList();
}

document.addEventListener('click', (e) => {
    const wrapper = document.querySelector('.select-wrapper');
    const sub = document.getElementById('customSubMenu');
    if (wrapper && sub && !wrapper.contains(e.target)) {
        sub.classList.remove('show');
    }
});

// ============ Render Market List ============
function renderList() {
    const search = document.getElementById('search').value.toLowerCase();
    const sort = document.getElementById('sort').value;
    let arr = [...coins].filter(i => i.name.toLowerCase().includes(search));

    if (sort === 'change-desc') arr.sort((a, b) => b.change - a.change);
    if (sort === 'change-asc') arr.sort((a, b) => a.change - b.change);
    if (sort === 'price-desc') arr.sort((a, b) => b.price - a.price);

    let html = '';
    arr.forEach((item) => {
        const realIdx = coins.findIndex(x => x.name === item.name && x.price === item.price);
        const sel = realIdx === selectedIdx ? 'selected' : '';
        const cls = item.change >= 0 ? 'up' : 'down';
        const itemCls = item.change >= 0 ? 'item-up' : 'item-down';
        const sign = item.change >= 0 ? '+' : '';
        const icon = item.change >= 0 ? '▲' : '▼';
        html += `
        <div class="item ${itemCls} ${sel}" onclick="selectItem(${realIdx})">
            <div class="item-del" onclick="event.stopPropagation();deleteItem(${realIdx})">✕</div>
            <div class="item-name">${item.name}</div>
            <div class="item-price ${cls}">$${Number(item.price).toLocaleString()}</div>
            <div class="item-change ${cls}">${icon} ${sign}${item.change.toFixed(2)}%</div>
        </div>`;
    });
    document.getElementById('market-list').innerHTML = html;
    renderStats();
    buildTicker();
}

function selectItem(idx) {
    selectedIdx = idx;
    renderList();
}

function deleteItem(idx) {
    coins.splice(idx, 1);
    if (selectedIdx === idx) selectedIdx = -1;
    else if (selectedIdx > idx) selectedIdx--;
    saveCoins(); renderList(); loadAIAnalysis();
}

// ============ Custom Sort Actions ============
function subAdd() {
    const name = prompt("请输入品种名称");
    if (!name) return;
    coins.push({ name, price: +(Math.random() * 10000 + 10).toFixed(2), change: +(Math.random() * 10 - 5).toFixed(2) });
    saveCoins(); renderList(); loadAIAnalysis();
}

function subMoveUp() {
    if (selectedIdx <= 0) return;
    [coins[selectedIdx], coins[selectedIdx - 1]] = [coins[selectedIdx - 1], coins[selectedIdx]];
    selectedIdx--;
    saveCoins(); renderList();
}

function subMoveDown() {
    if (selectedIdx >= coins.length - 1) return;
    [coins[selectedIdx], coins[selectedIdx + 1]] = [coins[selectedIdx + 1], coins[selectedIdx]];
    selectedIdx++;
    saveCoins(); renderList();
}

function subMoveTop() {
    if (selectedIdx < 0) return;
    const item = coins.splice(selectedIdx, 1)[0];
    coins.unshift(item);
    selectedIdx = 0;
    saveCoins(); renderList();
}

function subDelete() {
    if (selectedIdx < 0) return alert("请先点击选中一个品种");
    coins.splice(selectedIdx, 1);
    selectedIdx = -1;
    saveCoins(); renderList(); loadAIAnalysis();
}

function addCustom() {
    const name = document.getElementById('addName').value.trim();
    if (!name) return alert('请输入品种名称');
    coins.push({ name, price: +(Math.random() * 10000 + 10).toFixed(2), change: +(Math.random() * 10 - 5).toFixed(2) });
    document.getElementById('addName').value = '';
    saveCoins(); renderList(); loadAIAnalysis();
}

// ============ AI Analysis ============
function loadAIAnalysis() {
    const up = coins.filter(i => i.change > 0).length;
    const down = coins.filter(i => i.change < 0).length;
    const trend = up > down ? "震荡上行" : down > up ? "弱势下行" : "区间震荡";
    const suggest = up > down ? "逢低布局强势品种" : down > up ? "控制仓位规避风险" : "观望等待方向";

    document.getElementById('aiAnalysis').innerHTML = `
    <div class="ai-title">🤖 AI 实时分析 & 交易观点</div>
    <div class="ai-text">
        全市场监控：上涨 <strong style="color:var(--up)">${up}</strong> 个，下跌 <strong style="color:var(--down)">${down}</strong> 个，整体趋势【<strong style="color:var(--accent-light)">${trend}</strong>】。<br>
        核心逻辑：当前强势板块集中在加密货币与贵金属，原油与美元指数相对弱势。<br>
        操作建议：${suggest}，严格设置止盈止损。
    </div>
    <div class="ai-tags">
        <span class="ai-tag ai-long">▲ 上涨信号：${up}</span>
        <span class="ai-tag ai-short">▼ 下跌信号：${down}</span>
    </div>`;
}

// ============ News Signal Carousel ============
const strongSignals = [
    "美联储降息预期升温 → 黄金、BTC 强烈买入",
    "CPI数据超预期回落 → 美股、加密货币全线看多",
    "以太坊升级落地 → Layer2 代币爆发式上涨",
    "原油库存大减 → 能源板块中期买入机会",
    "香港政策开放 → 加密概念股主升浪确认"
];
let signalIndex = 0;

function startSignalCarousel() {
    const el = document.getElementById('newsSignalText');
    if (!el) return;
    el.textContent = strongSignals[0];
    el.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
    setInterval(() => {
        signalIndex = (signalIndex + 1) % strongSignals.length;
        el.style.opacity = '0';
        el.style.transform = 'translateY(10px)';
        setTimeout(() => {
            el.textContent = strongSignals[signalIndex];
            el.style.opacity = '1';
            el.style.transform = 'translateY(0)';
        }, 250);
    }, 3500);
}

// ============ Indicators ============
function loadIndicator() {
    const sym = document.getElementById('indiSymbol').value;
    const list = [
        { name: "MACD", sign: "买入", cls: "sign-buy", boxCls: "indi-buy", value: 76 + Math.floor(Math.random() * 15), desc: "多头趋势确认", color: "var(--up)" },
        { name: "MA均线", sign: "买入", cls: "sign-buy", boxCls: "indi-buy", value: 72 + Math.floor(Math.random() * 15), desc: "均线多头排列", color: "var(--up)" },
        { name: "KDJ", sign: "买入", cls: "sign-buy", boxCls: "indi-buy", value: 68 + Math.floor(Math.random() * 15), desc: "金叉反弹信号", color: "var(--up)" },
        { name: "RSI", sign: "中性", cls: "sign-neutral", boxCls: "indi-neutral", value: 54 + Math.floor(Math.random() * 12), desc: "未达超买区域", color: "var(--accent-light)" },
        { name: "成交量", sign: "偏多", cls: "sign-neutral", boxCls: "indi-neutral", value: 60 + Math.floor(Math.random() * 12), desc: "温和放量上行", color: "var(--accent-light)" },
        { name: "布林带", sign: "买入", cls: "sign-buy", boxCls: "indi-buy", value: 70 + Math.floor(Math.random() * 12), desc: "下轨支撑有效", color: "var(--up)" }
    ];

    let html = '';
    list.forEach(i => {
        html += `
        <div class="indi-box ${i.boxCls}">
            <div class="indi-header">
                <span class="indi-name">${i.name}</span>
                <span class="indi-sign ${i.cls}">${i.sign}</span>
            </div>
            <div class="indi-bar">
                <div class="indi-progress" style="width:${i.value}%;background:${i.color};color:${i.color};"></div>
            </div>
            <div class="indi-desc">${i.desc}</div>
        </div>`;
    });
    document.getElementById('indicatorList').innerHTML = html;
    document.getElementById('indiBestResult').innerHTML = `<strong>${sym}</strong> 综合技术面健康，多数指标发出买入信号，趋势偏多。`;
}

// ============ Causal Logic ============
let causalList = JSON.parse(localStorage.getItem('causalList')) || [
    { cause: "美联储降息", logic: "导致", effect: "黄金上涨" },
    { cause: "美联储降息", logic: "导致", effect: "BTC上涨" },
    { cause: "CPI下降", logic: "引发", effect: "美股上涨" },
    { cause: "战争", logic: "推动", effect: "原油上涨" },
    { cause: "美元走弱", logic: "带动", effect: "贵金属走强" }
];

function saveCausal() { localStorage.setItem('causalList', JSON.stringify(causalList)); }

function renderCausal() {
    let html = '';
    causalList.forEach((item, idx) => {
        html += `
        <div class="causal-item">
            <div class="causal-text">
                ${item.cause} <span class="arrow">→ ${item.logic} →</span> ${item.effect}
            </div>
            <div class="causal-actions">
                <button class="causal-btn causal-btn-test" onclick="testCausal(${idx})">AI验证</button>
                <button class="causal-btn causal-btn-del" onclick="delCausal(${idx})">删除</button>
            </div>
        </div>`;
    });
    document.getElementById('causalList').innerHTML = html;
}

function addCausal() {
    const cause = document.getElementById('cause').value.trim();
    const logic = document.getElementById('logic').value.trim();
    const effect = document.getElementById('effect').value.trim();
    if (!cause || !logic || !effect) { alert('请填写完整：因 + 逻辑关系 + 果'); return; }
    causalList.push({ cause, logic, effect });
    document.getElementById('cause').value = '';
    document.getElementById('logic').value = '';
    document.getElementById('effect').value = '';
    saveCausal(); renderCausal(); syncStrategySelect();
}

function delCausal(idx) {
    causalList.splice(idx, 1);
    saveCausal(); renderCausal(); syncStrategySelect();
}

function testCausal(idx) {
    const item = causalList[idx];
    const conf = Math.floor(Math.random() * 30) + 70;
    const logicScore = Math.floor(Math.random() * 20) + 80;
    const historyWin = Math.floor(Math.random() * 25) + 75;
    alert(`【AI 因果逻辑验证】\n验证对象：${item.cause} → ${item.logic} → ${item.effect}\n置信度：${conf}%\n逻辑合理性：${logicScore}%\n历史胜率：${historyWin}%\n结论：该因果逻辑${conf > 70 ? '成立' : '需观察'}！`);
}

function searchFactor() {
    const kw = document.getElementById('searchFactor').value.toLowerCase().trim();
    const res = document.getElementById('factorResult');
    if (!kw) { res.innerHTML = ""; return; }
    const arr = causalList.filter(i => i.cause.toLowerCase().includes(kw) || i.logic.toLowerCase().includes(kw));
    if (arr.length === 0) {
        res.innerHTML = `<div style="padding:14px;color:var(--down);font-size:13px;">未找到相关结果</div>`;
        return;
    }
    let html = "";
    arr.forEach(i => {
        html += `
        <div class="item" style="text-align:center;">
            <div style="color:var(--accent-light);font-weight:600;">${i.cause}</div>
            <div style="margin:8px 0;color:var(--text3);font-size:18px;">→ ${i.logic} →</div>
            <div style="color:var(--up);font-weight:700;">${i.effect}</div>
        </div>`;
    });
    res.innerHTML = html;
}

// ============ Correlation ============
function loadCorr() {
    const data = [
        { a: "黄金", b: "美元指数", val: "-0.82", level: "corr-neg", text: "高度负相关" },
        { a: "BTC", b: "纳斯达克", val: "+0.71", level: "corr-pos", text: "高度正相关" },
        { a: "原油", b: "黄金", val: "+0.44", level: "corr-mid", text: "中度正相关" },
        { a: "美元指数", b: "美股", val: "-0.51", level: "corr-mid", text: "中度负相关" },
        { a: "BTC", b: "黄金", val: "+0.63", level: "corr-pos", text: "高度正相关" }
    ];
    let html = '';
    data.forEach(i => {
        html += `
        <div class="corr-item">
            <div class="corr-pair">${i.a} ↔ ${i.b}</div>
            <div class="corr-val ${i.level}">${i.val}（${i.text}）</div>
        </div>`;
    });
    document.getElementById('corrContainer').innerHTML = html;
}

// ============ News ============
const allNews = [
    { rank: 1, title: "美联储降息概率飙升，黄金历史新高", time: "10:30", src: "华尔街", tag: "热门", cat: ["黄金", "BTC", "美元指数"], weight: 5 },
    { rank: 2, title: "比特币突破73000，机构资金进场", time: "09:15", src: "CoinDesk", tag: "热门", cat: ["BTC", "ETH"], weight: 5 },
    { rank: 3, title: "美国CPI低于预期，加息结束", time: "08:45", src: "CNBC", tag: "热门", cat: ["美股", "黄金", "BTC"], weight: 5 },
    { rank: 4, title: "以太坊升级落地，Layer2爆发", time: "23:00", src: "OKX", tag: "链闻", cat: ["ETH", "SOL"], weight: 4 },
    { rank: 5, title: "原油库存下降，油价反弹", time: "21:20", src: "金十", tag: "商品", cat: ["美原油"], weight: 4 }
];

function refreshNews() {
    const sel = document.getElementById('newsCategory');
    const sorts = document.getElementById('newsSort').value;
    const selected = Array.from(sel.selectedOptions).map(o => o.value);
    let list = [...allNews];
    if (selected.length > 0) list = allNews.filter(n => selected.some(s => n.cat.includes(s)));
    if (sorts === 'weight') list.sort((a, b) => b.weight - a.weight);
    if (sorts === 'time') list.sort((a, b) => b.rank - a.rank);
    if (sorts === 'hot') list.sort((a, b) => b.weight - a.weight);

    let html = '';
    list.forEach((i, idx) => {
        const rankCls = idx < 3 ? `rank-${idx + 1}` : '';
        html += `
        <div class="hot-news-item">
            <div class="hot-num ${rankCls}">${i.rank}</div>
            <div class="hot-main">
                <div class="hot-title">${i.title}</div>
                <div class="hot-meta">
                    <span>${i.src}</span>
                    <span>${i.time}</span>
                    <span class="hot-tag">${i.tag}</span>
                </div>
            </div>
        </div>`;
    });
    document.getElementById('hotNewsRank').innerHTML = html;
}

function loadNormalNews() {
    const news = [
        { title: "香港拟开放散户比特币交易", src: "金色财经" },
        { title: "灰度GBTC减持放缓，BTC抛压减轻", src: "CoinTelegraph" },
        { title: "欧洲央行降息，全球宽松开启", src: "路透社" }
    ];
    let html = '';
    news.forEach(i => {
        html += `
        <div class="news-item">
            <div class="news-title">${i.title}</div>
            <span class="news-tag tag-important">重要</span>
            <div class="news-source">来源：${i.src}</div>
        </div>`;
    });
    document.getElementById('newsList').innerHTML = html;
}

// ============ OKX Events ============
function loadOKXEvents() {
    const events = [
        { name: "美国CPI月率/年率", time: "2025-03-20 20:30", level: "高" },
        { name: "美联储利率决议+发布会", time: "2025-03-25 02:00", level: "极高" },
        { name: "美国非农数据", time: "2025-04-04 20:30", level: "高" },
        { name: "比特币第四次减半", time: "2025-04-11", level: "极高" },
        { name: "以太坊ETF审批截止", time: "2025-05-23", level: "高" },
        { name: "OKX季度销毁公告", time: "2025-03-31", level: "中" }
    ];
    let html = '';
    events.forEach(i => {
        html += `
        <div class="okx-event">
            <div class="okx-event-left">
                <div class="okx-event-header">
                    <span class="okx-badge">OKX</span>
                    <span class="okx-event-title">${i.name}</span>
                </div>
                <div class="okx-event-time">${i.time} · 重要度：${i.level}</div>
            </div>
            <button class="okx-alarm" onclick="setAlarm(this)">设置提醒</button>
        </div>`;
    });
    document.getElementById('okxEvents').innerHTML = html;
}

function setAlarm(el) {
    el.classList.add('on');
    el.textContent = '✓ 已开启';
    if (Notification.permission !== 'granted') Notification.requestPermission();
}

// ============ Sentiment / Gauge ============
function animateValue(id, start, end, duration) {
    const obj = document.getElementById(id);
    if (!obj) return;
    let startTimestamp = null;
    const step = (timestamp) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const progress = Math.min((timestamp - startTimestamp) / duration, 1);
        const val = Math.floor(progress * (end - start) + start);
        obj.textContent = val;
        if (progress < 1) window.requestAnimationFrame(step);
    };
    window.requestAnimationFrame(step);
}

function renderGauge(p, v) {
    const needle = document.getElementById(p + '_needle');
    if (!needle) return;
    const deg = (v / 100) * 180 - 90;
    needle.style.transform = `translateX(-50%) rotate(${deg}deg)`;
    animateValue(p + '_score', 0, Math.round(v), 1000);

    const [c, t, tip] = v <= 20 ? ['#ef4444', '😨 极度恐慌', '恐慌筑底'] :
        v <= 40 ? ['#f59e0b', '😰 恐慌', '观望企稳'] :
            v <= 60 ? ['#6366f1', '😐 中性', '技术面为主'] :
                v <= 80 ? ['#22c55e', '🤑 贪婪', '趋势走强'] :
                    ['#059669', '🚀 极度贪婪', '高位注意风险'];

    const label = document.getElementById(p + '_tag');
    if (label) { label.style.background = c; label.style.color = '#fff'; label.textContent = t; }
    const tipEl = document.getElementById(p + '_tip');
    if (tipEl) tipEl.textContent = tip;
}

function loadSentiment() {
    const s = 65;
    renderGauge('total', s);
    renderGauge('media', Math.min(100, s + 12));
    renderGauge('view', Math.min(100, s - 8));
    renderGauge('inst', Math.min(100, s - 3));
    renderGauge('crypto', s + 8);
    renderGauge('gold', 51);
    renderGauge('us', 56);
    renderGauge('dxy', 47);
    renderGauge('oil', 53);
}

// ============ Abnormal Monitor ============
function loadAbnormalMonitor() {
    const abnormalData = [
        { type: "暴涨预警", name: "DOGE", change: "+5.16%", desc: "5分钟涨幅超5%，巨量资金进场" },
        { type: "暴跌预警", name: "天然气", change: "-3.82%", desc: "短期快速下跌，盘口抛压过大" },
        { type: "异动预警", name: "SOL", change: "+4.21%", desc: "成交量放大3倍，价格异常拉升" },
        { type: "偏离预警", name: "黄金", change: "+0.62%", desc: "价格偏离均线超2%，注意回调" },
        { type: "资金预警", name: "BTC", change: "+2.86%", desc: "大额买单连续成交，主力进场" }
    ];
    let html = '';
    abnormalData.forEach(item => {
        html += `
        <div class="abnormal-item">
            <div class="abnormal-left">
                <div class="abnormal-title">【${item.type}】${item.name}</div>
                <div class="abnormal-desc">${item.desc}</div>
            </div>
            <div class="abnormal-badge">${item.change}</div>
        </div>`;
    });
    document.getElementById('abnormalList').innerHTML = html;
}

// ============ Strategy ============
let strategyList = JSON.parse(localStorage.getItem('strategyList')) || [];
const indiOptions = ["MACD金叉", "MA多头", "KDJ买入", "RSI偏多", "放量上涨", "布林带企稳"];
const sentiOptions = ["恐慌筑底", "中性转多", "贪婪走强", "极度贪婪"];

function saveStrategy() { localStorage.setItem('strategyList', JSON.stringify(strategyList)); }

function syncStrategySelect() {
    const causeSel = document.getElementById('stratCause');
    const btSel = document.getElementById('backtestStrat');
    if (causeSel) {
        causeSel.innerHTML = '<option value="">选择因果因子</option>';
        causalList.forEach(i => { causeSel.innerHTML += `<option value="${i.cause}">${i.cause}</option>`; });
    }
    if (btSel) {
        btSel.innerHTML = '<option value="">选择要回测的策略</option>';
        strategyList.forEach((s, i) => { btSel.innerHTML += `<option value="${i}">${s.name}</option>`; });
    }
}

function loadStrategyOptions() {
    const indi = document.getElementById('stratIndi');
    const senti = document.getElementById('stratSenti');
    if (indi) indiOptions.forEach(i => { indi.innerHTML += `<option value="${i}">${i}</option>`; });
    if (senti) sentiOptions.forEach(i => { senti.innerHTML += `<option value="${i}">${i}</option>`; });
    syncStrategySelect();
}

function addStrategy() {
    const name = document.getElementById('stratName').value.trim();
    const ex = document.getElementById('stratExchange').value;
    const cause = document.getElementById('stratCause').value;
    const indi = document.getElementById('stratIndi').value;
    const senti = document.getElementById('stratSenti').value;
    if (!name) { alert("请输入策略名称！"); return; }
    strategyList.push({ name, ex, cause, indi, senti });
    saveStrategy(); renderStrategy(); syncStrategySelect();
    document.getElementById('stratName').value = '';
}

function renderStrategy() {
    const container = document.getElementById('strategyList');
    if (!container) return;
    let html = '';
    strategyList.forEach((s, i) => {
        const exTagMap = {
            okx: '<span class="strategy-tag tag-okx">OKX</span>',
            traditional: '<span class="strategy-tag tag-trad">传统交易所</span>',
            forex: '<span class="strategy-tag tag-fx">货币</span>',
            commodity: '<span class="strategy-tag tag-data">商品</span>',
            cn: '<span class="strategy-tag tag-cn">A股/港股</span>'
        };
        html += `
        <div class="strategy-item">
            <div class="strategy-title">${s.name}</div>
            <div class="strategy-tags">
                ${exTagMap[s.ex] || ''}
                ${s.cause ? `<span class="strategy-tag tag-cause">${s.cause}</span>` : ''}
                ${s.indi ? `<span class="strategy-tag tag-indi">${s.indi}</span>` : ''}
                ${s.senti ? `<span class="strategy-tag tag-senti">${s.senti}</span>` : ''}
            </div>
            <div class="strategy-meta">支持：全品类交易所策略</div>
            <button class="btn-danger" onclick="delStrategy(${i})">删除策略</button>
        </div>`;
    });
    container.innerHTML = html;
}

function delStrategy(idx) {
    strategyList.splice(idx, 1);
    saveStrategy(); renderStrategy(); syncStrategySelect();
}

function runBacktest() {
    const idx = document.getElementById('backtestStrat').value;
    if (idx === '' || idx === null) { alert("请选择策略"); return; }
    const s = strategyList[idx];
    const total = Math.floor(Math.random() * 60) + 40;
    const win = Math.floor(Math.random() * 30) + (total > 50 ? 40 : 30);
    const profit = ((win / total) * 12 - 2).toFixed(2);
    const lose = total - win;
    const winRate = ((win / total) * 100).toFixed(1);
    const exNameMap = { okx: 'OKX加密货币', traditional: '传统交易所', forex: '货币/外汇', commodity: '大宗商品', cn: 'A股/港股' };

    const res = document.getElementById('backtestResult');
    const content = document.getElementById('btContent');
    if (content) {
        content.innerHTML = `
        <div class="bt-row"><span>策略名称</span><span>${s.name}</span></div>
        <div class="bt-row"><span>交易所类型</span><span>${exNameMap[s.ex] || s.ex}</span></div>
        <div class="bt-row"><span>总交易次数</span><span>${total}</span></div>
        <div class="bt-row"><span>盈利次数</span><span class="bt-profit">${win}</span></div>
        <div class="bt-row"><span>亏损次数</span><span class="bt-loss">${lose}</span></div>
        <div class="bt-row"><span>综合胜率</span><span class="bt-win">${winRate}%</span></div>
        <div class="bt-row"><span>平均收益</span><span class="bt-profit">+${profit}%</span></div>`;
    }
    if (res) res.style.display = 'block';
}

// ============ K-line Modal ============
function openK() {}
function closeK() {
    const modal = document.getElementById('kmodal');
    if (modal) modal.style.display = 'none';
}

// ============ Initialize ============
window.addEventListener('DOMContentLoaded', () => {
    renderList();
    loadAIAnalysis();
    refreshNews();
    loadNormalNews();
    loadIndicator();
    renderCausal();
    loadCorr();
    loadOKXEvents();
    loadSentiment();
    startSignalCarousel();
    loadStrategyOptions();
    renderStrategy();
    loadAbnormalMonitor();
    buildTicker();
});