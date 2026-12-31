/* Harbor research reader. markdown-it is bundled locally; raw HTML stays disabled. */
(function (root) {
  'use strict';
  const md = root.markdownit({html:false, linkify:true, breaks:true, typographer:false});
  const originalValidate = md.validateLink;
  md.validateLink = url => {try {const u=new URL(url);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password&&originalValidate(url);}catch{return false;}};
  // Models occasionally pad ** ... ** or put Chinese punctuation against it.
  // Parse this inline syntax, never rewrite code blocks or inject model HTML.
  md.inline.ruler.before('emphasis','report_strong', (state,silent) => {
    const start=state.pos;
    if(state.src.slice(start,start+2)!=='**')return false;
    const end=state.src.indexOf('**',start+2);
    if(end<0)return false;
    const content=state.src.slice(start+2,end).trim();
    if(!content || content.includes('\n\n'))return false;
    if(!silent){state.push('strong_open','strong',1);md.inline.parse(content,md,state.env,state.tokens);state.push('strong_close','strong',-1);}
    state.pos=end+2;return true;
  });
  // Images from model output must not cause remote requests.
  md.renderer.rules.image=(tokens,index)=>md.utils.escapeHtml(tokens[index].content||'图片');
  const media={'finance.yahoo.com':'Yahoo Finance','www.investing.com':'Investing.com','investing.com':'Investing.com','www.reuters.com':'Reuters','reuters.com':'Reuters','www.bloomberg.com':'Bloomberg','polymarket.com':'Polymarket'};
  function sourceLink(url,label){
    try{const u=new URL(url);if(!md.validateLink(url))return null;
      const a=document.createElement('a');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';a.className='source-pill';
      a.title=(label && !/^https?:/.test(label)?label+' · ':'')+u.href;
      const host=media[u.hostname]||u.hostname.replace(/^www\./,'');
      const name=String(label||'').trim();
      const useful=name && !/https?:\/\/|^www\.|^(来源|原文|链接|点击这里|媒体|source|link)$/i.test(name) && name.length<=100;
      const publisher=useful?name:host;
      const via=u.hostname==='finance.yahoo.com' && publisher!=='Yahoo Finance'?' · 经 Yahoo':u.hostname==='news.google.com' && publisher!=='news.google.com'?' · 经 Google News':'';
      a.textContent=publisher+via+' ↗';return a;
    }catch{return null;}
  }
  function decorate(container){
    container.querySelectorAll('a').forEach(a=>{const link=sourceLink(a.getAttribute('href'),a.textContent);if(link)a.replaceWith(link);else a.replaceWith(document.createTextNode(a.textContent));});
    container.querySelectorAll('table').forEach(table=>{
      const wrap=document.createElement('div');wrap.className='report-table-scroll';wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','报告数据表，可横向滚动');
      table.replaceWith(wrap);wrap.append(table);
      const rows=[...table.querySelectorAll('tbody tr')];
      const headers=[...table.querySelectorAll('thead th')];
      headers.forEach((header,index)=>{
        const cells=rows.map(row=>row.children[index]).filter(Boolean);
        const numeric=cells.length && cells.filter(c=>/^[+\-−—$¥￥\d.,%\s()（）MKBT万亿百万千元美金pp]+$/i.test(c.textContent.trim())).length/cells.length>=0.6;
        if(numeric){header.classList.add('numeric');cells.forEach(c=>c.classList.add('numeric'));}
      });
    });
    container.querySelectorAll('blockquote').forEach(q=>{q.classList.add('report-callout');if(/警示|警告|⚠|口径/.test(q.textContent))q.classList.add('warning');});
    const internalTerms = [
      [/\bget_verified_market_snapshot\b/g, '行情验证快照'],
      [/\bget_stock_data\b/g, 'K 线行情数据'],
      [/\bget_indicators\b/g, '技术指标数据'],
      [/\bget_fundamentals\b/g, '基本面财报数据'],
      [/\bget_balance_sheet\b/g, '资产负债表'],
      [/\bget_cashflow\b/g, '现金流量表'],
      [/\bget_income_statement\b/g, '利润表'],
      [/\bget_insider_transactions\b/g, '内部人交易数据'],
      [/\bget_global_news\b/g, '全球财经新闻'],
      [/\bget_news\b/g, '个股财经新闻'],
      [/\bget_macro_indicators\b/g, '宏观指标数据'],
      [/\bget_prediction_markets\b/g, '预测市场数据'],
      [/\bDATA_UNAVAILABLE\b/g, '暂无数据'],
      [/Latest trading row used:\s*/gi, '最新有效交易记录：'],
      [/\bOpenAIInvalidRequestError\b/g, '接口请求校验失败'],
      [/\bOpenAIAuthenticationError\b/g, '密钥验证失败'],
      [/\bOpenAIRateLimitError\b/g, '接口触发限流'],
      [/\bOpenAIConnectionError\b/g, '网络连接中断'],
      [/\bOpenAITimeoutError\b/g, '请求超时'],
    ];
    const cleanWalker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    while (cleanWalker.nextNode()) {
      const node = cleanWalker.currentNode;
      if (node.parentElement && node.parentElement.closest('a,pre')) continue;
      let t = node.textContent;
      if (!/[A-Za-z]/.test(t)) continue;
      let next = t;
      for (const [rx, repl] of internalTerms) next = next.replace(rx, repl);
      if (next !== t) node.textContent = next;
    }
    const walker=document.createTreeWalker(container,NodeFilter.SHOW_TEXT);const nodes=[];
    while(walker.nextNode())if(!walker.currentNode.parentElement.closest('a,code,pre,h1,h2,h3,h4'))nodes.push(walker.currentNode);
    const pattern=/✅|⚠️?|❌|缺失|标题级/g;
    for(const node of nodes){const text=node.textContent;let offset=0;const frag=document.createDocumentFragment();
      for(const match of text.matchAll(pattern)){
        // Do not turn “不缺失” / “缺失率” into a positive assertion of missing data.
        if(match[0]==='缺失' && /[不无未]/.test(text[match.index-1]||' '))continue;
        frag.append(document.createTextNode(text.slice(offset,match.index)));
        const badge=document.createElement('span');const value=match[0];badge.className='report-badge '+(value==='✅'?'ok':value==='❌'||value==='缺失'?'missing':'warning');
        badge.textContent=value;
        frag.append(badge);offset=match.index+value.length;
      }
      if(offset){frag.append(document.createTextNode(text.slice(offset)));node.replaceWith(frag);}
    }
  }
  function render(container,markdown){
    const doc=document.createElement('div');doc.innerHTML=md.render(String(markdown||''));
    decorate(doc);container.replaceChildren();let card=null;
    [...doc.childNodes].forEach(node=>{
      if(!card || node.nodeName==='H2'){
        card=document.createElement('section');card.className='report-card'+(node.nodeName==='H2'?'':' report-intro');container.append(card);
      }
      card.append(node);
    });
  }
  function errorSummary(job){
    const count=Object.keys(job.reports||{}).length,total=job.topics?.length||6;
    const connection=/ConnectionError|TimeoutError|连接|超时/.test(job.error||'');
    return {title:count?'部分资讯已完成':'本次资讯未完成',
      detail:(connection?'模型服务连接中断或超时。':'生成过程遇到错误。')+`已完成 ${count} / ${total} 个板块，已生成内容仍可阅读。`,
      diagnostic:connection?'请检查网络或代理后重试。此错误不能单独判断为密钥错误或额度不足。':job.error||'请稍后重试。'};
  }
  root.HarborReport={render,sourceLink,errorSummary,markdown:md};
})(globalThis);
