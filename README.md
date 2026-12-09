# 右侧交易技术面分析看板与逐日推演训练场

面向 **手机 PWA 全屏 + 桌面端宽屏** 的零成本个人右侧交易投研与刷题终端。聚焦 **黄金（`GLD` / `GC=F`）、美光（`MU`）、英伟达（`NVDA`）**，围绕 **「宏观流动性顺逆风 → 因果市场结构（`HH/HL/LH/LL`、`BOS/CHoCH`、`⚡ Sweep`）→ 激进试错 vs 稳健右侧双剧本 → 逐日盲测推演训练」** 构建。

---

## 核心特性

1. **📊 实战总览雷达**：一屏展示 `GLD (+GC=F)`、`MU`、`NVDA` 的六态右侧信号灯、双周期趋势、宏观流动性风向徽章（可直达宏观流动性总闸）、止损失效位与禁止行为红线。
2. **📈 K 线研判台（复用 `KLineChart v9` + 可选 TradingView 免费 Widget）**：
   - 自动叠加因果 `HH/HL/LH/LL`、`BOS/CHoCH`、`⚡ 扫流动性` 与 **TradingView 风格红绿 R:R 盈亏比框**；
   - 支持内置 `MA 10/20/50/200`、`VOL / MACD / RSI` 与原生交互画线工具（水平线/趋势线/斐波那契）；
   - 右上角支持一键切换 **TradingView 官方免费实盘图**，随时查看 15m/1h/4h 多周期；
   - 完整呈现 **If-Then 激进 vs 稳健双剧本卡** 与 **6 项透明右侧 Checklist**。
3. **🎮 三阶逐日推演训练场（四重物理防剧透）**：
   - 严格物理切片 `bars.slice(0, warmup + step + 1)`、220 日历史预热、滞后 3 日因果高低点确认、盲测隐藏标的/年份与结果型标题；
   - 支持 **① 教练带练（脚本全开） / ② 手动画线验真 / ③ 纯盲测冲榜**，内置 **8 大真实历史精选关卡 + 无限随机盲测**；
   - 盘中触价止损（含跳空滑点还原）、自动 2%=1R 以损定仓、快捷键操作（`Space/→`、`L`、`S`、`C`、`F`）与 **个人期望值实验室（ECharts 5）**。
4. **📚 5 堂右侧交易交互微课 + 开源 Pine Script v5**：随堂选择题 + 一键跳入对应历史关卡实操，并附赠与 `scripts/ta_config.json` 100% 同步的 TradingView / DegenView Pine Script v5 脚本。

---

## 本地运行与数据更新

### 1. 拉取最新行情与重建静态快照（纯 Python 3 标准库，零第三方依赖）

```bash
python3 scripts/fetch_data.py --output-dir public/data
```

所有指标参数与标的池均外置在 `scripts/ta_config.json`，可自由增删标的或微调 `pivot_left/right`、`swing_atr_mult`、`stop_atr_buffer` 等阈值。

### 2. 本地启动与生产构建

```bash
npm install
npm run dev
# 生产静态打包
npm run build
npm run preview
```

---

## 上线到 GitHub Pages（全自动定时更新）

1. 在 GitHub 新建空仓库（例如 `QB-Gan/right-side-ta`）。
2. 在本目录绑定远程并推送：
   ```bash
   git remote add origin git@github.com:QB-Gan/right-side-ta.git
   git push -u origin main
   ```
3. 在 GitHub 仓库 `Settings → Pages` 中将 **Source** 设为 **GitHub Actions**。
4. `.github/workflows/update-data.yml` 将每 6 小时自动运行 `fetch_data.py` 更新 `public/data/` 并重新构建发布至 GitHub Pages（也可在 Actions 页面随时手动触发）。

### 备选：Cloudflare Pages 静态部署

```bash
python3 scripts/fetch_data.py --output-dir public/data
npm run build
npx wrangler pages deploy dist --project-name right-side-ta
```
