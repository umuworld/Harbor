# Harbor

运行在 macOS 本地的多市场看盘、本地 RAG 知识库与 TradingAgents 多智能体研报工作台。

分析内核直接基于未修改的 [TauricResearch/TradingAgents v0.6.0](https://github.com/TauricResearch/TradingAgents)（commit `1394a3f72aa4393e1a98f51b382434c4b4c2d972`），外围补齐了原生 macOS 桌面壳、A 股/港股本土化适配、免费实时行情、多周期深度历史 K 线、本地混合检索知识库以及与研究进程隔离的 OKX 手动/自动执行壳。

> 仅供研究学习与个人复盘使用，不构成任何投资建议。实盘下单前请先用模拟盘核对仓位和风控上限。

---

## 相比早期版本（v0.6.x）做了哪些改动

早期版本只是一个“本地启动 Python + 弹浏览器标签页”的看盘和研报原型，日常用下来有不少明显短板。`v0.7.0` 主要围绕下面 6 件事重做和补齐：

### 1. 改成原生 macOS 桌面软件，修复聚焦（Spotlight）搜不到的问题
- **干了什么**：用 Swift（AppKit + WKWebView）重写桌面壳 [macos/HarborApp.swift](macos/HarborApp.swift)，内置无浏览器启动的本地后端；支持深色标题栏、原生菜单和快捷键（`⌘C/V/X/A/Z`、`⌘R`、`⌘+/-`、`⌘,`、`⌘P`、`⌘W`、`⌘Q`）、原生文件选择框、原生保存面板导出 Markdown、系统打印/导出 PDF、副窗口打开研报详情，以及外链自动交回默认浏览器。正式安装目录从 `~/Applications/Harbor.app` 迁到 `/Applications/Harbor.app`，补齐 `Info.plist` 分类字段并刷新 LaunchServices 和 Spotlight 索引。
- **为什么这么干**：以前每次打开都要挂着浏览器标签页，关错标签或者多开端口经常串会话；装在用户目录 `~/Applications` 下，Spotlight 和启动台也经常搜不到。没用 Electron 是因为不想为了一个本地工具打包上百兆 Chromium 运行时，macOS 自带的 WKWebView 体积小（编译产物约 200 KB）、启动快，界面和系统更统一。

### 2. 保留原版 TradingAgents 内核，补上本地混合 RAG 与秒级追问
- **干了什么**：`vendor/TradingAgents/` 保持原版 v0.6.0 一行未改，真实调用 `TradingAgentsGraph.stream_run` 跑完分析师、多空辩论、交易员、风控和组合经理流程。外围新增 [rag_store.py](rag_store.py) 和 [rag_chat.py](rag_chat.py)，用 `SQLite FTS5`（中文双字分词 BM25）+ `sqlite-vec` 向量检索 + RRF 混合排序搭建本地知识库，支持导入 PDF / Markdown / TXT / CSV 以及将历史研报自动归档入库。看盘页右侧 AI 抽屉分成两路：「秒级 RAG 追问」（走原版 LLM 客户端直接流式回答并带原文引用编号）和「多智能体辩论」（跑完整原版团队）。
- **为什么这么干**：老版本每次在图边问个小问题都要跑整套多智能体，耗时几分钟、费用也高；但如果为了快去自己写一套“假 Agent”，就偏离了基于 TradingAgents 原版的初衷。拆成两路之后，查指标、看画线和查知识库能几秒出结果，需要完整多空论证时再走原版多智能体。检索层直接复用 SQLite，不用额外部署 Docker 或独立向量数据库，单文件方便备份迁移。

### 3. 补齐 A 股与港股适配（参考 TradingAgents-CN 思路）
- **干了什么**：新增 [cn_market.py](cn_market.py)，支持沪深主板、创业板、科创板、北交所（含 `92xxxx`）和 ETF 代码自动补全后缀，以及港股（HKEX）代码统一转换；内置各板块交易规则和涨跌停限制（±10% / ±20% / ±30% / T+1 / 港股 T+0 无涨跌停）、涨跌停/炸板/连板状态识别、图表面板红涨绿跌切换、每日资讯新增恒生指数（`^HSI`）港股板块、研报一键导出 Markdown / PDF，以及可选的 Tushare Pro 令牌配置。标的搜索接入东方财富 Suggest（主）和新浪 Suggest（备），支持全市场代码和中文名查询。
- **为什么这么干**：早期版本主要靠静态热门表加 Yahoo 搜索，搜 A 股中文名经常查不到结果，Yahoo 对 A 股盘中状态、涨跌停和前复权口径也不友好。把中文市场逻辑集中在 `cn_market.py` 外围适配层，既能补齐看盘和研报数据，也不会改动上游 `TradingAgents` 源码。

### 4. 接入免费实时行情流、分钟级周期和深度历史 K 线
- **干了什么**：
  - 图表和 AI 上下文新增 `1m / 5m / 15m` 分钟周期（共 9 个周期：`1m / 5m / 15m / 1h / 4h / 1d / 3d / 1w / 1mo`）。
  - 新增 [live_feed.py](live_feed.py) 和 `GET /api/market/stream` SSE 推送：OKX 加密货币与 XAUT 直连免费公共 WebSocket（`tickers` + `candle` 频道，自动识别 macOS HTTP 代理，异常自动退回 2 秒 REST 轮询）；A 股盘中 3 秒刷新东方财富/新浪快照，午休和休市自动降频到 30 秒并明确标出交易时段；港美股如实标明延迟来源，不伪造实时价。
  - 多源分层补齐历史 K 线：A 股/港股日线、三日、周线、月线走腾讯前复权接口，支持一路翻页查到上市初期；A 股 `5m / 15m / 1H / 4H` 走新浪接口一次拉取 1023 根；Yahoo `1H / 4H` 范围从 60 天扩到 730 天，日/周/月扩到 `max`。
- **为什么这么干**：早期版本全靠前端定时轮询，而且东方财富 `push2his` 在部分网络下容易断开、小时线只有 124 根且向前翻页失效，看个股经常翻到几个月前就卡住。拆开实时通道和分周期历史源后，全部使用免费公开数据源，稳定性和可回溯时间跨度都明显改善。

### 5. K 线视觉降噪、统一深色界面、修复 Mac 触控板交互
- **干了什么**：
  - 重排 SVG 图层顺序为 `K 线主体 > 用户画线 > MA 均线 > 斐波那契 > 背景网格`；MA 调细至 1px 并降低透明度和饱和度；斐波那契淡化色块并将数值标签统一对齐到右侧价格轴旁，避免压住 K 线；左上角加上一键隐藏指标和隐藏画线开关。
  - 把早期“看盘页全黑、资讯/设置页全白”的割裂风格统一为深色终端配色，切页面不再闪白屏。
  - 修复 Mac 触控板双指横向滑动被当成缩放的问题（现在可直接左右平移并在到达左边界时自动加载更早历史），同时修掉了缩放到最早边界后视图锁死的问题。
- **为什么这么干**：叠加均线、斐波那契和趋势线后，旧版主图 K 线几乎被盖住；切页面黑白反差太刺眼；Mac 笔记本日常看图基本靠触控板左右滑，以前必须去点左下角「更早」按钮，体验很别扭。

### 6. Mac 钥匙串加密保存研究密钥 + 权限隔离
- **干了什么**：新增 [keychain_store.py](keychain_store.py)，研究类配置（大模型 API Key、FRED / Tushare 令牌、RAG Embedding 配置）默认通过 `/usr/bin/security -i` 标准输入写入 macOS 登录钥匙串，启动时自动恢复；同一服务商改模型名时留空 Key 会自动沿用原密钥。同时故意**不保存 OKX 交易密钥**，交易所凭证继续只留在进程内存中。另外修复了 `app.py` 作为 `__main__` 运行时子模块二次导入导致异常类型失配、返回错误 500 提示的 bug。
- **为什么这么干**：以前每次重启都要重新填大模型 Key 很麻烦，但把密钥明文写进 JSON 或 SQLite 又不安全（很容易误推到 Git）。交给 macOS 钥匙串能兼顾省事和安全，而涉及真实资金的交易所 Key 坚持重启即清空，不替用户自动恢复自动交易。

---

## 技术栈与代码结构

前端采用原生 HTML / CSS / JavaScript + 自研 SVG 图表（无 React/Vue 构建链），后端采用 Python 标准库 `ThreadingHTTPServer` + `SQLite`（含 `FTS5` 与 `sqlite-vec`），macOS 桌面壳采用原生 Swift（`AppKit` + `WKWebView`）。

| 路径 | 职责 |
| --- | --- |
| `app.py` | 本地 HTTP 服务、会话鉴权、核心 Engine、配置与交易风控边界 |
| `market_data.py` | 统一只读行情入口、代码格式转换与版本标识 |
| `symbols.py` | 多市场标的搜索、行情路由与 Yahoo 历史/报价适配 |
| `cn_market.py` | A 股/港股代码规则、涨跌停与板块状态、东财/新浪/腾讯多源行情 |
| `live_feed.py` | OKX 公共 WebSocket 中继与 A 股/港美股自适应 SSE 实时流 |
| `rag_store.py` | 本地混合 RAG 存储（SQLite FTS5 中文分词 + `sqlite-vec` + RRF + PDF/MD 解析） |
| `rag_chat.py` | 秒级流式 RAG 问答（独立子进程调用原版 LLM 客户端） |
| `ta_bridge.py` / `ta_worker.py` | 原版 `TradingAgentsGraph` 子进程调度、互斥锁、取消与结果归档 |
| `ta_okx_data.py` / `ta_symbol_data.py` | 供原版 TradingAgents 使用的隔离行情与技术指标适配 |
| `briefing_data.py` | 每日资讯多源公开新闻采集、数据覆盖校验与 FRED 适配 |
| `chat_bridge.py` | 看盘页 AI 追问 SSE 路由、上下文校验与断线取消 |
| `keychain_store.py` | macOS 登录钥匙串加密读写（仅研究类凭证，不存交易密钥） |
| `macos/HarborApp.swift` | 原生 macOS AppKit + WKWebView 桌面壳 |
| `static/` | 前端源码模块与构建产物 `static/app.js`（由 `scripts/build_frontend.py` 合并） |
| `scripts/` | 前端打包脚本（`build_frontend.py`）与 macOS `.app` 构建脚本（`build_mac_app.py`） |
| `vendor/TradingAgents/` | 未修改的 `TauricResearch/TradingAgents v0.6.0` 上游源码与许可证 |
| `tests/` | Python 与 Node 自动化回归测试 |

---

## 快速开始（macOS）

### 环境要求
- macOS 13+（Apple Silicon 或 Intel）
- Python 3.11 或 3.12（推荐搭配 `uv`）
- 如需编译原生 `Harbor.app`，需要安装 Xcode Command Line Tools（`xcode-select --install`）

### 方式一：源码直接运行

```bash
git clone https://github.com/umuworld/Harbor.git
cd Harbor

# 1. 创建虚拟环境并安装锁定依赖 + 本地可编辑原版 TradingAgents
uv venv --python 3.12 .venv
# 也可以直接双击目录里的「安装 TradingAgents.command」
grep -v '^-e ./vendor/TradingAgents$' requirements-lock.txt > /tmp/harbor-req.txt
uv pip install --python .venv/bin/python -r /tmp/harbor-req.txt -e ./vendor/TradingAgents
rm -f /tmp/harbor-req.txt

# 2. 启动本地工作台（会自动打开本地页面）
.venv/bin/python -E -B app.py
```

没有 `uv` 也可以用标准 `python3.12 -m venv .venv` 和 `.venv/bin/pip install` 完成同样步骤。

### 方式二：打包安装为原生 `/Applications/Harbor.app`

完成上面第 1 步（准备好 `.venv`）后，直接构建原生桌面应用：

```bash
.venv/bin/python scripts/build_mac_app.py --install
```

安装完成后可以直接通过 **聚焦搜索（⌘ + Space）输入 `Harbor`** 或在「应用程序」打开。后续修改源码后刷新前端并更新应用：

```bash
python3 scripts/build_frontend.py
python3 scripts/build_mac_app.py --update
```

---

## 模型与数据源配置说明

在软件左侧进入 **「账户与设置 → 03 / TradingAgents 原版模型配置」**，支持以下服务商：
- **DeepSeek**（模型 ID 严格区分大小写，请填全小写，例如快速模型 `deepseek-flash`，深度模型 `deepseek-flash` 或 `deepseek-v4-pro`）
- **通义千问中国站（`qwen-cn`）**、**智谱中国站（`glm-cn`）**
- **OpenAI**、**Anthropic**、**Google**、**OpenRouter**、**自定义 OpenAI 兼容接口**、**本机 Ollama**

配置说明：
1. 选用的模型需要支持工具调用（Tool Calling），否则原版分析师无法调用数据工具。
2. 勾选「在 Mac 钥匙串中加密记住」后，重启软件会自动恢复模型、FRED/Tushare 和 RAG Embedding 配置；同一服务商仅改模型名时，API Key 框留空即可复用原密钥。
3. 公开看盘行情（OKX / A 股 / 港股 / 美股 / 期货）和本地关键词检索都不需要填任何 API Key，打开就能用。

---

## 安全边界与当前限制

- **研究与交易严格隔离**：模型运行在独立子进程中，拿不到 OKX API Key，也没有下单工具；每日资讯、标的专项研报、RAG 追问生成的结果全部禁止直接绑定下单。
- **不落盘明文密钥**：代码仓库、本地 SQLite 数据库和日志都不写 API Key；OKX 交易密钥仅存进程内存，退出即清，自动交易重启默认关闭。
- **不伪造实时行情和缺失数据**：港美股和部分公开接口存在延迟时界面会明确标明来源与更新时间；未配置 FRED 密钥或财务接口缺失时保留 `DATA_UNAVAILABLE`，不允许模型靠新闻瞎猜数值。
- **图表实现边界**：K 线、技术指标、斐波那契和江恩画线均由项目自行实现，交互参考 TradingView 习惯，不承诺与 TradingView 逐像素或全口径一致，详见 [图表实现说明.md](图表实现说明.md)。

---

## 运行测试

```bash
# Python 回归测试（默认走离线和本地回环测试，不消耗付费模型额度、不发真实订单）
.venv/bin/python -m pytest -q tests

# 前端纯 Node 核心逻辑测试（其余 DOM 交互测试需额外安装 jsdom）
for f in tests/test_chart_history.cjs tests/test_chart_math.cjs tests/test_chart_state.cjs \
         tests/test_chart_visual_hierarchy.cjs tests/test_market_loading.cjs tests/test_rag_frontend.cjs; do
  node "$f"
done
```

---

## 上游项目与致谢

- 原版多智能体框架：[TauricResearch/TradingAgents](https://github.com/TauricResearch/TradingAgents)（v0.6.0，Apache-2.0 License，源码与完整协议保留于 [vendor/TradingAgents/](vendor/TradingAgents/)，见 [UPSTREAM.md](UPSTREAM.md)）。
- A 股/港股本土化思路参考：[hsliuping/TradingAgents-CN](https://github.com/hsliuping/TradingAgents-CN)。
- 前端本地 Markdown 渲染：[markdown-it](https://github.com/markdown-it/markdown-it)（协议见 [static/vendor/markdown-it.LICENSE](static/vendor/markdown-it.LICENSE)）。
