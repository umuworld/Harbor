'use strict';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = (n, digits = 2) => Number(n).toLocaleString('en-US', {maximumFractionDigits: digits});
const when = t => t ? new Date(t * 1000).toLocaleString('zh-CN', {month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}) : '—';
let activeResearch = null, selectedReport = null, latestResearch = null, reportBound = null;
let currentSymbol = null;
let activeBriefing = null, latestBriefing = null, selectedBriefing = null, briefingSequence = 0;
let csrf = '', state = null, currentProposal = null, autoReview = null, exitProposal = false, toastTimer;

function toast(message, error = false) {
  $('toast').textContent = message;
  $('toast').className = error ? 'error' : '';
  $('toast').style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').style.display = 'none', error ? 9000 : 5000);
}
async function api(path, data, extra = {}) {
  const options = data === undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json','X-Harbor-Token':csrf},body:JSON.stringify(data)};
  const response = await fetch('/api/' + path, {...options, ...extra, credentials:'same-origin'});
  const result = await response.json();
  if (!response.ok) {
    const old=response.status===404 && /^(symbols|symbol-|agents\/|market\/)/.test(path);
    const error=new Error(old?'当前后端尚未包含此接口。请退出 Harbor 应用后重新打开；只关闭网页不会重启后端。':result.error||'操作未完成');error.status=response.status;
    if(old&&!api.warnedOld){api.warnedOld=true;console.warn('Harbor 前后端版本不一致。先通过 Dock 菜单退出 Harbor；终端运行的旧服务按 Ctrl+C。再执行：open -a "$HOME/Applications/Harbor.app"。不要只刷新网页。详细排查见安装目录《本地重启与行情调试.md》。');}
    throw error;
  }
  return result;
}
async function busy(button, action) {
  if (button.disabled) return;
  const text = button.textContent;
  button.disabled = true; button.textContent = '处理中…';
  try { return await action(); }
  catch (e) { toast(e.message || '无法连接本地程序', true); }
  finally { button.disabled = false; button.textContent = text; }
}
function page(name) {
  if (!$(name)?.classList.contains('page')) return;
  document.body.classList.toggle('chart-page', name === 'overview');
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === name));
  document.querySelectorAll('.nav').forEach(n => n.classList.toggle('active', n.dataset.page === name));
  $('page-title').textContent = {overview:'市场总览',briefing:'每日资讯',knowledge:'知识库 · RAG',manual:'确认交易',auto:'自动交易',records:'订单与记录',settings:'账户与设置'}[name];
  history.replaceState(null, '', '#' + name);
  window.scrollTo({top:0});
  if (name === 'overview') {
    requestAnimationFrame(() => HarborChart.resize());
    if (typeof syncLiveStream === 'function') syncLiveStream();
  } else if (typeof stopLiveStream === 'function') {
    stopLiveStream();
  }
  if (name === 'knowledge' && typeof ragWorkspace !== 'undefined') ragWorkspace.refresh();
}
$('drawing-count').addEventListener('click', () => {
  if ($('indicator-drawer').classList.contains('hidden')) $('toggle-indicators').click();
  $('drawing-list').scrollIntoView({block:'nearest'});
});
document.querySelectorAll('[data-page],[data-go]').forEach(button => button.addEventListener('click', () => page(button.dataset.page || button.dataset.go)));
document.querySelectorAll('.close-dialog').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
function details(rows) { return rows.map(([a,b]) => `<div><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join(''); }

async function refreshStatus() {
  state = await api('status');
  $('foundation-version').textContent = state.foundation.installed ? 'v' + state.foundation.version + ' · 已安装' : '未安装';
  $('foundation-link').href=state.foundation.url;
  const mode = state.environment === 'live' ? '实盘' : '模拟盘';
  $('env-pill').textContent = state.connected ? 'OKX · ' + mode + ' / ' + state.account : '未连接账户';
  $('env-pill').className = 'pill' + (state.connected ? (state.environment === 'live' ? ' live' : ' success') : '');
  $('welcome-notice').classList.toggle('hidden', state.connected);
  $('okx-badge').textContent = state.connected ? '已连接 · ' + mode : '待连接';
  $('okx-badge').className = 'pill' + (state.connected ? ' success' : '');
  $('execution-stat').textContent = state.connected ? mode + '已连接' : '未连接';
  $('execution-note').textContent = state.connected ? 'OKX · 按已保存限制执行' : 'OKX · 等待账户连接';
  $('auto-stat').textContent = state.enabled ? '运行中' : '未启用';
  $('auto-card-label').textContent = state.enabled ? '已启用' : '已关闭';
  $('auto-stat-note').textContent = state.enabled ? '上次检查 ' + when(state.autoLast) : '由你决定何时开始';
  $('nav-auto-dot').className = 'dot' + (state.enabled ? ' green' : '');
  $('auto-page-badge').textContent = state.enabled ? '自动交易运行中 · ' + mode : '自动交易关闭';
  $('auto-page-badge').className = 'pill' + (state.enabled ? ' success' : '');
  $('auto-state-title').textContent = state.enabled ? '自动交易运行中' : '尚未启用';
  $('auto-state-text').textContent = state.enabled ? '按计划运行 TradingAgents，订单受账户限制约束。' : '保存策略和交易限制后，由你主动开启。';
  $('power-symbol').className = 'power-symbol' + (state.enabled ? ' on' : '');
  $('enable-auto').classList.toggle('hidden', state.enabled);
  $('disable-auto').classList.toggle('hidden', !state.enabled);
  $('auto-error').textContent = state.autoError;
  $('ai-badge').textContent = state.ai ? (state.keychain?.ai_saved ? '已配置 · Mac 钥匙串已记住' : '本次会话已配置') : '未连接模型';
  $('ai-badge').className = 'pill' + (state.ai ? ' success' : '');
  if ($('ai-key')) $('ai-key').placeholder = state.ai ? '已配置密钥（留空保留当前密钥；输入新值则覆盖）' : '填一次即可勾选下方由 Mac 钥匙串记住';
  $('data-source-status').textContent = state.dataSources ? (`新闻多源 + 腾讯/新浪/东方财富行情已启用 · FRED ${state.dataSources.fred_configured ? '已配置' : '未配置'} · Tushare Pro ${state.dataSources.tushare_configured ? '已配置' : '未配置'}${state.keychain?.data_sources_saved ? ' · Mac 钥匙串已记住' : ''}`) : '应用更新后请重新启动 Harbor，启用新数据源';
  if (state.rag && typeof ragWorkspace !== 'undefined') ragWorkspace.paintStatus(state.rag);
  const l = state.limits;
  $('limits-summary').innerHTML = Object.keys(l).length ? details([
    ['单笔上限',number(l.order) + ' USDT'],['日累计委托上限',number(l.daily) + ' USDT'],
    ['单品种持仓上限',number(l.position) + ' USDT'],['合约杠杆上限',l.leverage + ' 倍'],['价格偏差上限',l.slippage + '%']
  ]) : '<div class="empty-cell">尚未配置交易限制。<br>配置之前不会提交订单。</div>';
  const s = state.strategy;
  $('strategy-summary').innerHTML = details([['策略品种',s.inst || '尚未设置'],['入场名义金额',s.amount ? number(s.amount) + ' USDT' : '—'],['策略持仓数量',s.inventory || '0'],['小于最小委托的零头',s.dust || '0'],['分析间隔',s.interval ? s.interval + ' 分钟' : '—']]);
  $('exit-strategy').classList.toggle('hidden', !(Number(s.inventory) > 0));
  const oldResearch = $('research-history').value;
  $('research-history').innerHTML = '<option value="">选择已生成或进行中的分析</option>' + state.research.map(j => `<option value="${esc(j.id)}">${esc(j.inst)} · ${j.source === 'auto' ? '自动区' : '确认区'} · ${esc(j.rating || j.stage)} · ${esc(when(j.created))}</option>`).join('');
  if (state.research.some(j => j.id === oldResearch)) $('research-history').value = oldResearch;
  const briefings = state.briefings || [], oldBriefing = $('briefing-history').value;
  $('briefing-history').innerHTML = '<option value="">' + (briefings.length ? '选择已生成或进行中的资讯' : '暂无已生成的资讯') + '</option>' + briefings.map(j => `<option value="${esc(j.id)}">${esc(j.date)} · ${esc(briefingLabel(j))} · ${esc(when(j.created))}</option>`).join('');
  if (briefings.some(j => j.id === oldBriefing)) $('briefing-history').value = oldBriefing;
  $('generate-briefing').disabled = state.enabled || briefings.some(j => ['queued','running'].includes(j.status));
  $('briefing-model-note').textContent = state.enabled ? '自动交易正在运行，停止后可生成资讯。' : state.ai ? '模型已配置。生成需要数分钟，并产生模型费用。' : '先在账户与设置配置模型，再生成每日资讯。无需连接交易账户。';
  $('briefing-today').textContent = new Date().toLocaleDateString('zh-CN', {timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}) + ' · 北京时间';
  if (!latestBriefing && !activeBriefing && briefings.length) {activeBriefing = briefings[0].id;pollBriefing().catch(e => toast(e.message,true));}
  symbolReports.history(state.symbolReports || []);
  renderOrders();
  $('events').innerHTML = state.events.map(e => `<div class="event"><time>${esc(when(e.created))}</time><span>${esc(e.message)}</span></div>`).join('');
}
const states = {submitting:'提交中',unknown:'结果不明 · 待核对',accepted:'已受理 · 待成交',live:'挂单中',partially_filled:'部分成交',filled:'全部成交',canceled:'已撤销 / 部分成交后撤销',mmp_canceled:'已撤销',failed:'提交被拒绝'};
function renderOrders() {
  $('orders-body').innerHTML = state.orders.length ? state.orders.map(o => `<tr>
    <td>${esc(when(o.created))}<small>${esc({manual:'逐笔确认',auto:'自动策略',auto_exit:'确认退出策略'}[o.source] || o.source)}</small></td>
    <td>${esc(o.inst)}<small>${o.side === 'buy' ? '买入' : '卖出'} · ${esc(o.id.slice(-8))}</small></td>
    <td>${number(o.notional)} USDT</td><td>${esc(o.remote.accFillSz || '0')}<small>${o.remote.avgPx ? number(o.remote.avgPx, 8) : '—'}</small></td>
    <td><span class="pill ${o.state === 'filled' ? 'success' : ''}">${esc(states[o.state] || o.state)}</span>${o.error ? '<small>' + esc(o.error) + '</small>' : ''}</td>
    <td>${['live','accepted','partially_filled','unknown','submitting'].includes(o.state) ? `<button class="text-button cancel-order" data-id="${esc(o.id)}">撤单</button>` : '—'}</td></tr>`).join('') : '<tr><td colspan="6" class="empty-cell">当前账户暂无本地订单。</td></tr>';
  document.querySelectorAll('.cancel-order').forEach(b => b.addEventListener('click', () => busy(b, async () => {await api('cancel',{id:b.dataset.id});await refreshStatus();toast('已请求撤单，请以核对后的订单状态为准');})));
}
const instrumentSequences = {};
const instrumentLists=new Map(),marketRequests=new Map();
function marketContext(){return [state?.region||'global',state?.connected?state.account:'public',state?.connected?state.environment:'live'].join(':');}
async function instrumentRows(kind){
  const key=marketContext()+':'+kind,cached=instrumentLists.get(key);
  if(cached&&Date.now()-cached.at<60000)return cached.promise;
  const entry={at:Date.now(),promise:api('instruments?kind='+kind)};
  instrumentLists.set(key,entry);
  while(instrumentLists.size>12)instrumentLists.delete(instrumentLists.keys().next().value);
  try{return await entry.promise;}catch(e){if(instrumentLists.get(key)===entry)instrumentLists.delete(key);throw e;}
}
const symbolReports=HarborSymbols.createReports({api,page,toast,append:appendNewsText,esc,onJobUpdate:()=>chatDrawer?.renderReport?.()});
const instrumentSearch=HarborSymbols.createSearch({api,toast,esc,context:marketContext,
  current:()=>currentSymbol||{symbol:$('watch-inst').value,id:(/^XAU(T)?-/.test($('watch-inst').value)?'commodity:':'crypto:')+$('watch-inst').value},
  analyze:async row=>{
    const onChart=document.body.classList.contains('chart-page');
    if(onChart){
      if(!currentSymbol||currentSymbol.symbol!==row.symbol)switchSymbol(row).catch(()=>{});
      chatDrawer?.openPane?.('report');
      return symbolReports.analyze(row,{stayOnChart:true});
    }
    return symbolReports.analyze(row);
  },
  pick:switchSymbol

});
async function switchSymbol(row){
  ++marketSequence;marketAbort?.abort();quoteAbort?.abort();currentSymbol={...row};
  $('watch-type').value=row.kind||'RESEARCH';
  if(row.kind){if(![...$('watch-inst').options].some(o=>o.value===row.symbol))$('watch-inst').add(new Option(row.symbol,row.symbol));$('watch-inst').value=row.symbol;}
  instrumentSearch.sync();chatDrawer?.sync?.();page('overview');await loadMarket();
}
const ragWorkspace = typeof HarborRAG !== 'undefined' ? HarborRAG.create({api, page, toast, esc, onStatus: () => chatDrawer?.sync?.()}) : null;
const chatDrawer=HarborChat.create({api,token:()=>csrf,append:appendNewsText,toast,
  inspectCitation: hit => ragWorkspace?.inspectCitation(hit),
  ragStatus: () => ragWorkspace?.status?.() || state?.rag || null,
  openKnowledge: () => page('knowledge'),
  openSettings: () => page('settings'),
  reportBridge: symbolReports,
  currentSymbol: () => currentSymbol || {symbol: $('watch-inst').value, name: $('watch-inst').value, market: /^XAU(T)?-/.test($('watch-inst').value) ? 'commodity' : 'crypto'},
  context:()=>{
  const chart=HarborChart.chatContext();if(!chart)return null;
  const symbol=currentSymbol?.symbol||$('watch-inst').value;
  if(chart.symbol!==symbol||chart.period!==HarborChart.period)return null;
  const market=currentSymbol?.market||(/^XAU(T)?-/.test(symbol)?'commodity':'crypto');
  return {symbol,market,timeframe:({'1m':'1m','5m':'5m','15m':'15m','1H':'1h','4H':'4h','1Dutc':'1d','3Dutc':'3d','1Wutc':'1w','1Mutc':'1mo'})[chart.period],chart};
}});
const researchOption=document.createElement('option');researchOption.value='RESEARCH';researchOption.textContent='研究行情';researchOption.disabled=true;$('watch-type').append(researchOption);
window.addEventListener('pagehide',e=>{if(!e.persisted){instrumentSearch.destroy();symbolReports.destroy();ragWorkspace?.destroy?.();}});
async function instruments(prefix) {
  if(prefix==='watch'&&currentSymbol)return true;
  const seq = instrumentSequences[prefix] = (instrumentSequences[prefix] || 0) + 1;
  const select = $(prefix + '-inst'), kind = $(prefix + '-type').value;
  const before = select.value;
  select.disabled = true;
  if(prefix==='watch')instrumentSearch.sync('loading');
  try {
    const rows = await instrumentRows(kind);
    if (seq !== instrumentSequences[prefix]) return false;
    rows.sort((a,b) => {
      const rank = x => ({'BTC':0,'ETH':1,'XAUT':2,'XAU':3}[x.instId.split('-')[0]] ?? 10);
      return rank(a)-rank(b) || a.instId.localeCompare(b.instId);
    });
    select.innerHTML = rows.length ? rows.map(r => `<option value="${esc(r.instId)}">${esc(r.instId)}</option>`).join('') : '<option value="">当前账户无支持产品</option>';
    if (rows.some(r => r.instId === before)) select.value = before;
    if(prefix==='watch')instrumentSearch.sync('ready');
    return true;
  } catch (e) {
    if (seq !== instrumentSequences[prefix]) return false;
    select.innerHTML = '<option value="">无法获取产品，请重选类型重试</option>';
    if(prefix==='watch')instrumentSearch.sync('error');
    throw e;
  } finally { if (seq === instrumentSequences[prefix]) select.disabled = false; }
}
['manual','auto','watch'].forEach(prefix => $(prefix + '-type').addEventListener('change', async () => {try {if(prefix==='watch'){currentSymbol=null;++marketSequence;}const current = await instruments(prefix);if(current && prefix==='watch')await loadMarket();}catch(e){toast(e.message,true);}}));
function quoteLabel(t,source='',meta=null){
  const stamp=Number(t.ts),age=Number.isFinite(stamp)&&stamp>0?Math.max(0,Math.floor((Date.now()-stamp)/1000)):null;
  const lag=age===null?'来源时间未知':age<60?age+'秒前':age<3600?Math.floor(age/60)+'分钟前':Math.floor(age/3600)+'小时前';
  const extras=[];
  if(meta?.turnoverRatePct!=null&&Number.isFinite(Number(meta.turnoverRatePct)))extras.push('换手 '+Number(meta.turnoverRatePct).toFixed(2)+'%');
  if(meta?.volumeRatio!=null&&Number.isFinite(Number(meta.volumeRatio)))extras.push('量比 '+Number(meta.volumeRatio).toFixed(2));
  if(meta?.sessionLabel&&(meta.session==='closed'||meta.session==='lunch'))extras.push(meta.sessionLabel);
  else if(source.includes('Yahoo'))extras.push('可能延迟 / 休市');
  $('quote-time').textContent=(stamp?new Date(stamp).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+' · ':'')+lag+(extras.length?' · '+extras.join(' · '):'');
  $('quote-time').title='显示数据源报价时间（北京时间），不是本机刷新时间。';
}
let lastQuoteState=null,lastPaintedSymbol='',lastPaintedPrice=null,priceFlashTimer=null;
function paintQuote(t,publicMarket=false,meta=null){
  lastQuoteState={t,publicMarket,meta};
  const price=Number(t.last),sym=meta?.instId||currentSymbol?.symbol||$('watch-inst').value;
  const priceEl=$('market-price');
  priceEl.textContent=Number.isFinite(price)&&price>0?number(price,price<1?6:2):'—';
  const cnUp=typeof HarborChart!=='undefined'&&HarborChart.cnColors&&HarborChart.cnColors();
  if(sym===lastPaintedSymbol&&lastPaintedPrice!==null&&Number.isFinite(price)&&price!==lastPaintedPrice){
    const wentUp=price>lastPaintedPrice;
    const cls=wentUp?(cnUp?'tick-red':'tick-green'):(cnUp?'tick-green':'tick-red');
    priceEl.classList.remove('tick-green','tick-red');
    void priceEl.offsetWidth;
    priceEl.classList.add(cls);
    clearTimeout(priceFlashTimer);
    priceFlashTimer=setTimeout(()=>priceEl.classList.remove('tick-green','tick-red'),550);
  }
  lastPaintedSymbol=sym;lastPaintedPrice=Number.isFinite(price)?price:null;
  const change=Number(t.open24h)>0?(price/Number(t.open24h)-1)*100:null;
  $('market-change').textContent=change===null?'—':(change>=0?'+':'')+change.toFixed(2)+'% / '+(publicMarket?'较昨收':'24h');
  const upClass=cnUp?'live':'success',downClass=cnUp?'success':'live';
  $('market-change').className='pill '+(change===null?'':change>=0?upClass:downClass);
}
if(typeof HarborChart!=='undefined')HarborChart.onColorModeChange=()=>{if(lastQuoteState)paintQuote(lastQuoteState.t,lastQuoteState.publicMarket,lastQuoteState.meta);};
function setLivePill(mode,label){
  const pill=$('live-feed-pill'),txt=$('live-feed-text');
  if(!pill||!txt)return;
  pill.className='pill live-pill '+(mode==='ws'||mode==='live'?'is-live':mode==='closed'?'is-closed':'is-delayed');
  txt.textContent=label||'实时同步';
  if(typeof HarborChart!=='undefined'&&HarborChart.setLiveStatus)HarborChart.setLiveStatus(label);
}
function drawMarket(m) {
  m=HarborChart.setData(m)||m;
  paintQuote(m.ticker,m.changeBasis==='previousClose'||m.environment==='public',m);quoteLabel(m.ticker,m.source||'',m);
  $('chart-empty').classList.remove('is-loading');$('chart-empty').classList.add('hidden');
  const ruleSuffix=m.limitStatus?.applicable&&m.limitStatus.state!=='normal'?' · '+m.limitStatus.label:m.cnRules?' · '+m.cnRules.settlement.split('（')[0]:'';
  $('market-source').textContent=m.instId+(m.source?' · '+m.source+' · '+(m.currency||'')+ruleSuffix:m.environment==='demo'?' · OKX 模拟环境行情':' · OKX 实盘公开行情');
  if(m.sessionLabel){
    const mode=m.session==='closed'||m.session==='lunch'?'closed':m.delayed?'delayed':'live';
    if(typeof liveStreamHealthy==='undefined'||!liveStreamHealthy)setLivePill(mode,m.sessionLabel);
  }
  if(typeof syncLiveStream==='function')syncLiveStream(m);
}
let marketSequence=0,marketAbort=null,quoteAbort=null,quoteBusy=false,quoteUnavailable=false,lastMarketFetch=0;
const tfMap={'1m':'1m','5m':'5m','15m':'15m','1H':'1h','4H':'4h','1Dutc':'1d','3Dutc':'3d','1Wutc':'1w','1Mutc':'1mo'};
function selectedMarket(){return currentSymbol?.market||(/^XAU(T)?-/.test($('watch-inst').value)?'commodity':'crypto');}
function chartEnvironment(){return currentSymbol&&!currentSymbol.kind?'public':state?.connected?state.environment:'live';}
async function requestMarket(inst,period,market,signal,before){
  const params='symbol='+encodeURIComponent(inst)+'&market='+market+'&timeframe='+tfMap[period]+(before?'&before='+encodeURIComponent(before):'');
  try{return await api('market/kline?'+params,undefined,{signal});}catch(e){
    if(e.status!==404)throw e;
    const okx=/^[A-Z0-9]+-USDT(?:-SWAP)?$/.test(inst);
    const legacy=okx?(before?'market-history':'market')+'?inst='+encodeURIComponent(inst)+'&period='+encodeURIComponent(period):(before?'symbol-history':'symbol-market')+'?symbol='+encodeURIComponent(inst)+'&market='+market+'&period='+encodeURIComponent(period);
    return api(legacy+(before?'&before='+encodeURIComponent(before):''),undefined,{signal});
  }
}
async function loadMarket(){
  if(!currentSymbol&&($('watch-inst').disabled||!$('watch-inst').value))return;
  const seq=++marketSequence,inst=currentSymbol?.symbol||$('watch-inst').value,period=HarborChart.period,context=marketContext(),market=selectedMarket(),environment=chartEnvironment();
  marketAbort?.abort();const abort=marketAbort=new AbortController(),timeout=setTimeout(()=>abort.abort(),20000);lastMarketFetch=Date.now();
  const same=HarborChart.matches(inst,period,environment),cached=!same&&HarborChart.cachedData(inst,period,environment);
  if(cached){drawMarket(cached);$('quote-time').textContent='上次行情 · 正在更新…';}
  else if(!same){HarborChart.clear(inst+' · 正在获取 K 线…');$('chart-empty').classList.add('is-loading');$('market-source').textContent=inst+' · '+(currentSymbol?.source||'OKX');$('quote-time').textContent='正在读取所选标的';}
  const promise=requestMarket(inst,period,market,abort.signal);marketRequests.set(seq,promise);
  try{const m=await promise;if(seq!==marketSequence||context!==marketContext())return;
    if(m.instId!==inst||m.period!==period||m.environment!==environment)throw Error('行情标的或周期不一致，已拒绝显示');
    if(!Array.isArray(m.candles)||!m.candles.length)throw Error(inst+' 暂无此周期 K 线');
    if(HarborChart.editing())return;drawMarket(m);
  }catch(e){if(seq!==marketSequence||context!==marketContext())return;const message=e.name==='AbortError'?'行情请求超时，请刷新重试':e.message;
    $('chart-empty').classList.remove('is-loading');if(!same&&!cached){HarborChart.clear(inst+' · '+message);$('market-source').textContent=inst+' · 数据未就绪';$('quote-time').textContent='行情读取失败';}else $('quote-time').textContent='刷新失败 · 保留同一标的的上次数据';
    toast(message,true);
  }finally{clearTimeout(timeout);marketRequests.delete(seq);if(seq===marketSequence)$('chart-empty').classList.remove('is-loading');}
}
HarborChart.onPeriod=loadMarket;
HarborChart.onHistory=async({instId,period,before})=>requestMarket(instId,period,selectedMarket(),undefined,before);
let liveSource=null,liveStreamKey='',liveStreamHealthy=false,liveWsActive=false,liveSession='open',liveQuoteIntervalMs=2000,lastQuotePollAt=0,liveReconnectTimer=null,liveStreamUnsupported=false;
function stopLiveStream(){
  clearTimeout(liveReconnectTimer);liveReconnectTimer=null;
  if(liveSource){try{liveSource.close();}catch{}liveSource=null;}
  liveStreamKey='';liveStreamHealthy=false;liveWsActive=false;
}
function syncLiveStream(forcedModel){
  if(typeof EventSource==='undefined'||liveStreamUnsupported)return;
  if(document.visibilityState!=='visible'||!$('overview').classList.contains('active')||!HarborChart.hasData()){stopLiveStream();return;}
  const inst=forcedModel?.instId||currentSymbol?.symbol||$('watch-inst').value;
  const market=forcedModel?.market||selectedMarket();
  const period=forcedModel?.period||HarborChart.period;
  const environment=forcedModel?.environment||chartEnvironment();
  const tf=tfMap[period]||'1h';
  const nextKey=[marketContext(),market,inst,period,environment].join('|');
  if(liveSource&&liveStreamKey===nextKey)return;
  stopLiveStream();
  liveStreamKey=nextKey;
  const url='/api/market/stream?symbol='+encodeURIComponent(inst)+'&market='+encodeURIComponent(market)+'&timeframe='+encodeURIComponent(tf);
  const es=liveSource=new EventSource(url);
  const stillCurrent=()=>liveSource===es&&liveStreamKey===nextKey&&(currentSymbol?.symbol||$('watch-inst').value)===inst&&HarborChart.matches(inst,period,environment);
  es.addEventListener('status',e=>{
    if(!stillCurrent())return;
    try{
      const d=JSON.parse(e.data);
      liveStreamHealthy=true;liveWsActive=d.mode==='ws';
      if(d.session)liveSession=d.session;
      if(Number(d.intervalSeconds)>0)liveQuoteIntervalMs=Number(d.intervalSeconds)*1000;
      setLivePill(d.mode,d.label);
    }catch{}
  });
  es.addEventListener('ticker',e=>{
    if(!stillCurrent()||HarborChart.editing())return;
    try{
      const d=JSON.parse(e.data);
      if(d.instId!==inst||d.environment!==environment)return;
      liveStreamHealthy=true;
      if(d.session)liveSession=d.session;
      if(HarborChart.updateTicker(d.ticker)){
        paintQuote(d.ticker,d.changeBasis==='previousClose'||d.environment==='public',d);
        quoteLabel(d.ticker,d.source||'',d);
      }
    }catch{}
  });
  es.addEventListener('candle',e=>{
    if(!stillCurrent()||HarborChart.editing())return;
    try{
      const d=JSON.parse(e.data);
      if(d.instId!==inst||d.period!==period||d.environment!==environment)return;
      liveStreamHealthy=true;
      if(HarborChart.updateLiveCandle(d.candle))lastMarketFetch=Date.now();
    }catch{}
  });
  es.onerror=()=>{
    if(liveSource!==es)return;
    try{es.close();}catch{}
    liveSource=null;liveStreamKey='';liveStreamHealthy=false;liveWsActive=false;
    api('capabilities').then(c=>{
      if(!Array.isArray(c?.features)||!c.features.includes('market/stream')){
        liveStreamUnsupported=true;
        setLivePill('delayed','需重启 Harbor 启用实时流');
      }else{
        setLivePill('delayed','重连实时流 · 轮询兜底');
        clearTimeout(liveReconnectTimer);
        liveReconnectTimer=setTimeout(()=>syncLiveStream(),5000);
      }
    }).catch(()=>{
      setLivePill('delayed','重连实时流 · 轮询兜底');
      clearTimeout(liveReconnectTimer);
      liveReconnectTimer=setTimeout(()=>syncLiveStream(),5000);
    });
  };
}
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible')syncLiveStream();
  else stopLiveStream();
});
$('refresh-market').addEventListener('click',e=>busy(e.currentTarget,loadMarket));
$('watch-inst').addEventListener('change',()=>{currentSymbol=null;stopLiveStream();instrumentSearch.sync();loadMarket();});
$('watch-type').addEventListener('change',()=>{++marketSequence;marketAbort?.abort();quoteAbort?.abort();stopLiveStream();HarborChart.clear('请选择产品并刷新行情');});
const candleClock=setInterval(()=>{
  const isClosed=liveSession==='closed'||liveSession==='lunch';
  const intraday=['1m','5m','15m'].includes(HarborChart.period);
  const interval=isClosed?60000:liveWsActive?30000:chartEnvironment()==='public'?(intraday?10000:15000):5000;
  if(document.visibilityState==='visible'&&$('overview').classList.contains('active')&&HarborChart.hasData()&&!HarborChart.editing()&&!marketRequests.size&&Date.now()-lastMarketFetch>=interval)loadMarket();
},1000);
const quoteClock=setInterval(async()=>{
  const inst=currentSymbol?.symbol||$('watch-inst').value,environment=chartEnvironment();
  if(liveStreamHealthy||quoteUnavailable||quoteBusy||document.visibilityState!=='visible'||!$('overview').classList.contains('active')||!HarborChart.hasData()||HarborChart.editing())return;
  const minGap=environment==='public'?Math.max(3000,liveQuoteIntervalMs):2000;
  if(Date.now()-lastQuotePollAt<minGap)return;
  lastQuotePollAt=Date.now();
  const period=HarborChart.period,ctx=marketContext();quoteBusy=true;const abort=quoteAbort=new AbortController(),timeout=setTimeout(()=>abort.abort(),7000);
  try{const m=await api('market/quote?symbol='+encodeURIComponent(inst)+'&market='+selectedMarket(),undefined,{signal:abort.signal});
    if(ctx===marketContext()&&inst===(currentSymbol?.symbol||$('watch-inst').value)&&HarborChart.matches(inst,period,environment)&&m.instId===inst&&m.environment===environment){
      if(m.intervalSeconds)liveQuoteIntervalMs=m.intervalSeconds*1000;
      if(m.session)liveSession=m.session;
      if(m.sessionLabel)setLivePill(m.session==='closed'||m.session==='lunch'?'closed':m.delayed?'delayed':'live',m.sessionLabel);
      if(HarborChart.updateTicker(m.ticker)){paintQuote(m.ticker,m.changeBasis==='previousClose'||m.environment==='public',m);quoteLabel(m.ticker,m.source||'',m);}
    }
  }catch(e){if(e.status===404)quoteUnavailable=true;else if(e.name!=='AbortError'&&inst===(currentSymbol?.symbol||$('watch-inst').value))$('quote-time').textContent='快速报价中断 · 等待下一次同步';}
  finally{clearTimeout(timeout);quoteBusy=false;}
},1000);
window.addEventListener('pagehide',e=>{if(!e.persisted){clearInterval(candleClock);clearInterval(quoteClock);stopLiveStream();marketAbort?.abort();quoteAbort?.abort();}});
async function portfolio() {
  const p = await api('portfolio');
  const balance = p.balance[0] || {}, assets = (balance.details || []).filter(d => Number(d.cashBal) !== 0), positions = p.positions.filter(d => Number(d.pos) !== 0);
  $('equity').innerHTML = number(balance.totalEq || 0) + ' <small>USD</small>';
  $('equity-note').textContent = 'OKX 交易账户 · ' + new Date().toLocaleTimeString('zh-CN',{hour12:false});
  $('position-count').innerHTML = (assets.filter(d => !['USDT','USDC','USD'].includes(d.ccy)).length + positions.length) + ' <small>个品种</small>';
  $('portfolio').className = 'balance-grid';
  $('portfolio').innerHTML = assets.map(a => `<div class="balance-item"><b>${esc(a.ccy)}</b>${number(a.cashBal,8)}<small>可用 ${esc(a.availBal || '0')}</small></div>`).concat(positions.map(p => `<div class="balance-item"><b>${esc(p.instId)}</b>${esc(p.pos)} 张<small>${esc(p.mgnMode)} · ${esc(p.lever)} 倍 / 浮动盈亏 ${esc(p.upl)}</small></div>`)).join('') || '<p class="help">当前交易账户无余额或持仓。</p>';
}
$('refresh-portfolio').addEventListener('click', e => busy(e.currentTarget, portfolio));
$('connect-form').addEventListener('submit', e => {
  e.preventDefault();busy(e.submitter, async () => {
    await api('connect',{region:$('region').value,environment:$('environment').value,key:$('okx-key').value,secret:$('okx-secret').value,passphrase:$('okx-passphrase').value});
    ['okx-key','okx-secret','okx-passphrase'].forEach(id => $(id).value = '');
    await refreshStatus();
    for (const key of ['order','daily','position','leverage','slippage']) $('limit-' + key).value = state.limits[key] || '';
    await instruments('manual'); await instruments('auto'); await instruments('watch');
    if (state.strategy.inst) {
      $('auto-type').value = state.strategy.inst.endsWith('-SWAP') ? 'SWAP' : 'SPOT';
      await instruments('auto'); $('auto-inst').value = state.strategy.inst;
      $('auto-amount').value = state.strategy.amount; $('auto-interval').value = state.strategy.interval || '';
    }
    await portfolio();await loadMarket();toast('账户已连接。自动交易仍关闭。');
  });
});
$('disconnect').addEventListener('click', e => busy(e.currentTarget, async () => {
  await api('disconnect',{});await refreshStatus();await instruments('watch');await loadMarket();
  $('equity').innerHTML = '— <small>USD</small>';$('position-count').innerHTML = '— <small>个品种</small>';
  $('portfolio').textContent = '账户已断开。';$('equity-note').textContent = '连接后读取交易账户';toast('账户已断开；平台持仓和订单保持原状');
}));
$('limits-form').addEventListener('submit', e => {e.preventDefault();busy(e.submitter, async () => {
  const values = {}; for (const key of ['order','daily','position','leverage','slippage']) values[key] = $('limit-' + key).value;
  await api('limits',values);await refreshStatus();toast('已保存当前账户交易限制');
});});
$('strategy-form').addEventListener('submit', e => {e.preventDefault();busy(e.submitter, async () => {
  await api('strategy',{inst:$('auto-inst').value,amount:$('auto-amount').value,interval:$('auto-interval').value});await refreshStatus();toast('策略已保存，尚未启用');
});});
function review(proposal, isExit = false) {
  currentProposal = proposal;exitProposal = isExit;
  const b = proposal.body;
  $('order-review').innerHTML = `<span class="pill ${proposal.environment === 'live' ? 'live' : 'success'}">${proposal.environment === 'live' ? '真实账户 · 实盘订单' : '模拟盘订单'}</span><div class="detail-list">${details([
    ['产品',b.instId],['方向',b.side === 'buy' ? '买入' : '卖出'],['模式',b.tdMode === 'isolated' ? '逐仓永续' : '现货'],['数量',b.sz + (b.instId.endsWith('-SWAP') ? ' 张' : ' ' + proposal.baseCcy)],['限价',b.px + ' USDT'],['委托名义金额',number(proposal.notional) + ' USDT'],['只减仓',b.reduceOnly ? '是' : '否'],['有效至',when(proposal.expires)]
  ])}</div>`;
  $('order-dialog').showModal();
}
$('order-form').addEventListener('submit', e => {e.preventDefault();busy(e.submitter, async () => {
  review(await api('preview',{inst:$('manual-inst').value,side:$('order-side').value,amount:$('order-amount').value,reduce:$('order-reduce').checked,research_id:reportBound}));
});});
$('confirm-order').addEventListener('click', e => busy(e.currentTarget, async () => {
  if (!currentProposal) return;
  await api(exitProposal ? 'exit-confirm' : 'confirm',{id:currentProposal.id,confirmation:'CONFIRM_ORDER'});
  currentProposal = null;$('order-dialog').close();await refreshStatus();page('records');toast('提交步骤已完成，请查看订单实际状态');
}));
const reportNames = {market_report:'行情分析师',news_report:'新闻分析师',sentiment_report:'情绪分析师',fundamentals_report:'基本面分析师',research_bull_history:'看多研究员',research_bear_history:'看空研究员',investment_plan:'研究经理',trader_investment_plan:'交易员',risk_aggressive_history:'激进风控',risk_conservative_history:'保守风控',risk_neutral_history:'中立风控',final_trade_decision:'组合经理 · 最终决策',memory_note:'记忆记录'};
const ratingNames = {Buy:'买入',Overweight:'增持',Hold:'持有 / 不操作',Underweight:'减持',Sell:'退出 / 避免入场',REVIEW:'需人工复核'};
const briefingStatus = {queued:'等待生成',running:'正在整理',complete:'已生成',failed:'生成未完成',canceled:'已取消'};
function briefingLabel(j) {
  if(j.status!=='complete')return briefingStatus[j.status]||j.stage;
  return {available:'已生成 · 已取到数据',limited:'已生成 · 数据不完整',unavailable:'已生成 · 主题新闻缺失'}[j.data_quality]||'已生成 · 数据状态未记录';
}
const briefingNames = {daily_crypto:'加密货币',daily_gold:'黄金与 XAUT 背景',daily_stocks:'美股市场',daily_korea:'韩国股市',daily_japan:'日本股市',daily_china:'中国 A 股',daily_hk:'港股市场'};
function appendNewsText(container, value) { HarborReport.render(container, value); }
const topicSections = {'BTC-USD':'daily_crypto','XAUT-USD':'daily_gold','SPY':'daily_stocks','^KS11':'daily_korea','^N225':'daily_japan','000001.SS':'daily_china','^HSI':'daily_hk'};
function renderBriefingAlert(j, running) {
  const box=$('briefing-progress');box.replaceChildren();box.className=j.error?'briefing-alert':'briefing-progress-note';
  if(!j.error){box.textContent=j.stage;return;}
  box.setAttribute('role','status');
  const info=HarborReport.errorSummary(j), text=document.createElement('div');
  const title=document.createElement('strong');title.textContent=info.title;
  const detail=document.createElement('p');detail.textContent=info.detail;
  const diagnostic=document.createElement('small');diagnostic.textContent=info.diagnostic;
  text.append(title,detail,diagnostic);box.append(text);
  const missing=(j.topics||Object.keys(topicSections)).filter(t=>!j.reports?.[topicSections[t]]);
  if(missing.length){
    const retry=document.createElement('button');retry.type='button';retry.className='button retry-briefing';retry.textContent='重试未完成板块';
    retry.disabled=running||!!state?.enabled||(state?.briefings||[]).some(job=>['queued','running'].includes(job.status));
    retry.addEventListener('click',()=>busy(retry,async()=>{
      if(!state?.ai){page('settings');toast('请先配置模型，再返回每日资讯重试');return;}
      const next=await api('briefing',{topics:missing});
      ++briefingSequence;activeBriefing=next.id;selectedBriefing=null;renderBriefing(next);await refreshStatus();
      toast('正在重新生成未完成板块；已有内容保留在历史报告中。');
    }));box.append(retry);
  }
}
function renderBriefing(j) {
  if (j.source !== 'briefing') throw new Error('该记录不是每日资讯');
  latestBriefing = j;
  const running = ['queued','running'].includes(j.status), keys = Object.keys(j.reports || {});
  if (!keys.includes(selectedBriefing)) selectedBriefing = keys[0] || null;
  $('briefing-title').textContent = (j.date || '') + ' 每日资讯';
  $('briefing-status').textContent = j.status === 'failed' && keys.length ? '部分完成 · '+keys.length+' / '+(j.topics?.length||6) : briefingLabel(j);
  $('briefing-status').className = 'pill' + (j.status === 'complete' && j.data_quality==='available' ? ' success' : '');
  $('briefing-meta').textContent = 'TradingAgents 新闻分析师 · 北京时间 · 生成于 ' + when(j.created);
  renderBriefingAlert(j, running);
  $('cancel-briefing').classList.toggle('hidden', !running);
  if($('briefing-export-md'))$('briefing-export-md').classList.toggle('hidden', !keys.length);
  if($('briefing-print'))$('briefing-print').classList.toggle('hidden', !keys.length);
  $('briefing-tabs').innerHTML = keys.map(k => `<button class="report-tab ${k === selectedBriefing ? 'active' : ''}" data-briefing-section="${esc(k)}">${esc(briefingNames[k] || k)}</button>`).join('');
  document.querySelectorAll('[data-briefing-section]').forEach(b => b.addEventListener('click', () => {selectedBriefing=b.dataset.briefingSection;renderBriefing(latestBriefing);}));
  $('briefing-empty').classList.add('hidden');$('briefing-body').classList.remove('hidden');
  $('briefing-body').replaceChildren();
  appendNewsText($('briefing-body'), j.reports?.[selectedBriefing] || (running ? '正在查询新闻并整理报告。完成的板块会陆续出现在这里，你可以先查看其他页面。' : j.error ? '暂无已完成的板块。可通过上方入口重试。' : '本次生成已取消，可重新生成今日资讯。'));
  const quality=j.evidence?.topics?.[selectedBriefing]?.data_quality;
  if(selectedBriefing){
    const health=document.createElement('section');health.className='briefing-data-health';health.setAttribute('aria-label','数据覆盖情况');
    const title=document.createElement('strong');title.textContent='数据覆盖情况';health.append(title);
    const detail=document.createElement('p');
    const names={available:'已取到数据',limited:'来源覆盖有限',unavailable:'未取到可用数据',missing_key:'未配置 FRED 密钥',not_checked:'本板块未查询'};
    detail.textContent=quality?`主题新闻：${names[quality.news]||'未知'} · ${quality.article_count} 条 / ${quality.publisher_count} 家来源；宏观数据：${names[quality.macro]||'未知'}。`:'这份历史报告未记录结构化数据状态，生成成功不代表数据完整。重新生成可查看逐源状态。';health.append(detail);
    if(quality){
      const hint=document.createElement('small');hint.textContent=quality.scope+'；宏观状态仅涵盖本次查询的指标。';health.append(hint);
      const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='查看渠道与指标状态';details.append(summary);
      const list=document.createElement('ul'),seen=new Set();
      for(const call of quality.news_calls||[]){for(const source of call.sources||[]){
        const text=`${call.kind==='news'?'主题新闻':'宏观背景'} · ${source.channel}：${source.status==='ok'?'渠道返回 '+source.received+' 条；本查询各源合计选用 '+call.count+' 条':'请求失败（'+source.error_type+'）'}`;
        if(seen.has(text))continue;seen.add(text);const li=document.createElement('li');li.textContent=text;list.append(li);
      }}
      for(const call of quality.macro_calls||[]){const li=document.createElement('li');li.textContent='FRED · '+call.indicator+'：'+(names[call.status]||'未知');list.append(li);}
      details.append(list);health.append(details);
      if(quality.macro==='missing_key'){const button=document.createElement('button');button.type='button';button.className='text-button';button.textContent='配置 FRED 数据源 →';button.onclick=()=>{page('settings');$('fred-key').focus();};health.append(button);}
    }
    $('briefing-body').prepend(health);
  }
  const sources = j.evidence?.topics?.[selectedBriefing]?.source_urls || [];
  if (sources.length) {
    const section = document.createElement('div');section.className='briefing-sources';
    const h = document.createElement('h4');h.textContent='新闻工具返回的来源';section.append(h);
    sources.forEach((url,i) => {
      try {const parsed=new URL(url);if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)return;
        const source=quality?.sources?.find(s=>s.url===url);
        const a=HarborReport.sourceLink(url,source?.publisher);if(a){if(source?.published_at)a.title+=' · 发布于 '+new Date(source.published_at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})+' 北京时间';section.append(a);}
      } catch {}
    });$('briefing-body').append(section);
  }
  $('briefing-history').value=j.id;
}
async function pollBriefing() {
  if (!activeBriefing) return;
  const id = activeBriefing, seq = ++briefingSequence;
  const j = await api('research?id=' + encodeURIComponent(id));
  if (seq !== briefingSequence || id !== activeBriefing) return;
  renderBriefing(j);
  if (!['queued','running'].includes(j.status)) {activeBriefing=null;await refreshStatus();}
}
$('briefing-history').addEventListener('change', async () => {
  if (!$('briefing-history').value) return;
  activeBriefing=$('briefing-history').value;selectedBriefing=null;
  try {await pollBriefing();} catch(e) {activeBriefing=null;toast(e.message,true);}
});
$('generate-briefing').addEventListener('click', async e => {await busy(e.currentTarget, async () => {
  if (!state?.ai) {page('settings');toast('请先配置模型，再返回每日资讯生成报告');return;}
  const topics = [...document.querySelectorAll('[name="briefing-topic"]:checked')].map(el => el.value);
  if (!topics.length) throw new Error('请至少选择一个资讯主题');
  const j = await api('briefing',{topics});
  ++briefingSequence;activeBriefing=j.id;selectedBriefing=null;renderBriefing(j);
  await refreshStatus();
});$('generate-briefing').disabled = !!state?.enabled || (state?.briefings || []).some(j => ['queued','running'].includes(j.status));});
$('cancel-briefing').addEventListener('click', e => busy(e.currentTarget, async () => {
  if (!latestBriefing) return;
  await api('research-cancel',{id:latestBriefing.id});await pollBriefing();
}));
$('briefing-export-md')?.addEventListener('click', () => {
  if (!latestBriefing || !latestBriefing.reports) return;
  const lines = [`# ${latestBriefing.date || ''} Harbor 每日资讯`, '', `- 生成时间：${when(latestBriefing.created)} 北京时间`, ''];
  for (const [k, v] of Object.entries(latestBriefing.reports)) { if (v) lines.push(`## ${briefingNames[k] || k}`, '', String(v), ''); }
  const blob = new Blob([lines.join('\n')], {type: 'text/markdown;charset=utf-8'});
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = `Harbor_DailyBriefing_${latestBriefing.date || 'latest'}.md`;
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('已导出每日资讯 Markdown 文件');
});
$('briefing-print')?.addEventListener('click', () => window.print());
function renderResearch(j) {
  latestResearch = j;
  if (j.status === 'complete' && !selectedReport) selectedReport = 'final_trade_decision';
  $('research-stage').textContent = reportNames[j.stage] ? reportNames[j.stage] + ' 已完成' : j.stage;
  $('report-kind').textContent = j.rating ? j.rating + ' · ' + (ratingNames[j.rating] || '') : {queued:'等待运行',running:'原版分析进行中',failed:'分析失败',canceled:'已取消'}[j.status] || j.status;
  $('cancel-research').classList.toggle('hidden', !['queued','running'].includes(j.status));
  $('research-meta').textContent = `TradingAgents ${j.engine.version} / ${j.engine.commit.slice(0,8)} · ${j.inst} · ${j.environment === 'demo' ? '模拟环境' : '实盘公开行情'} · ` + when(j.created) + (j.error ? ' · ' + j.error : '');
  const keys = Object.keys(j.reports || {});
  if (!selectedReport || !keys.includes(selectedReport)) selectedReport = keys.includes('final_trade_decision') ? 'final_trade_decision' : keys[0];
  $('report-tabs').innerHTML = keys.map(k => `<button class="report-tab ${k === selectedReport ? 'active' : ''}" data-report="${esc(k)}">${esc(reportNames[k] || k)}</button>`).join('');
  document.querySelectorAll('[data-report]').forEach(b => b.addEventListener('click', () => {selectedReport=b.dataset.report;renderResearch(latestResearch);}));
  $('report').textContent = j.error || j.reports[selectedReport] || (j.status === 'canceled' ? '本次运行已取消。' : '原版工作流正在运行，各角色完成后会在这里显示报告。');
  $('use-research').classList.toggle('hidden', j.status !== 'complete' || !['Buy','Overweight','Underweight','Sell'].includes(j.rating));
  $('research-trade-note').textContent = j.rating === 'REVIEW' ? '没有明确原版评级，不生成交易方向。' : '采用报告后仍需填写金额、预览并逐笔确认。';
}
async function pollResearch() {
  if (!activeResearch) return;
  const j = await api('research?id=' + encodeURIComponent(activeResearch));
  renderResearch(j);
  if (!['queued','running'].includes(j.status)) activeResearch = null;
}
$('research-history').addEventListener('change', async () => {
  if (!$('research-history').value) return;
  activeResearch=$('research-history').value;selectedReport=null;reportBound=null;
  try {await pollResearch();} catch(e) {toast(e.message,true);}
});
$('analyze').addEventListener('click', e => busy(e.currentTarget, async () => {
  const j = await api('analyze',{inst:$('manual-inst').value});
  activeResearch=j.id;selectedReport=null;reportBound=null;renderResearch(j);
}));
$('cancel-research').addEventListener('click', e => busy(e.currentTarget, async () => {await api('research-cancel',{id:activeResearch});await pollResearch();}));
$('use-research').addEventListener('click', () => {
  if (!latestResearch || latestResearch.inst !== $('manual-inst').value) return toast('请先选择报告对应产品',true);
  const sell = ['Sell','Underweight'].includes(latestResearch.rating);
  $('order-side').value = sell ? 'sell' : 'buy';
  $('order-reduce').checked = sell && latestResearch.inst.endsWith('-SWAP');
  reportBound=latestResearch.id;
  toast('已绑定原版报告。请填写金额，再预览订单。');
});
['manual-inst','manual-type','order-side'].forEach(id => $(id).addEventListener('change', () => {reportBound=null;}));
$('enable-auto').addEventListener('click', async () => {
  try {
    await refreshStatus();if (!state.connected || !state.strategy.inst || !state.limits.order) throw new Error('请先连接账户、保存交易限制和策略');
    autoReview = await api('auto-preview',{});
    $('auto-review').innerHTML = details([['环境',autoReview.environment === 'live' ? '真实账户 · 实盘' : '模拟盘'],['产品',autoReview.strategy.inst],['分析底座','TradingAgents 原版，仅执行多头配置'],['入场金额',autoReview.strategy.amount + ' USDT'],['单品种持仓上限',autoReview.limits.position + ' USDT'],['日累计委托上限',autoReview.limits.daily + ' USDT'],['分析间隔',autoReview.strategy.interval + ' 分钟']]);
    $('live-phrase-label').classList.toggle('hidden', autoReview.environment !== 'live');$('live-phrase').value = '';$('auto-dialog').showModal();
  } catch(e) {toast(e.message,true);}
});
$('confirm-auto').addEventListener('click', e => busy(e.currentTarget, async () => {
  await api('auto',{enabled:true,id:autoReview.id,confirmation:'ENABLE_AUTO',environment:autoReview.environment,phrase:$('live-phrase').value});
  $('auto-dialog').close();await refreshStatus();toast('已启用自动交易，原版分析完成后才会决定是否入场');
}));
$('disable-auto').addEventListener('click', e => busy(e.currentTarget, async () => {await api('auto',{enabled:false});await refreshStatus();toast('自动交易已关闭，已有订单与持仓仍保留');}));
$('exit-strategy').addEventListener('click', e => busy(e.currentTarget, async () => {review(await api('exit-preview',{preview:true,confirmation:'EXIT_STRATEGY'}),true);}));
$('refresh-orders').addEventListener('click', e => busy(e.currentTarget, async () => {await api('reconcile',{});await refreshStatus();toast('订单核对完成；未知状态不会自动重发');}));
function syncRestoredModelForm() {
  const m = state?.modelSettings;
  if (!state?.ai || !m || !m.provider) return;
  if ($('ai-provider')) $('ai-provider').value = m.provider;
  if ($('ai-quick') && m.quick_model) $('ai-quick').value = m.quick_model;
  if ($('ai-deep') && m.deep_model) $('ai-deep').value = m.deep_model;
  if ($('ai-rounds') && m.debate_rounds) $('ai-rounds').value = String(m.debate_rounds);
  if ($('ai-risk-rounds') && (m.risk_rounds || m.debate_rounds)) $('ai-risk-rounds').value = String(m.risk_rounds || m.debate_rounds);
  if (Array.isArray(m.analysts)) {
    if ($('analyst-fundamentals')) $('analyst-fundamentals').checked = m.analysts.includes('fundamentals');
    if ($('analyst-news')) $('analyst-news').checked = m.analysts.includes('news');
    if ($('analyst-social')) $('analyst-social').checked = m.analysts.includes('social');
  }
  if ($('ai-remember') && state.keychain?.available) $('ai-remember').checked = !!state.keychain.ai_saved;
}
$('data-source-form').addEventListener('submit',e=>{e.preventDefault();busy(e.submitter,async()=>{
  const res = await api('data-sources',{fred_key:$('fred-key').value,tushare_token:$('tushare-token')?.value||'',remember:!!$('ds-remember')?.checked});
  $('fred-key').value='';if($('tushare-token'))$('tushare-token').value='';
  await refreshStatus();toast(res.remembered ? '数据源配置已加密保存至 Mac 钥匙串，重启自动恢复' : '数据源配置已保存（仅本次会话）');
});});
$('clear-fred').addEventListener('click',e=>busy(e.currentTarget,async()=>{await api('data-sources',{clear_fred:true});$('fred-key').value='';await refreshStatus();toast('FRED 密钥已清除');}));
$('clear-tushare')?.addEventListener('click',e=>busy(e.currentTarget,async()=>{await api('data-sources',{clear_tushare:true});if($('tushare-token'))$('tushare-token').value='';await refreshStatus();toast('Tushare Pro Token 已清除');}));
$('ai-form').addEventListener('submit', e => {e.preventDefault();busy(e.submitter, async () => {
  const analysts = ['market'];if ($('analyst-fundamentals')?.checked) analysts.push('fundamentals');if ($('analyst-news').checked) analysts.push('news');if ($('analyst-social').checked) analysts.push('social');
  const remember = !!$('ai-remember')?.checked;
  const res = await api('ai',{provider:$('ai-provider').value,endpoint:$('ai-endpoint').value,quick_model:$('ai-quick').value,deep_model:$('ai-deep').value,key:$('ai-key').value,debate_rounds:Number($('ai-rounds').value),risk_rounds:Number($('ai-risk-rounds')?.value||$('ai-rounds').value),analysts,remember});
  $('ai-key').value='';await refreshStatus();
  toast(res.remembered ? '已配置模型并加密保存至 Mac 钥匙串，下次重启免重填' : remember ? '模型已配置（本次会话生效；Mac 钥匙串写入未授权）' : '已配置 TradingAgents 模型（仅本次会话）');
});});
$('clear-ai-key')?.addEventListener('click', e => busy(e.currentTarget, async () => {
  await api('ai/clear', {});
  $('ai-key').value = '';
  await refreshStatus();
  toast('已清除内存与 Mac 钥匙串中的模型配置');
}));
async function boot() {
  try {
    csrf = (await api('session')).csrf;await refreshStatus();syncRestoredModelForm();page(location.hash.slice(1) || 'overview');
    if (state.connected) {
      $('region').value = state.region; $('environment').value = state.environment;
      for (const key of ['order','daily','position','leverage','slippage']) $('limit-' + key).value = state.limits[key] || '';
      if (state.strategy.inst) {
        $('auto-type').value = state.strategy.inst.endsWith('-SWAP') ? 'SWAP' : 'SPOT';
        $('auto-amount').value = state.strategy.amount; $('auto-interval').value = state.strategy.interval || '';
      }
      for (const prefix of ['manual','auto']) await instruments(prefix);
      if (state.strategy.inst) $('auto-inst').value = state.strategy.inst;
      await portfolio();
    }
  }
  catch(e) {toast('无法连接本地程序，请通过启动器重新打开。',true);}
  try {await instruments('watch');await loadMarket();}catch(e){toast(e.message,true);}
  setInterval(() => {$('clock').textContent = new Date().toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});},1000);
  setInterval(() => pollResearch().catch(e => toast(e.message,true)),3000);
  setInterval(() => pollBriefing().catch(e => toast(e.message,true)),3000);
  setInterval(() => refreshStatus().catch(() => {$('env-pill').textContent = '本地程序连接中断';}),10000);
}
boot();
