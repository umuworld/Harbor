'use strict';
const HarborChat=(()=>{
 async function readSSE(response,onEvent){if(!response.ok){if(response.status===404)throw Error('请退出旧 Harbor 并重新启动，启用新的 AI 追问与 RAG 接口');const error=await response.json().catch(()=>({}));throw Error(error.error||'追问请求失败');}if(!response.body)throw Error('当前浏览器不支持流式响应');const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';try{while(true){const {done,value}=await reader.read();buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});let match;while((match=/\r?\n\r?\n/.exec(buffer))){const block=buffer.slice(0,match.index);buffer=buffer.slice(match.index+match[0].length);let type='message',data=[];for(const line of block.split(/\r?\n/)){if(line.startsWith('event:'))type=line.slice(6).trim();if(line.startsWith('data:'))data.push(line.slice(5).trimStart());}if(data.length)onEvent(type,JSON.parse(data.join('\n')));}if(done)break;}}finally{reader.releaseLock();}}
 function create({api,token,context,append,toast,inspectCitation,ragStatus,openKnowledge,openSettings,reportBridge,currentSymbol}){
  const $=id=>document.getElementById(id),drawer=$('chat-drawer'),feed=$('chat-feed'),input=$('chat-prompt'),threads=new Map(),threadSessions=new Map();
  const makeSessionId=()=>'ses_'+(typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID().replace(/-/g,''):Math.random().toString(16).slice(2)+Date.now().toString(16)).slice(0,24);
  const threadSessionId=key=>{if(!threadSessions.has(key))threadSessions.set(key,makeSessionId());return threadSessions.get(key);};
  let activeKey='',snapshot=null,open=false,running=null,controller=null,jobId=null,paintTimer,mode='rag',pane='chat',wide=false,userSetWidth=false;
  let reportSection='all',lastFetchedReportId='',lastReportSymbol='',pinnedReportId='',displayedReport=null;
  let lastHistKey='',lastProgKey='',lastSecKey='',lastBodyKey='';
  const resetReportCache=()=>{lastHistKey='';lastProgKey='';lastSecKey='';lastBodyKey='';};
  const marketPanel=document.querySelector('.market-panel');
  if(marketPanel&&drawer)marketPanel.append(drawer);
  const events=new AbortController(),on=(el,name,fn)=>el&&el.addEventListener(name,fn,{signal:events.signal});
  const names={rag_answer:'RAG 知识库研判（TradingAgents 底座）',market_report:'技术面分析',fundamentals_report:'基本面分析',news_report:'新闻证据',sentiment_report:'情绪分析',memory_note:'跨次决策记忆',research_bull_history:'辩论阶段 · 多头观点',research_bear_history:'辩论阶段 · 空头观点',investment_plan:'研究经理总结',risk_aggressive_history:'风控 · 进取评估',risk_conservative_history:'风控 · 保守评估',risk_neutral_history:'风控 · 中性评估',trader_investment_plan:'交易员观点',final_trade_decision:'组合经理 / 风控官综合裁决'};
  const reportLabels={market_report:'技术面',fundamentals_report:'基本面',news_report:'新闻',sentiment_report:'情绪',memory_note:'记忆',research_bull_history:'多头',research_bear_history:'空头',investment_plan:'经理总结',trader_investment_plan:'交易员',risk_aggressive_history:'进取风控',risk_conservative_history:'保守风控',risk_neutral_history:'中性风控',final_trade_decision:'组合裁决'};
  const reportFullTitles={market_report:'技术面分析',fundamentals_report:'基本面分析',news_report:'新闻证据',sentiment_report:'情绪分析',memory_note:'跨次决策记忆',research_bull_history:'多头观点',research_bear_history:'空头观点',investment_plan:'研究经理总结',trader_investment_plan:'交易员评估',risk_aggressive_history:'进取风险评估',risk_conservative_history:'保守风险评估',risk_neutral_history:'中性风险评估',final_trade_decision:'组合经理综合裁决'};
  const reportRatings={Buy:'看多 (Buy)',Overweight:'偏多 (Overweight)',Hold:'中性 (Hold)',Underweight:'偏空 (Underweight)',Sell:'看空 (Sell)',REVIEW:'需复核 (REVIEW)'};
  const fmtReportTime=t=>t?new Date(t*1000).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'';
  let customWidth=0;
  function applyDrawerWidth(){
   if(!marketPanel)return;
   if(open&&customWidth>0){marketPanel.style.setProperty('--drawer-width',customWidth+'px');}
   else{marketPanel.style.removeProperty('--drawer-width');}
   document.body.classList.toggle('chat-wide',open&&wide&&customWidth<=0);
  }
  function activeSymbolRow(){
   if(typeof currentSymbol==='function'){const r=currentSymbol();if(r&&r.symbol)return r;}
   if(snapshot&&snapshot.symbol)return {symbol:snapshot.symbol,market:snapshot.market||'crypto',name:snapshot.symbol};
   return null;
  }
  function setWide(next,manual=false){
   if(manual){userSetWidth=true;customWidth=0;}
   wide=!!next;
   applyDrawerWidth();
   const btn=$('drawer-widen');
   if(btn){btn.setAttribute('aria-pressed',String(wide));btn.textContent=wide?'窄栏':'加宽';}
   requestAnimationFrame(()=>window.HarborChart?.resize?.());
  }
  function setPane(next){
   pane=next==='report'?'report':'chat';
   drawer.querySelectorAll('[data-drawer-pane]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.drawerPane===pane)));
   if($('drawer-chat-pane'))$('drawer-chat-pane').hidden=pane!=='chat';
   if($('drawer-report-pane'))$('drawer-report-pane').hidden=pane!=='report';
   if($('chat-clear'))$('chat-clear').hidden=pane!=='chat';
   $('toggle-chat')?.setAttribute('aria-expanded',String(open&&pane==='chat'));
   $('toggle-symbol-report')?.setAttribute('aria-expanded',String(open&&pane==='report'));
   if(!userSetWidth&&typeof window!=='undefined'){
    wide=pane==='report'&&window.innerWidth>=1100;
   }
   applyDrawerWidth();
   const btn=$('drawer-widen');
   if(btn){btn.setAttribute('aria-pressed',String(wide));btn.textContent=wide?'窄栏':'加宽';}
   if(open){
    if(pane==='report')renderReport();else{sync();render();input.focus();}
   }
   requestAnimationFrame(()=>window.HarborChart?.resize?.());
  }
  function renderReport(){
   const st=reportBridge?.getState?.()||{job:null,archive:[],activeJobs:[],running:false,maxConcurrent:3};
   const activeList=Array.isArray(st.activeJobs)?st.activeJobs:[];
   const topBtn=$('toggle-symbol-report');
   if(topBtn){
    topBtn.textContent=activeList.length?`专项研报 (${activeList.length})`:'专项研报';
    topBtn.classList.toggle('has-running',activeList.length>0);
   }
   if(!open||pane!=='report'||!$('drawer-report-pane'))return;
   const symRow=activeSymbolRow();
   const sym=symRow?.symbol||'';
   if(sym&&sym!==lastReportSymbol){lastReportSymbol=sym;reportSection='all';lastFetchedReportId='';pinnedReportId='';resetReportCache();}
   const symEl=$('drawer-report-symbol'),metaEl=$('drawer-report-meta'),stEl=$('drawer-report-status');
   const genBtn=$('drawer-report-generate'),canBtn=$('drawer-report-cancel'),expBtn=$('drawer-report-export-md');
   const histEl=$('drawer-report-history'),activeBar=$('drawer-report-active-bar');
   const progPanel=$('drawer-report-progress-panel'),stepsEl=$('drawer-report-steps'),evListEl=$('drawer-report-events');
   const alertEl=$('drawer-report-alert'),concEl=$('drawer-report-conclusion'),evEl=$('drawer-report-evidence');
   const secEl=$('drawer-report-sections'),bodyEl=$('drawer-report-body');
   const allArchive=Array.isArray(st.archive)?st.archive:[];
   const sameSym=sym?allArchive.filter(r=>r.inst===sym):[];
   const otherSym=sym?allArchive.filter(r=>r.inst!==sym):allArchive;
   const activeJob=st.job;
   const symRunningJob=st.runningFor?st.runningFor(sym):sameSym.find(r=>['queued','running'].includes(r.status));
   let shown=null;
   if(pinnedReportId){shown=st.getJob?.(pinnedReportId)||allArchive.find(r=>r.id===pinnedReportId)||null;}
   if(!shown&&symRunningJob){shown=st.getJob?.(symRunningJob.id)||symRunningJob;}
   if(!shown&&activeJob&&(!sym||activeJob.inst===sym)){shown=activeJob;}
   if(!shown&&sameSym.length){shown=st.getJob?.(sameSym[0].id)||sameSym[0];}
   displayedReport=shown;
   if(shown&&(!shown.reports||!Object.keys(shown.reports).length)&&shown.status!=='queued'&&shown.id!==lastFetchedReportId&&reportBridge?.select){
    lastFetchedReportId=shown.id;
    reportBridge.select(shown.id).catch(()=>{});
   }
   if(activeBar){
    if(activeList.length){
     activeBar.hidden=false;
     activeBar.replaceChildren();
     const lbl=document.createElement('span');lbl.className='drawer-active-label';
     lbl.textContent=`并行生成中 (${activeList.length}/${st.maxConcurrent||3})`;
     activeBar.append(lbl);
     for(const r of activeList){
      const chip=document.createElement('button');chip.type='button';
      chip.className='drawer-active-chip'+(shown?.id===r.id?' active':'');
      const full=st.getJob?.(r.id)||r;
      const stTxt=reportLabels[full.stage]||(/开始研究/.test(full.stage||'')?'分析师':'读数');
      chip.textContent=`${r.inst} · ${stTxt}`;
      chip.title=`点击查看 ${r.inst} 的实时生成进度`;
      chip.addEventListener('click',()=>{
       pinnedReportId=r.id;lastFetchedReportId=r.id;reportSection='all';
       reportBridge?.select?.(r.id).then(()=>renderReport()).catch(()=>{});
       renderReport();
      });
      activeBar.append(chip);
     }
    }else{activeBar.hidden=true;}
   }
   const shownSym=shown?.inst||sym;
   if(symEl)symEl.textContent=shownSym?(shownSym===sym&&symRow?.name&&symRow.name!==sym?`${sym} · ${symRow.name}`:(shown?.descriptor?.name&&shown.descriptor.name!==shownSym?`${shownSym} · ${shown.descriptor.name}`:shownSym)):'未选择标的';
   const shownRunning=Boolean(shown&&['queued','running'].includes(shown.status));
   const maxReached=activeList.length>=(st.maxConcurrent||3);
   if(stEl){
    stEl.textContent=shown?({queued:'排队中',running:'生成中',complete:'已完成',failed:'未完成',canceled:'已取消'})[shown.status]||shown.status:'尚未生成';
    stEl.className='pill'+(shown?.status==='complete'?' success':shownRunning?' live':'');
   }
   if(metaEl)metaEl.textContent=shown?`${shown.descriptor?.exchange||shown.market||''} · ${fmtReportTime(shown.created)}`:'同屏对照';
   if(genBtn){
    const thisSymRunning=Boolean(symRunningJob);
    genBtn.disabled=!sym||thisSymRunning||maxReached;
    genBtn.textContent=thisSymRunning?'生成中…':maxReached?`已满(${activeList.length}/${st.maxConcurrent||3})`:(sameSym.length?'重生成':'生成研报');
   }
   if(canBtn)canBtn.hidden=!shownRunning;
   if(histEl){
    const histKey=[sym,shown?.id||'',allArchive.slice(0,20).map(r=>`${r.id}:${r.status}:${r.inst}`).join('|')].join('::');
    if(histKey!==lastHistKey){
     lastHistKey=histKey;
     histEl.replaceChildren();
     const makeOpt=r=>{const o=document.createElement('option');o.value=r.id;o.textContent=`${r.inst} · ${r.date||fmtReportTime(r.created)} · ${({complete:'已完成',failed:'未完成',canceled:'已取消'})[r.status]||'生成中'}`;return o;};
     if(sameSym.length){
      const g=document.createElement('optgroup');g.label=`${sym} 历史研报`;
      for(const r of sameSym)g.append(makeOpt(r));
      histEl.append(g);
     }else{
      const o=document.createElement('option');o.value='';o.textContent=`${sym||'当前标的'} 暂无历史研报`;
      histEl.append(o);
     }
     if(otherSym.length){
      const g=document.createElement('optgroup');g.label='其他标的研报';
      for(const r of otherSym.slice(0,12))g.append(makeOpt(r));
      histEl.append(g);
     }
    }
    if(shown&&allArchive.some(r=>r.id===shown.id)&&histEl.value!==shown.id)histEl.value=shown.id;
   }
   const keys=shown?Object.keys(shown.reports||{}).filter(k=>shown.reports[k]):[];
   if(expBtn)expBtn.hidden=!keys.length;
   if(progPanel&&stepsEl&&evListEl){
    if(shown&&(shownRunning||shown.status==='failed'||shown.status==='canceled')){
     progPanel.hidden=false;
     const evTail=(shown.events?.length?shown.events:[{time:shown.created,stage:shown.stage}]).slice(-8);
     const progKey=[shown.id,shown.status,shown.stage||'',keys.join(','),evTail.map(e=>`${e.time}:${e.stage}`).join('|')].join('::');
     if(progKey!==lastProgKey){
      lastProgKey=progKey;
      const reports=shown.reports||{},stage=shown.stage||'',trail=[stage,...(shown.events||[]).map(ev=>ev.stage||'')].join('\n');
      const stepNames=['读数','分析师','多空','交易员','风控','完成'];
      let idx=0;
      if(/开始研究|market_report|fundamentals_report|news_report|sentiment_report/.test(trail)||keys.length)idx=1;
      if(/research_|investment_plan/.test(trail)||reports.research_bull_history||reports.research_bear_history||reports.investment_plan)idx=2;
      if(/trader_investment_plan/.test(trail)||reports.trader_investment_plan)idx=3;
      if(/risk_|final_trade_decision/.test(trail)||keys.some(k=>k.startsWith('risk_')))idx=4;
      if(shown.status==='complete')idx=5;
      stepsEl.replaceChildren();
      for(const [i,label] of stepNames.entries()){
       const li=document.createElement('li');
       li.className=i<idx||shown.status==='complete'?'done':i===idx?(shownRunning?'active':'halted'):'';
       li.textContent=`${i+1}.${label}`;
       stepsEl.append(li);
      }
      evListEl.replaceChildren();
      for(const ev of evTail){
       const li=document.createElement('li');
       li.textContent=fmtReportTime(ev.time)+' · '+(reportLabels[ev.stage]||ev.stage);
       evListEl.append(li);
      }
     }
    }else{progPanel.hidden=true;lastProgKey='';}
   }
   if(alertEl){
    if(shown?.error){
     alertEl.hidden=false;alertEl.className='drawer-report-alert';alertEl.replaceChildren();
     const p=document.createElement('p');p.textContent=shown.error;alertEl.append(p);
     if(typeof openSettings==='function'&&/配置|模型|API\s*Key|密钥|余额|额度/i.test(shown.error)){
      const go=document.createElement('button');go.type='button';go.className='text-button chat-kb-link';
      go.textContent='前往「账户与设置」检查模型 →';go.addEventListener('click',()=>openSettings());
      alertEl.append(go);
     }
    }else if(shownRunning){
     alertEl.hidden=false;alertEl.className='drawer-report-alert is-running';
     alertEl.textContent='正在进行：'+(reportLabels[shown.stage]||shown.stage||'读取数据与调用多智能体…');
    }else{alertEl.hidden=true;alertEl.className='drawer-report-alert';}
   }
   if(concEl){
    const rText=shown?.rating?reportRatings[shown.rating]:'';
    concEl.hidden=!rText;
    if(rText)concEl.textContent='综合评级：'+rText+' · 可对照左侧 K 线关键位阅读';
   }
   if(evEl){
    const e=shown?.evidence||{};
    const parts=[];
    if(e.source)parts.push(`${e.source} (${e.rows||0}根 ${e.bar||''})`);
    if(e.cn_rules)parts.push(`${e.cn_rules.board} · ${e.cn_rules.settlement}`);
    if(e.cn_extra_sources?.length)parts.push(e.cn_extra_sources.join(' · '));
    if(e.rag?.hits?.length)parts.push(`RAG ${e.rag.hits.length} 条`);
    const sumEl=$('drawer-report-evidence-summary'),detEl=$('drawer-report-evidence-detail');
    if(parts.length||e.has_html_report){
     evEl.hidden=false;
     if(sumEl){
      sumEl.replaceChildren(document.createTextNode('数据来源：'+(e.cn_extra_sources?.length?`${e.cn_extra_sources.length} 项本土源`:(e.source||'已核实'))));
      if(e.has_html_report&&shown?.id){
       const a=document.createElement('a');a.href='/api/research-html?id='+encodeURIComponent(shown.id);a.target='_blank';a.rel='noopener noreferrer';a.className='source-pill';a.textContent='原版 HTML ↗';
       a.addEventListener('click',ev=>ev.stopPropagation());
       sumEl.append(document.createTextNode(' '),a);
      }
     }
     if(detEl)detEl.textContent=parts.join(' ｜ ');
    }else evEl.hidden=true;
   }
   if(secEl){
    if(reportSection!=='all'&&!keys.includes(reportSection))reportSection='all';
    const order=['all',...Object.keys(reportLabels).filter(k=>keys.includes(k)),...keys.filter(k=>!reportLabels[k])];
    const secKey=[shown?.id||'',reportSection,order.join(',')].join('::');
    if(secKey!==lastSecKey){
     lastSecKey=secKey;
     secEl.replaceChildren();
     secEl.hidden=!keys.length;
     if(keys.length){
      for(const k of order){
       const b=document.createElement('button');b.type='button';b.className='drawer-sec-tab'+(reportSection===k?' active':'');
       b.textContent=k==='all'?'全部':(reportLabels[k]||k);
       b.addEventListener('click',()=>{reportSection=k;renderReport();if($('drawer-report-scroll'))$('drawer-report-scroll').scrollTop=0;});
       secEl.append(b);
      }
     }
    }
   }
   if(bodyEl){
    const drawKeys=reportSection==='all'?Object.keys(reportLabels).filter(k=>keys.includes(k)).concat(keys.filter(k=>!reportLabels[k])):[reportSection];
    const bodyKey=shown
     ?[shown.id,shown.status,reportSection,drawKeys.map(k=>{const txt=String(shown.reports?.[k]||'');return `${k}:${txt.length}:${txt.slice(0,24)}:${txt.slice(-24)}`;}).join('|')].join('::')
     :`empty:${sym}`;
    if(bodyKey!==lastBodyKey){
     lastBodyKey=bodyKey;
     bodyEl.replaceChildren();
     if(!shown){
      const box=document.createElement('div');box.className='chat-empty-box';
      const p=document.createElement('p');p.className='chat-empty';
      p.textContent=sym
       ?`当前标的 ${sym} 尚未生成专项研报。\n点击上方「生成研报」，即可在左侧看 K 线的同时，在右侧实时对照查看技术面、基本面（含 A 股 F10 财报与官方公告）、资金流、新闻、多空辩论与风控裁决。`
       :'请先在左上角选择一个标的，即可同屏对照查看或生成专项研报。';
      box.append(p);bodyEl.append(box);
     }else if(!keys.length){
      const p=document.createElement('p');p.className='chat-empty';
      p.textContent=shownRunning?'TradingAgents 团队正在并行读取行情、公告、财报与资金流，完成的章节会实时出现在这里。':shown.status==='canceled'?'本次生成已取消，尚无已完成章节。':'尚无已完成章节，可点击上方「重生成」重试。';
      bodyEl.append(p);
     }else{
      for(const k of drawKeys){
       const sec=document.createElement('section');sec.className='drawer-report-card';
       const h=document.createElement('h4');h.textContent=reportFullTitles[k]||reportLabels[k]||k;
       const md=document.createElement('div');append(md,shown.reports[k]);
       sec.append(h,md);bodyEl.append(sec);
      }
     }
    }
   }
  }
  function thread(){if(!threads.has(activeKey))threads.set(activeKey,[]);return threads.get(activeKey);}
  function useRag(){const box=$('chat-use-rag');return box?!!box.checked:true;}
  function setMode(next){
   mode=next==='agents'?'agents':'rag';
   drawer.querySelectorAll('[data-chat-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.chatMode===mode)));
   const disc=$('chat-disclosure');
   if(disc)disc.textContent=mode==='rag'?'⚡ TradingAgents Quick-Tier 模型 + 本地混合 RAG · 秒级逐字流式 + 原文溯源 · 仅分析不下单':'🧠 TradingAgents 完整 12 角色 LangGraph 多智能体辩论（注入 RAG 证据 + 共享 Memory Log）· 约数分钟';
  }
  function sync(){
   const c=context();snapshot=c;
   const k=c?[c.chart.environment,c.symbol,c.timeframe].join(':'):'';
   if(k!==activeKey){activeKey=k;if(pane==='chat')render();else renderReport();}
   const st=typeof ragStatus==='function'?ragStatus():null;
   const ragTxt=st?` · 知识库 ${st.documents} 篇`:'';
   const status=$('chat-context');
   if(status){
    status.textContent=c?`已同步 ${c.symbol} · ${c.timeframe} · ${c.chart.indicators.length} 项指标 · ${c.chart.drawings.length} 个图元${ragTxt}`:'等待图表行情同步';
    status.title=c?'指标时点：'+new Date(c.chart.asOf).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}):'';
   }
   if($('chat-send'))$('chat-send').disabled=!!running||!c;
   if($('chat-stop'))$('chat-stop').hidden=!running;
   if(open&&pane==='report'){
    const sym=activeSymbolRow()?.symbol||'';
    if(sym&&sym!==lastReportSymbol)renderReport();
   }
  }
  function render(){
   if(!open)return;
   const nearBottom=feed.scrollHeight-feed.scrollTop-feed.clientHeight<100;
   feed.replaceChildren();
   for(const turn of thread()){
    const q=document.createElement('div');q.className='chat-question';q.textContent=turn.prompt;feed.append(q);
    const card=document.createElement('article');card.className='chat-answer'+(turn.mode==='rag'?' is-rag':' is-agents');
    const status=document.createElement('p');status.className='chat-stage';
    status.textContent=(turn.mode==='rag'?'⚡ ':'🧠 ')+turn.status;
    card.append(status);
    if(turn.citations?.length){
     const cites=document.createElement('details');cites.className='chat-citations';cites.open=turn.citationsExpanded!==false;
     const sum=document.createElement('summary');
     const modeTag=turn.retrievalMode==='hybrid'?'Hybrid 向量+FTS5':'FTS5 关键词检索';
     sum.textContent=`检索到 ${turn.citations.length} 条知识库证据 · ${modeTag}`;
     cites.append(sum);
     const list=document.createElement('div');list.className='chat-cite-list';
     for(const hit of turn.citations){
      const chip=document.createElement('button');chip.type='button';chip.className='chat-cite-chip';
      const loc=hit.page?`P.${hit.page}`:(hit.section||'正文');
      chip.textContent=`[${hit.citation}] ${hit.title} · ${loc} (${Math.round((hit.score||0)*100)}%)`;
      chip.title=hit.excerpt||hit.content||'';
      chip.addEventListener('click',()=>{if(typeof inspectCitation==='function')inspectCitation(hit);});
      list.append(chip);
     }
     cites.append(list);
     cites.ontoggle=()=>{turn.citationsExpanded=cites.open;};
     card.append(cites);
    }
    for(const [name,body] of Object.entries(turn.sections)){
     const detail=document.createElement('details');
     detail.open=name==='final_trade_decision'||name==='rag_answer'||!!turn.expanded?.[name];
     const summary=document.createElement('summary');summary.textContent=names[name]||name;
     const content=document.createElement('div');content.className='chat-markdown';
     const shown=turn.visible?.[name]??body.length;
     if(turn.completeSections.has(name)&&shown>=body.length){
      append(content,body);
      if(turn.citations?.length&&typeof HarborRAG!=='undefined'&&typeof inspectCitation==='function'){
       HarborRAG.enhanceCitations(content,turn.citations,inspectCitation);
      }
     }else{
      const pre=document.createElement('div');pre.className='chat-stream-text';pre.textContent=body.slice(0,shown);content.append(pre);
     }
     detail.append(summary,content);
     detail.ontoggle=()=>{turn.expanded??={};turn.expanded[name]=detail.open;};
     card.append(detail);
    }
    if(turn.error){
     const e=document.createElement('p');e.className='chat-error';e.textContent=turn.error;card.append(e);
     if(typeof openSettings==='function'&&/配置|模型|API\s*Key|密钥/i.test(turn.error)){
      const go=document.createElement('button');go.type='button';go.className='text-button chat-kb-link';
      go.textContent='前往「账户与设置」配置模型 →';
      go.addEventListener('click',()=>openSettings());
      card.append(go);
     }
    }
    feed.append(card);
   }
   if(!thread().length){
    const empty=document.createElement('div');empty.className='chat-empty-box';
    const p=document.createElement('p');p.className='chat-empty';
    p.textContent=mode==='rag'
     ?'⚡ 秒级 RAG 模式：结合当前图表指标、画线与本地知识库流式回答，点击 [1][2] 即可溯源原文。'
     :'🧠 多智能体模式：完整运行 TradingAgents 12 角色 LangGraph 辩论，耗时数分钟并产生模型费用。';
    empty.append(p);
    const sym=snapshot?.symbol||'当前标的';
    const samples=[
     `结合知识库口径与当前 ${sym} 的均线/画线，支撑位失效条件是什么？`,
     `用风控纪律手册评估当前 ${sym} 的入场风险与仓位约束`,
     `总结知识库里与 ${sym} 或宏观流动性相关的核心证据`,
    ];
    const chips=document.createElement('div');chips.className='chat-quick-prompts';
    for(const text of samples){
     const b=document.createElement('button');b.type='button';b.textContent=text;
     b.addEventListener('click',()=>{input.value=text;input.focus();});
     chips.append(b);
    }
    empty.append(chips);
    if(typeof openKnowledge==='function'){
     const manage=document.createElement('button');manage.type='button';manage.className='text-button chat-kb-link';
     manage.textContent='管理 RAG 知识库与上传 PDF / 研报 →';
     manage.addEventListener('click',()=>openKnowledge());
     empty.append(manage);
    }
    feed.append(empty);
   }
   if(nearBottom)feed.scrollTop=feed.scrollHeight;
  }
  function paint(){clearTimeout(paintTimer);paintTimer=setTimeout(render,45);}
  function toggle(value,targetPane){
   if(value&&document.querySelector('.market-panel')?.classList.contains('indicators-open'))$('close-indicators')?.click();
   open=value;drawer.hidden=!open;document.body.classList.toggle('chat-open',open);
   if(targetPane){setPane(targetPane);}
   else{
    $('toggle-chat')?.setAttribute('aria-expanded',String(open&&pane==='chat'));
    $('toggle-symbol-report')?.setAttribute('aria-expanded',String(open&&pane==='report'));
    applyDrawerWidth();
    if(open){if(pane==='report')renderReport();else{sync();render();input.focus();}}
    requestAnimationFrame(()=>window.HarborChart?.resize?.());
   }
  }
  function openPane(targetPane){toggle(true,targetPane);}
  on($('toggle-chat'),'click',()=>{if(open&&pane==='chat')toggle(false);else toggle(true,'chat');});
  on($('toggle-symbol-report'),'click',()=>{if(open&&pane==='report')toggle(false);else toggle(true,'report');});
  on($('drawer-widen'),'click',()=>setWide(!wide,true));
  const resizeHandle=$('drawer-resize-handle');
  if(resizeHandle){
   let dragStartX=0,dragStartW=0,dragging=false;
   const onMove=ev=>{
    if(!dragging)return;
    const maxW=Math.max(420,Math.floor(window.innerWidth*0.66));
    customWidth=Math.max(320,Math.min(maxW,Math.round(dragStartW+(dragStartX-ev.clientX))));
    userSetWidth=true;wide=customWidth>=460;
    applyDrawerWidth();
    const btn=$('drawer-widen');if(btn){btn.setAttribute('aria-pressed',String(wide));btn.textContent=wide?'窄栏':'加宽';}
    window.HarborChart?.resize?.();
   };
   const onUp=()=>{if(!dragging)return;dragging=false;document.body.classList.remove('drawer-resizing');window.removeEventListener('pointermove',onMove);window.removeEventListener('pointerup',onUp);};
   on(resizeHandle,'pointerdown',ev=>{
    ev.preventDefault();dragging=true;dragStartX=ev.clientX;dragStartW=drawer.getBoundingClientRect().width||420;
    document.body.classList.add('drawer-resizing');
    window.addEventListener('pointermove',onMove,{signal:events.signal});
    window.addEventListener('pointerup',onUp,{signal:events.signal});
   });
  }
  on($('chat-close'),'click',()=>toggle(false));
  drawer.querySelectorAll('[data-drawer-pane]').forEach(b=>on(b,'click',()=>setPane(b.dataset.drawerPane)));
  on($('drawer-report-generate'),'click',async()=>{
   const row=activeSymbolRow();
   if(!row||!reportBridge?.analyze)return;
   pinnedReportId='';reportSection='all';
   try{await reportBridge.analyze(row,{stayOnChart:true});renderReport();}
   catch(e){toast?.(e.message,true);}
  });
  on($('drawer-report-cancel'),'click',async()=>{
   const id=displayedReport?.id||reportBridge?.getState?.()?.job?.id;
   if(!id)return;
   try{await reportBridge.cancel(id);renderReport();}
   catch(e){toast?.(e.message,true);}
  });
  on($('drawer-report-export-md'),'click',()=>{
   const target=displayedReport||reportBridge?.getState?.()?.job;
   if(target)reportBridge.exportMarkdown(target);
  });
  on($('drawer-report-open-full'),'click',()=>{
   const id=$('drawer-report-history')?.value||reportBridge?.getState?.()?.job?.id;
   reportBridge?.openFullPage?.(id);
  });
  on($('drawer-report-history'),'change',e=>{
   const id=e.target.value;
   if(id&&reportBridge?.select){pinnedReportId=id;lastFetchedReportId=id;reportSection='all';reportBridge.select(id).then(()=>renderReport()).catch(err=>toast?.(err.message,true));}
  });
  on($('drawing-count'),'click',()=>{if(open)toggle(false);});
  drawer.querySelectorAll('[data-chat-mode]').forEach(b=>on(b,'click',()=>{if(running)return toast('请先停止当前回答再切换模式');setMode(b.dataset.chatMode);render();}));
  on($('chat-clear'),'click',()=>{if(running?.key===activeKey){toast('请先停止当前追问');return;}threads.delete(activeKey);threadSessions.delete(activeKey);render();});
  async function send(e){
   e.preventDefault();sync();if(running||!snapshot||!input.value.trim())return;
   const c=JSON.parse(JSON.stringify(snapshot)),k=activeKey,list=thread(),prompt=input.value.trim();if(prompt.length>2000)return;
   const history=list.filter(t=>t.done).slice(-4).flatMap(t=>[{role:'user',content:t.prompt.slice(0,3000)},{role:'assistant',content:(t.sections.final_trade_decision||t.sections.rag_answer||Object.values(t.sections).join('\n')).slice(0,3000)}]);
   const currentMode=mode;
   const turn={prompt,mode:currentMode,status:currentMode==='rag'?'正在检索本地知识库…':'正在创建 TradingAgents 多智能体任务',sections:{},visible:{},expanded:{},completeSections:new Set(),citations:[],retrievalMode:'',done:false};
   list.push(turn);input.value='';controller=new AbortController();running={key:k,turn};jobId=null;sync();render();let terminal=false;
   const endpoint=currentMode==='rag'?'/api/rag/chat':'/api/tradingagents/chat';
   try{
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Harbor-Token':token()},credentials:'same-origin',body:JSON.stringify({...c,prompt,history,useRag:useRag(),topK:5,sessionId:threadSessionId(k)}),signal:controller.signal});
    await readSSE(response,(event,data)=>{
     if(event==='started'&&data.id)jobId=data.id;
     if(event==='citations'){turn.citations=data.hits||[];turn.retrievalMode=data.retrievalMode||'';}
     if(event==='stage')turn.status=names[data.stage]||data.stage;
     if(event==='section'){turn.sections[data.name]='';turn.visible[data.name]=currentMode==='rag'?Infinity:0;turn.expanded[data.name]=true;turn.completeSections.delete(data.name);}
     if(event==='delta'){
      turn.sections[data.name]=(turn.sections[data.name]||'')+data.text;
      if(currentMode==='rag')turn.visible[data.name]=turn.sections[data.name].length;
     }
     if(event==='section_done')turn.completeSections.add(data.name);
     if(event==='done'){
      terminal=true;turn.done=data.status==='complete';
      if(Array.isArray(data.citations)&&!turn.citations.length)turn.citations=data.citations;
      if(data.retrievalMode&&!turn.retrievalMode)turn.retrievalMode=data.retrievalMode;
      turn.status=({complete:'分析完成',failed:'分析未完成',canceled:'已停止'})[data.status]||data.status;
      turn.error=data.error;
     }
     if(event==='error'){terminal=true;turn.error=data.error;turn.status='追问中断';}
     if(k===activeKey&&event!=='heartbeat')paint();
    });
    if(!terminal)throw Error('连接已中断，保留已完成内容。请检查网络后重新提问。');
   }catch(error){
    turn.status=error.name==='AbortError'?'已停止':'追问未完成';
    if(error.name!=='AbortError')turn.error=error.message;
   }finally{running=null;controller=null;jobId=null;sync();render();}
  }
  on($('chat-form'),'submit',send);
  on(input,'keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('chat-form').requestSubmit();}});
  on($('chat-stop'),'click',()=>{controller?.abort();if(jobId)api('research-cancel',{id:jobId}).catch(()=>{});});
  const animation=setInterval(()=>{if(!open)return;let changed=false;for(const turn of thread())for(const [name,body] of Object.entries(turn.sections)){const shown=turn.visible?.[name]??body.length;if(shown<body.length){turn.visible[name]=Math.min(body.length,shown+120);changed=true;}}if(changed)render();},40);
  const clock=setInterval(()=>{if(open&&pane==='chat')sync();},700);
  const destroy=()=>{controller?.abort();clearInterval(clock);clearInterval(animation);clearTimeout(paintTimer);events.abort();};
  window.addEventListener('pagehide',e=>{if(!e.persisted)destroy();},{signal:events.signal});
  setMode('rag');
  return {sync,destroy,setMode,openPane,renderReport};
 }
 return {readSSE,create};
})();
