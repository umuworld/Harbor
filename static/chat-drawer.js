'use strict';
const HarborChat=(()=>{
 async function readSSE(response,onEvent){if(!response.ok){if(response.status===404)throw Error('请退出旧 Harbor 并重新启动，启用新的 AI 追问与 RAG 接口');const error=await response.json().catch(()=>({}));throw Error(error.error||'追问请求失败');}if(!response.body)throw Error('当前浏览器不支持流式响应');const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';try{while(true){const {done,value}=await reader.read();buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});let match;while((match=/\r?\n\r?\n/.exec(buffer))){const block=buffer.slice(0,match.index);buffer=buffer.slice(match.index+match[0].length);let type='message',data=[];for(const line of block.split(/\r?\n/)){if(line.startsWith('event:'))type=line.slice(6).trim();if(line.startsWith('data:'))data.push(line.slice(5).trimStart());}if(data.length)onEvent(type,JSON.parse(data.join('\n')));}if(done)break;}}finally{reader.releaseLock();}}
 function create({api,token,context,append,toast,inspectCitation,ragStatus,openKnowledge,openSettings}){
  const $=id=>document.getElementById(id),drawer=$('chat-drawer'),feed=$('chat-feed'),input=$('chat-prompt'),threads=new Map();
  let activeKey='',snapshot=null,open=false,running=null,controller=null,jobId=null,paintTimer,mode='rag';
  const marketPanel=document.querySelector('.market-panel');
  if(marketPanel&&drawer)marketPanel.append(drawer);
  const events=new AbortController(),on=(el,name,fn)=>el&&el.addEventListener(name,fn,{signal:events.signal});
  const names={rag_answer:'RAG 知识库研判（TradingAgents 底座）',market_report:'技术面分析',fundamentals_report:'基本面分析',news_report:'新闻证据',sentiment_report:'情绪分析',memory_note:'跨次决策记忆',research_bull_history:'辩论阶段 · 多头观点',research_bear_history:'辩论阶段 · 空头观点',investment_plan:'研究经理总结',risk_aggressive_history:'风控 · 进取评估',risk_conservative_history:'风控 · 保守评估',risk_neutral_history:'风控 · 中性评估',trader_investment_plan:'交易员观点',final_trade_decision:'组合经理 / 风控官综合裁决'};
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
   if(k!==activeKey){activeKey=k;render();}
   const st=typeof ragStatus==='function'?ragStatus():null;
   const ragTxt=st?` · 知识库 ${st.documents} 篇`:'';
   const status=$('chat-context');
   if(status){
    status.textContent=c?`已同步 ${c.symbol} · ${c.timeframe} · ${c.chart.indicators.length} 项指标 · ${c.chart.drawings.length} 个图元${ragTxt}`:'等待图表行情同步';
    status.title=c?'指标时点：'+new Date(c.chart.asOf).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}):'';
   }
   if($('chat-send'))$('chat-send').disabled=!!running||!c;
   if($('chat-stop'))$('chat-stop').hidden=!running;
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
  function toggle(value){
   if(value&&document.querySelector('.market-panel')?.classList.contains('indicators-open'))$('close-indicators')?.click();
   open=value;drawer.hidden=!open;document.body.classList.toggle('chat-open',open);
   $('toggle-chat')?.setAttribute('aria-expanded',String(open));
   if(open){sync();render();input.focus();}
   requestAnimationFrame(()=>window.HarborChart?.resize?.());
  }
  on($('toggle-chat'),'click',()=>toggle(!open));on($('chat-close'),'click',()=>toggle(false));
  on($('drawing-count'),'click',()=>{if(open)toggle(false);});
  drawer.querySelectorAll('[data-chat-mode]').forEach(b=>on(b,'click',()=>{if(running)return toast('请先停止当前回答再切换模式');setMode(b.dataset.chatMode);render();}));
  on($('chat-clear'),'click',()=>{if(running?.key===activeKey){toast('请先停止当前追问');return;}threads.delete(activeKey);render();});
  async function send(e){
   e.preventDefault();sync();if(running||!snapshot||!input.value.trim())return;
   const c=JSON.parse(JSON.stringify(snapshot)),k=activeKey,list=thread(),prompt=input.value.trim();if(prompt.length>2000)return;
   const history=list.filter(t=>t.done).slice(-4).flatMap(t=>[{role:'user',content:t.prompt.slice(0,3000)},{role:'assistant',content:(t.sections.final_trade_decision||t.sections.rag_answer||Object.values(t.sections).join('\n')).slice(0,3000)}]);
   const currentMode=mode;
   const turn={prompt,mode:currentMode,status:currentMode==='rag'?'正在检索本地知识库…':'正在创建 TradingAgents 多智能体任务',sections:{},visible:{},expanded:{},completeSections:new Set(),citations:[],retrievalMode:'',done:false};
   list.push(turn);input.value='';controller=new AbortController();running={key:k,turn};jobId=null;sync();render();let terminal=false;
   const endpoint=currentMode==='rag'?'/api/rag/chat':'/api/tradingagents/chat';
   try{
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Harbor-Token':token()},credentials:'same-origin',body:JSON.stringify({...c,prompt,history,useRag:useRag(),topK:5}),signal:controller.signal});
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
  const clock=setInterval(()=>{if(open)sync();},700);
  const destroy=()=>{controller?.abort();clearInterval(clock);clearInterval(animation);clearTimeout(paintTimer);events.abort();};
  window.addEventListener('pagehide',e=>{if(!e.persisted)destroy();},{signal:events.signal});
  setMode('rag');
  return {sync,destroy,setMode};
 }
 return {readSSE,create};
})();
