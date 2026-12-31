'use strict';
/* SymbolDescriptor: {id, symbol, market, name, exchange, kind, aliases,
   source, currency, price:null|number, change:null|number, quoteTime:null|number}.
   Stable identity is market:symbol; listed equities and perpetual contracts never alias. */
const HarborSymbols = (() => {
  const normalize=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s/_.=\-]/g,'');
  function matches(row,query){const hay=normalize([row.symbol,row.name,row.aliases,row.exchange].join(' '));return String(query).trim().split(/\s+/).every(q=>hay.includes(normalize(q)));}
  const catalogue=typeof HarborSymbolCatalog!=='undefined'?HarborSymbolCatalog:[];
  const localRows=(q,m='all',kind='')=>catalogue.filter(r=>(m==='all'||r.market===m)&&(!kind||r.kind===kind)&&matches(r,q)).map(r=>({...r}));
  function createSearch({api,pick,analyze,current,context,toast,esc}){
    const $=id=>document.getElementById(id),dialog=$('instrument-dialog'),input=$('instrument-search'),results=$('instrument-results');
    const events=new AbortController(),on=(el,type,fn,options={})=>el.addEventListener(type,fn,{...options,signal:events.signal});
    let market='all',kind='',favoriteView=false,rows=[],filtered=[],active=0,limit=12,sequence=0,controller,timer,choosing=false;
    let favorites=[];const key='harbor.symbol-favorites.v2';
    try{favorites=JSON.parse(localStorage.getItem(key)||'[]').filter(r=>r&&typeof r.id==='string'&&typeof r.symbol==='string'&&['us','cn','hk','commodity','crypto'].includes(r.market));}catch{}
    // Retain earlier OKX favorites on the first upgrade.
    if(!localStorage.getItem(key)){try{for(const symbol of JSON.parse(localStorage.getItem('harbor.instrument-favorites.v1')||'[]')){
      if(!/^[A-Z0-9]{1,20}-USDT(?:-SWAP)?$/.test(symbol))continue;
      const market=/^XAU(T)?-/.test(symbol)?'commodity':'crypto';favorites.push({id:market+':'+symbol,symbol,market,kind:symbol.endsWith('-SWAP')?'SWAP':'SPOT',name:symbol,exchange:'OKX',source:'OKX',currency:'USDT'});
    }}catch{}}
    function close(){++sequence;clearTimeout(timer);controller?.abort();dialog.close();$('instrument-open').focus();}
    function sync(){const c=current();$('instrument-current').textContent=c?.symbol||$('watch-inst').value||'搜索标的';$('instrument-open').setAttribute('aria-label','搜索标的，当前 '+$('instrument-current').textContent);}
    function highlight(){results.querySelectorAll('.symbol-row').forEach((el,i)=>{el.classList.toggle('keyboard-active',i===active);el.querySelector('.instrument-result').setAttribute('aria-current',String(filtered[i]?.id===current()?.id));});}
    async function choose(row){if(choosing)return;choosing=true;try{const pending=pick(row);close();sync();await pending;}catch(e){toast(e.message,true);}finally{choosing=false;}}
    function toggleFavorite(row){const exists=favorites.some(r=>r.id===row.id),next=exists?favorites.filter(r=>r.id!==row.id):[...favorites,{...row,price:null,change:null,quoteTime:null}];try{localStorage.setItem(key,JSON.stringify(next));favorites=next;if(favoriteView)rows=favorites;render();}catch{toast('收藏无法保存，请检查浏览器存储',true);}}
    function render(){
      filtered=rows.filter(r=>(market==='all'||r.market===market)&&(!kind||r.kind===kind)&&(!favoriteView||matches(r,input.value)));
      active=Math.max(0,Math.min(active,Math.min(filtered.length,limit)-1));results.replaceChildren();
      const visible=filtered.slice(0,limit);
      for(const [i,row] of visible.entries()){
        const el=document.createElement('div');el.className='instrument-result-row symbol-row';el.dataset.symbolId=row.id;
        const chooseButton=document.createElement('button');chooseButton.type='button';chooseButton.className='instrument-result';chooseButton.setAttribute('aria-label','查看 '+row.symbol+' 图表');
        chooseButton.innerHTML=`<span class="instrument-symbol">${esc(row.symbol.slice(0,2))}</span><span class="symbol-identity"><b>${esc(row.symbol)}</b><small>${esc(row.name)}</small><span class="symbol-exchange">${esc(row.exchange)} · ${esc(row.kind==='SWAP'?'永续':row.kind==='SPOT'?'现货':row.market==='cn'?'A 股':row.market==='hk'?'港股':row.market==='us'?'美股':'大宗')}</span></span>`;
        chooseButton.addEventListener('click',()=>choose(row));chooseButton.addEventListener('focus',()=>{active=i;highlight();});
        const quote=document.createElement('div');quote.className='symbol-quote';quote.dataset.quoteFor=row.id;
        const star=document.createElement('button');star.type='button';star.className='instrument-star';const saved=favorites.some(r=>r.id===row.id);star.textContent=saved?'★':'☆';star.setAttribute('aria-label',(saved?'取消收藏 ':'收藏 ')+row.symbol);star.setAttribute('aria-pressed',String(saved));star.addEventListener('click',()=>toggleFavorite(row));
        const report=document.createElement('button');report.type='button';report.className='symbol-analyze';report.textContent='生成 Agent 研报';report.setAttribute('aria-label','生成 '+row.symbol+' Agent 研报');report.addEventListener('click',async()=>{
          if(report.disabled)return;report.disabled=true;report.textContent='创建任务…';try{await analyze(row);close();}catch(e){toast(e.message,true);}finally{report.disabled=false;report.textContent='生成 Agent 研报';}
        });el.append(chooseButton,quote,star,report);results.append(el);paintQuote(quote,row);
      }
      if(!visible.length){const empty=document.createElement('div');empty.className='symbol-empty';empty.textContent=favoriteView?'暂无匹配收藏，点击品种旁的 ☆ 添加':'没有匹配结果，试试代码、中文简称或拼音';results.append(empty);}
      $('instrument-result-count').textContent=`${filtered.length} 个匹配 · 已显示 ${visible.length}`;
      $('symbol-more').hidden=limit>=filtered.length;highlight();
    }
    function paintQuote(el,row){const valid=Number.isFinite(row.price),change=Number.isFinite(row.change)?row.change:null;
      el.replaceChildren();const price=document.createElement('b');price.textContent=valid?new Intl.NumberFormat('en-US',{maximumFractionDigits:row.price<1?6:2}).format(row.price)+' '+(row.currency||''):'—';
      const badge=document.createElement('span');badge.className='symbol-change '+(change===null?'neutral':change>=0?'up':'down');badge.textContent=change===null?'涨跌暂缺':(change>=0?'+':'')+change.toFixed(2)+'%';
      const time=document.createElement('small');time.textContent=row.quoteTime?new Date(row.quoteTime).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})+' 北京时间':row.quoteStatus||'读取报价…';time.title=row.source+' · '+(row.quoteStatus||'');el.append(price,badge,time);
    }
    async function quotes(seq){const list=filtered.slice(0,limit).slice(-12);if(!list.length)return;try{
      const values=await api('symbol-quotes?ids='+encodeURIComponent(list.map(r=>r.id).join(',')),undefined,{signal:controller?.signal});
      if(seq!==sequence||!dialog.open)return;
      for(const value of values){const row=rows.find(r=>r.id===value.id);if(row)Object.assign(row,value);for(const el of results.querySelectorAll('[data-quote-for]'))if(el.dataset.quoteFor===value.id)paintQuote(el,value);}
    }catch(e){if(e.name!=='AbortError'&&seq===sequence){for(const el of results.querySelectorAll('[data-quote-for]'))if(!el.querySelector('small')?.textContent.includes('北京时间'))el.querySelector('small').textContent='报价暂不可用';}}}
    async function search(){clearTimeout(timer);timer=null;const seq=++sequence,ctx=context();controller?.abort();controller=new AbortController();active=0;limit=12;$('instrument-retry').hidden=true;
      dialog.querySelectorAll('[data-symbol-market]').forEach(b=>b.setAttribute('aria-pressed',String(!favoriteView&&market===b.dataset.symbolMarket)));
      dialog.querySelectorAll('[data-market-kind]').forEach(b=>b.setAttribute('aria-pressed',String(kind===b.dataset.marketKind)));$('instrument-favorites').setAttribute('aria-pressed',String(favoriteView));
      if(favoriteView){rows=favorites.map(r=>({...r}));render();quotes(seq);return;}
      rows=localRows(input.value.trim(),market,kind);render();$('instrument-scope').textContent='先显示本地常用品种，正在同步在线目录…';
      try{const r=await api('symbols?q='+encodeURIComponent(input.value.trim())+'&market='+market+'&kind='+kind,undefined,{signal:controller.signal});
        if(seq!==sequence||!dialog.open||ctx!==context())return;
        rows=[...new Map([...localRows(input.value.trim(),market,kind),...r.items.map(x=>({...x,offline:false}))].map(x=>[x.id,x])).values()];render();$('instrument-scope').textContent=r.warnings?.length?r.warnings.join('；'):r.note;quotes(seq);
      }catch(e){if(e.name==='AbortError'||seq!==sequence)return;rows=localRows(input.value.trim(),market,kind);render();$('instrument-result-count').textContent='离线常用目录 · '+rows.length+' 个匹配';$('instrument-scope').textContent='在线搜索暂不可用，仍可选择本地常用品种。'+e.message;$('instrument-retry').hidden=false;}
    }
    function open(seed=''){if(dialog.open)return;input.value=seed;dialog.showModal();input.focus();search();}
    on($('instrument-open'),'click',()=>open());
    on($('instrument-close'),'click',close);
    on(dialog,'cancel',e=>{e.preventDefault();close();});
    on(document,'pointerdown',e=>{if(!dialog.open)return;const box=$('instrument-modal-content');if(!box.contains(e.target))close();},{capture:true});
    on(input,'input',e=>{clearTimeout(timer);++sequence;controller?.abort();rows=favoriteView?favorites.map(r=>({...r})):localRows(input.value.trim(),market,kind);active=0;limit=12;render();if(!e.isComposing)timer=setTimeout(search,300);});
    on(input,'compositionend',()=>{clearTimeout(timer);timer=setTimeout(search,300);});
    on($('symbol-clear'),'click',()=>{input.value='';clearTimeout(timer);search();input.focus();});
    on($('symbol-more'),'click',()=>{limit+=12;render();quotes(sequence);});
    on($('instrument-retry'),'click',search);
    on($('instrument-favorites'),'click',()=>{favoriteView=true;market='all';kind='';search();});
    dialog.querySelectorAll('[data-symbol-market]').forEach(b=>on(b,'click',()=>{favoriteView=false;market=b.dataset.symbolMarket;kind='';search();}));
    dialog.querySelectorAll('[data-market-kind]').forEach(b=>on(b,'click',()=>{kind=b.dataset.marketKind;search();}));
    on(dialog,'keydown',e=>{
      if(e.isComposing)return;
      if(e.key==='Escape'){e.preventDefault();close();return;}
      if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();active=Math.max(0,Math.min(Math.min(filtered.length,limit)-1,active+(e.key==='ArrowDown'?1:-1)));highlight();results.children[active]?.scrollIntoView?.({block:'nearest'});input.focus();}
      if(e.key==='Enter'&&e.target===input){e.preventDefault();clearTimeout(timer);if(timer){timer=null;search();return;}if(filtered[active])choose(filtered[active]);}
    });
    on(document,'keydown',e=>{if(e.defaultPrevented||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||dialog.open||document.querySelector('dialog[open]')||e.target.closest?.('input,textarea,select,[contenteditable="true"]'))return;
      if(e.key==='/'||($('overview').classList.contains('active')&&/^[\p{L}\p{N}]$/u.test(e.key))){e.preventDefault();open(e.key==='/'?'':e.key);}
    });
    on(dialog,'close',()=>{++sequence;controller?.abort();clearTimeout(timer);});
    $('watch-inst').classList.add('hidden');$('instrument-open').hidden=false;
    return {sync,open,matches,destroy(){events.abort();controller?.abort();clearTimeout(timer);}};
  }
  function createReports({api,page,toast,append,esc,onJobUpdate}) {
    const $=id=>document.getElementById(id),form=$('symbol-research-form'),input=$('research-symbol'),market=$('research-market'),suggestions=$('research-suggestions');
    const events=new AbortController(),on=(el,name,fn)=>el.addEventListener(name,fn,{signal:events.signal});
    const MAX_CONCURRENT=3;
    let job=null,selected='all',submitting=false,disposed=false,searchTimer,searchSeq=0,searchController,rows=[],active=-1,archive=[];
    const jobsById=new Map(),pollers=new Map();
    const labels={market_report:'技术面',fundamentals_report:'基本面',news_report:'新闻证据',sentiment_report:'市场情绪',memory_note:'决策记忆反思',research_bull_history:'多头观点',research_bear_history:'空头观点',investment_plan:'研究经理总结',trader_investment_plan:'交易员评估',risk_aggressive_history:'进取风险评估',risk_conservative_history:'保守风险评估',risk_neutral_history:'中性风险评估',final_trade_decision:'组合经理综合结论'};
    const presets={crypto:[['BTC-USDT','BTC'],['ETH-USDT','ETH'],['SOL-USDT','SOL'],['DOGE-USDT','DOGE'],['XRP-USDT','XRP']],us:[['NVDA','NVDA'],['AAPL','AAPL'],['TSLA','TSLA'],['QQQ','QQQ'],['MSFT','MSFT'],['SPY','SPY']],cn:[['600519.SS','贵州茅台'],['300750.SZ','宁德时代'],['002594.SZ','比亚迪'],['688981.SS','中芯国际'],['300059.SZ','东方财富'],['600036.SS','招商银行'],['601318.SS','中国平安'],['601398.SS','工商银行']],hk:[['0700.HK','腾讯控股'],['9988.HK','阿里巴巴'],['3690.HK','美团'],['1810.HK','小米集团'],['0981.HK','中芯国际HK'],['1211.HK','比亚迪股份']],commodity:[['XAUT-USDT','XAUT'],['GC=F','黄金期货'],['SI=F','白银期货'],['CL=F','WTI原油'],['BZ=F','布伦特原油']]};
    const isActive=j=>Boolean(j&&['queued','running'].includes(j.status));
    const activeJobs=()=>archive.filter(isActive);
    const running=()=>isActive(job);
    const runningFor=inst=>activeJobs().find(r=>r.inst===inst)||null;
    const getJob=id=>jobsById.get(id)||archive.find(r=>r.id===id)||null;
    const stateSnapshot=()=>({job,archive,activeJobs:activeJobs(),running:activeJobs().length>0,maxConcurrent:MAX_CONCURRENT,getJob,runningFor});
    const notify=()=>onJobUpdate?.(stateSnapshot());
    const date=t=>new Date(t*1000).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
    function tab(mode){document.querySelectorAll('[data-briefing-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.briefingMode===mode)));$('daily-workspace').classList.toggle('hidden',mode!=='daily');$('symbol-research-workspace').classList.toggle('hidden',mode!=='symbol');}
    document.querySelectorAll('[data-briefing-mode]').forEach(b=>on(b,'click',()=>tab(b.dataset.briefingMode)));
    function controls(){
      const act=activeJobs(),full=act.length>=MAX_CONCURRENT,busy=submitting||full;
      input.disabled=market.disabled=$('research-generate').disabled=!!busy;
      $('symbol-report-history').disabled=false;
      form.querySelectorAll('[data-preset]').forEach(b=>b.disabled=!!busy);
      $('research-generate').textContent=submitting?'正在创建任务…':full?`并行任务已满 (${act.length}/${MAX_CONCURRENT})…`:act.length?`开始生成专项研报（并行 ${act.length}/${MAX_CONCURRENT}） →`:'开始生成专项研报 →';
      form.setAttribute('aria-busy',String(!!submitting));
    }
    function error(message=''){$('research-form-error').textContent=message;$('research-form-error').hidden=!message;}
    function closeSuggestions(){++searchSeq;clearTimeout(searchTimer);searchController?.abort();suggestions.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');active=-1;}
    function choose(row){input.value=row.symbol;market.value=row.market;closeSuggestions();quickPicks();$('research-input-status').textContent=row.name?`${row.symbol} · ${row.name} · ${row.exchange}`:`已选择 ${row.symbol}`;error();input.focus();}
    function quickPicks(){const box=$('research-quick-picks');box.replaceChildren();for(const [symbol,name] of presets[market.value]){const b=document.createElement('button');b.type='button';b.dataset.preset=symbol;b.textContent=name;b.title=symbol;b.addEventListener('click',()=>choose({symbol,market:market.value}));box.append(b);}controls();}
    function highlight(){suggestions.querySelectorAll('[role=option]').forEach((b,i)=>{b.setAttribute('aria-selected',String(i===active));});if(active>=0)input.setAttribute('aria-activedescendant','research-option-'+active);else input.removeAttribute('aria-activedescendant');}
    async function search(){clearTimeout(searchTimer);const n=++searchSeq,q=input.value.trim(),m=market.value;searchController?.abort();searchController=new AbortController();if(!q){closeSuggestions();return;}rows=[];active=-1;suggestions.replaceChildren();suggestions.hidden=true;input.setAttribute('aria-expanded','false');$('research-input-status').textContent='正在查找匹配标的…';
      try{const result=await api('symbols?q='+encodeURIComponent(q)+'&market='+m,undefined,{signal:searchController.signal});if(n!==searchSeq||disposed||q!==input.value.trim()||m!==market.value)return;
        rows=[...new Map([...result.items,...localRows(q,m)].map(r=>[r.id,r])).values()].slice(0,8);for(const [i,row] of rows.entries()){const b=document.createElement('button');b.type='button';b.id='research-option-'+i;b.setAttribute('role','option');b.setAttribute('aria-selected','false');b.innerHTML=`<b>${esc(row.symbol)}</b><span>${esc(row.name)} · ${esc(row.exchange)}${row.kind==='SWAP'?' · 永续':''}</span>`;b.addEventListener('click',()=>choose(row));suggestions.append(b);}suggestions.hidden=!rows.length;input.setAttribute('aria-expanded',String(!!rows.length));$('research-input-status').textContent=rows.length?'选择具体标的，或直接输入完整代码后生成。':'未找到匹配，请检查市场与代码。';if(result.warnings?.length)$('research-input-status').textContent+=' '+result.warnings.join('；');
      }catch(e){if(e.name!=='AbortError'&&n===searchSeq)$('research-input-status').textContent='搜索暂不可用：'+e.message;}}
    on(input,'input',e=>{error();closeSuggestions();rows=[];if(!e.isComposing)searchTimer=setTimeout(search,300);});on(input,'compositionend',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(search,300);});
    on(market,'change',()=>{closeSuggestions();input.value='';rows=[];error();input.placeholder=market.value==='crypto'?'输入 BTC-USDT、比特币或拼音':market.value==='cn'?'输入 600519、300750、688981 或中文/拼音':market.value==='hk'?'输入 0700.HK、腾讯、阿里巴巴或拼音':market.value==='us'?'输入 NVDA、AAPL、英伟达或拼音':'输入 XAUT-USDT、GC=F 或黄金';quickPicks();$('research-input-status').textContent='输入代码、中文名称或拼音，也可以点击常用标的。';});
    on(input,'keydown',e=>{if(e.isComposing)return;if(e.key==='Escape'){e.preventDefault();closeSuggestions();}else if(!suggestions.hidden&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();active=Math.max(0,Math.min(rows.length-1,active+(e.key==='ArrowDown'?1:-1)));highlight();suggestions.children[active]?.scrollIntoView?.({block:'nearest'});}else if(e.key==='Enter'&&!suggestions.hidden&&active>=0){e.preventDefault();choose(rows[active]);}});
    on(document,'pointerdown',e=>{if(!e.target.closest('.research-input-wrap'))closeSuggestions();});
    function mergeRecord(existing,incoming){
      if(!existing)return incoming;
      const merged={...existing,...incoming};
      if((!incoming.reports||!Object.keys(incoming.reports).length)&&existing.reports&&Object.keys(existing.reports).length)merged.reports=existing.reports;
      if((!incoming.events||!incoming.events.length)&&existing.events&&existing.events.length)merged.events=existing.events;
      if((!incoming.evidence||!Object.keys(incoming.evidence).length)&&existing.evidence&&Object.keys(existing.evidence).length)merged.evidence=existing.evidence;
      return merged;
    }
    let lastArchiveSig='';
    function syncArchiveSelect(){
      const select=$('symbol-report-history'),value=job?.id||select.value;
      const sig=archive.map(r=>`${r.id}:${r.status}:${r.date||r.created}`).join('|');
      if(sig!==lastArchiveSig){
        lastArchiveSig=sig;
        select.innerHTML='<option value="">选择专项研报</option>'+archive.map(r=>`<option value="${esc(r.id)}">${esc(r.inst)} · ${esc(r.date||date(r.created))} · ${esc(({complete:'已完成',failed:'未完成',canceled:'已取消'})[r.status]||'生成中')}</option>`).join('');
      }
      if(archive.some(r=>r.id===value)&&select.value!==value)select.value=value;
    }
    function history(list){
      const combined=new Map(archive.map(r=>[r.id,r]));
      for(const r of (list||[]))combined.set(r.id,mergeRecord(jobsById.get(r.id)||combined.get(r.id),r));
      for(const [id,full] of jobsById.entries())combined.set(id,mergeRecord(combined.get(id),full));
      archive=[...combined.values()].sort((a,b)=>b.created-a.created);
      syncArchiveSelect();
      controls();
      for(const r of activeJobs())ensurePolling(r.id);
      notify();
    }
    function stopPolling(id){const t=pollers.get(id);if(t){clearTimeout(t);pollers.delete(id);}}
    function ensurePolling(id){
      if(!id||disposed||pollers.has(id))return;
      pollers.set(id,setTimeout(()=>pollJob(id),1800));
    }
    async function pollJob(id){
      pollers.delete(id);
      if(disposed)return;
      try{
        const j=await api('research?id='+encodeURIComponent(id));
        if(disposed)return;
        jobsById.set(j.id,j);
        const idx=archive.findIndex(r=>r.id===j.id);
        if(idx>=0)archive[idx]=j;else archive=[j,...archive].sort((a,b)=>b.created-a.created);
        syncArchiveSelect();
        controls();
        if(job?.id===j.id){render(j);}else{notify();}
        if(isActive(j))pollers.set(id,setTimeout(()=>pollJob(id),2000));
      }catch(e){
        if(disposed)return;
        if(job?.id===id)$('symbol-report-progress').textContent='更新暂时失败，正在重试：'+e.message;
        pollers.set(id,setTimeout(()=>pollJob(id),5000));
      }
    }
    function progress(j){const reports=j.reports||{},stage=j.stage||'',trail=[stage,...(j.events||[]).map(ev=>ev.stage||'')].join('\n'),names=['读取数据','分析师团队','多空辩论','交易员评估','风险评估','完成'];let index=0;
      if(/开始研究|market_report|fundamentals_report|news_report|sentiment_report/.test(trail)||Object.keys(reports).length)index=1;
      if(/research_|investment_plan/.test(trail)||reports.research_bull_history||reports.research_bear_history||reports.investment_plan)index=2;
      if(/trader_investment_plan/.test(trail)||reports.trader_investment_plan)index=3;
      if(/risk_|final_trade_decision/.test(trail)||Object.keys(reports).some(k=>k.startsWith('risk_')))index=4;
      if(j.status==='complete')index=5;
      $('research-progress-panel').hidden=false;$('research-steps').replaceChildren();for(const [i,name] of names.entries()){const el=document.createElement('li');el.className=i<index||j.status==='complete'?'done':i===index?(isActive(j)?'active':'halted'):'';if(i===index)el.setAttribute('aria-current','step');el.textContent=name;$('research-steps').append(el);}
      $('research-events').replaceChildren();for(const event of (j.events?.length?j.events:[{time:j.created,stage:j.stage}]).slice(-8)){const li=document.createElement('li');li.textContent=date(event.time)+' · '+(labels[event.stage]||event.stage);$('research-events').append(li);}
    }
    function reportCard(key,j,parent){const card=document.createElement('section');card.className='research-section-card';const title=document.createElement('h3');title.textContent=labels[key]||key;const body=document.createElement('div');card.append(title,body);append(body,j.reports[key]);parent.append(card);}
    function render(j){
      job=j;jobsById.set(j.id,j);
      const idx=archive.findIndex(r=>r.id===j.id);
      if(idx>=0)archive[idx]=j;else archive=[j,...archive].sort((a,b)=>b.created-a.created);
      const isRunning=isActive(j),keys=Object.keys(j.reports||{}).filter(k=>j.reports[k]);
      syncArchiveSelect();controls();progress(j);
      $('symbol-report-title').textContent=j.inst+' · 专项研报';$('symbol-report-status').textContent=({queued:'排队中',running:'生成中',complete:'已完成',failed:'未完成',canceled:'已取消'})[j.status]||j.status;
      $('symbol-report-meta').textContent=(j.descriptor?.exchange||'')+' · 1小时研究 · '+date(j.created)+' 北京时间';
      $('symbol-report-progress').textContent=j.error||(isRunning?'正在进行：':'')+(labels[j.stage]||j.stage);$('symbol-report-progress').className=j.error?'briefing-alert':'help';$('symbol-report-cancel').hidden=!isRunning;$('symbol-report-retry').hidden=isRunning||j.status==='complete';
      if($('symbol-report-export-md'))$('symbol-report-export-md').hidden=!keys.length;
      if($('symbol-report-print'))$('symbol-report-print').hidden=!keys.length;
      const rating=({Buy:'看多',Overweight:'偏多',Hold:'中性',Underweight:'偏空',Sell:'看空',REVIEW:'需复核'})[j.rating];$('symbol-report-conclusion').hidden=!rating;$('symbol-report-conclusion').textContent=rating?'研究评级：'+rating+' · 以报告的数据边界和失效条件为准':'';
      if(selected!=='all'&&!keys.includes(selected))selected='all';$('symbol-report-sections').innerHTML=(keys.length?['all',...keys]:[]).map(k=>`<button class="report-tab ${selected===k?'active':''}" data-section="${esc(k)}">${esc(k==='all'?'完整研报':labels[k]||k)}</button>`).join('');
      $('symbol-report-sections').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{selected=b.dataset.section;render(job);}));const body=$('symbol-report-body');body.replaceChildren();
      if(!keys.length){const p=document.createElement('p');p.className='research-empty';p.textContent=isRunning?'团队正在读取量价与外部数据，完成的章节会陆续显示。':j.status==='canceled'?'本次生成已取消，尚无完成的章节。':'尚无完成的章节，可修正设置后重试。';body.append(p);}
      else if(selected!=='all')reportCard(selected,j,body);else {let debate=false;for(const key of Object.keys(labels).filter(k=>keys.includes(k)).concat(keys.filter(k=>!labels[k]))){if(['research_bull_history','research_bear_history'].includes(key)){if(debate)continue;debate=true;const grid=document.createElement('div');grid.className='research-debate-grid';for(const k of ['research_bull_history','research_bear_history'])if(j.reports[k])reportCard(k,j,grid);body.append(grid);}else reportCard(key,j,body);}}
      const e=j.evidence||{};
      const evEl=$('symbol-report-evidence');
      if(evEl){
       evEl.replaceChildren();
       const parts=[];
       if(e.source)parts.push(`量价来源：${e.source} · ${e.bar} · ${e.rows} 根已收盘K线 · 最近 ${e.latest_bar} UTC。`+(e.corporate_fundamentals==='not_applicable'?'公司财报不适用于此标的。':'财务数据以实际取数为准。'));
       if(e.cn_rules)parts.push(`本土规则：${e.cn_rules.board} · ${e.cn_rules.settlement} · ${e.cn_rules.priceLimitLabel}`+(e.cn_extra_sources?.length?` · ${e.cn_extra_sources.join(' / ')}`:(e.cn_snapshot_source&&e.cn_snapshot_source!=='unavailable'?` · ${e.cn_snapshot_source}`:'')));
       if(e.limit_status?.applicable&&e.limit_status.state!=='normal')parts.push(`涨跌停状态：${e.limit_status.label}`);
       if(e.analysts?.length)parts.push('TradingAgents 分析师：'+e.analysts.join(' / ')+(e.memory_log_enabled?' + 共享 Memory Log':''));
       if(e.rag?.hits?.length)parts.push(`已注入 ${e.rag.hits.length} 条本地 RAG 证据（${e.rag.retrievalMode==='hybrid'?'Hybrid 向量+FTS5':'FTS5 关键词'}）`);
       evEl.append(document.createTextNode(parts.join(' ｜ ')));
       if(e.has_html_report&&j.id){
        const link=document.createElement('a');link.href='/api/research-html?id='+encodeURIComponent(j.id);link.target='_blank';link.rel='noopener noreferrer';link.className='source-pill';link.textContent='查看原版 TradingAgents HTML 报告 ↗';
        evEl.append(document.createTextNode(' '),link);
       }
      }
      notify();
    }
    async function select(id){
      if(!id)return null;
      selected='all';
      const cached=jobsById.get(id);
      if(cached)render(cached);
      const j=await api('research?id='+encodeURIComponent(id));
      if(disposed)return j;
      render(j);
      if(isActive(j))ensurePolling(j.id);
      return j;
    }
    async function analyze(row,opts={}){
      if(submitting)throw Error('正在创建专项研报任务，请稍候');
      if(activeJobs().length>=MAX_CONCURRENT)throw Error(`最多同时生成 ${MAX_CONCURRENT} 个标的的专项研报，请等待任一完成或取消`);
      submitting=true;error();closeSuggestions();controls();
      try{
        const j=await api('agents/research',{symbol:row.symbol,market:row.market});
        if(disposed)return j;
        selected='all';market.value=j.market||row.market;input.value=j.inst;quickPicks();
        render(j);
        if(!opts.stayOnChart){page('briefing');tab('symbol');}
        ensurePolling(j.id);
        return j;
      }finally{submitting=false;if(!disposed)controls();}
    }
    function exportMarkdown(target=job){
      if(!target||!target.reports)return;
      const order=Object.keys(labels).filter(k=>target.reports[k]).concat(Object.keys(target.reports).filter(k=>target.reports[k]&&!labels[k]));
      const lines=[`# ${target.inst} 专项投研报告`,'',`- 交易所 / 市场：${target.descriptor?.exchange||target.market||''}`,`- 生成时间：${date(target.created)} 北京时间`,target.rating?`- 研究评级：${target.rating}`:'',target.evidence?.cn_rules?`- 本土制度：${target.evidence.cn_rules.board} · ${target.evidence.cn_rules.settlement} · ${target.evidence.cn_rules.priceLimitLabel}`:'',''].filter(Boolean);
      for(const k of order){lines.push('',`## ${labels[k]||k}`,'',String(target.reports[k]),'');}
      const blob=new Blob([lines.join('\n')],{type:'text/markdown;charset=utf-8'});
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download=`Harbor_Report_${String(target.inst||'symbol').replace(/[^A-Za-z0-9._-]+/g,'_')}_${target.date||'latest'}.md`;
      a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      toast('已导出专项研报 Markdown 文件');
    }
    async function cancel(id=job?.id){
      if(!id)return;
      stopPolling(id);
      await api('research-cancel',{id});
      const j=await api('research?id='+encodeURIComponent(id));
      if(disposed)return;
      jobsById.set(j.id,j);
      const idx=archive.findIndex(r=>r.id===j.id);
      if(idx>=0)archive[idx]=j;
      syncArchiveSelect();controls();
      if(job?.id===j.id)render(j);else notify();
    }
    function openFullPage(id){if(id&&job?.id!==id)select(id).catch(()=>{});page('briefing');tab('symbol');}
    on(form,'submit',async e=>{e.preventDefault();if(submitting)return;if(!input.value.trim()){error('请输入标的代码或名称');input.focus();return;}try{await analyze({symbol:input.value.trim(),market:market.value});}catch(e){error(e.message);}});
    on($('symbol-report-history'),'change',()=>{if($('symbol-report-history').value)select($('symbol-report-history').value);});
    on($('symbol-report-cancel'),'click',async e=>{if(!job)return;const id=job.id;e.target.disabled=true;try{await cancel(id);}catch(e){toast(e.message,true);}finally{e.target.disabled=false;}});
    on($('symbol-report-retry'),'click',async e=>{e.target.disabled=true;try{if(job)await analyze(job.descriptor||{symbol:job.inst,market:job.market});}catch(e){error(e.message);}finally{$('symbol-report-retry').disabled=false;}});
    if($('symbol-report-export-md'))on($('symbol-report-export-md'),'click',()=>exportMarkdown(job));
    if($('symbol-report-print'))on($('symbol-report-print'),'click',()=>window.print());
    quickPicks();return {analyze,history,select,cancel,exportMarkdown,openFullPage,getState:stateSnapshot,labels,destroy(){disposed=true;for(const t of pollers.values())clearTimeout(t);pollers.clear();closeSuggestions();events.abort();}};
  }
  return {normalize,matches,localRows,createSearch,createReports};
})();
