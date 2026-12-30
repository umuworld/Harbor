const assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const dom=new JSDOM(fs.readFileSync(require.resolve('../static/index.html'),'utf8'),{url:'http://localhost',runScripts:'outside-only'}),w=dom.window,d=w.document;
w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
w.eval(fs.readFileSync(require.resolve('../static/symbol-catalog.js'),'utf8')+'\n'+fs.readFileSync(require.resolve('../static/symbol-search.js'),'utf8')+'\nwindow.HS=HarborSymbols');
let picks=[],release;const pendingPick=new Promise(r=>release=r);
const search=w.HS.createSearch({api:async()=>{throw Error('旧服务 404')},pick:async r=>{picks.push(r);await pendingPick},analyze:async()=>{},current:()=>null,context:()=>'',toast:()=>{},esc:String});
const tick=()=>new Promise(r=>setTimeout(r,10));
(async()=>{
 for(const market of ['crypto','us','cn','commodity'])assert(w.HS.localRows('',market).length>=4);
 assert.equal(w.HS.localRows('ywd','us')[0].symbol,'NVDA');assert.equal(w.HS.localRows('贵州茅台','cn')[0].symbol,'600519.SS');assert.equal(w.HS.localRows('600519','cn')[0].symbol,'600519.SS');
 search.open();assert(d.querySelectorAll('.symbol-row').length>0,'Popular rows paint before remote response');await tick();assert.match(d.getElementById('instrument-scope').textContent,/仍可选择/);
 d.querySelector('[data-symbol-market="us"]').click();await tick();assert(d.querySelector('[data-symbol-id="us:NVDA"]'));
 const input=d.getElementById('instrument-search');input.value='ywd';input.dispatchEvent(new w.Event('input'));assert.equal(d.querySelectorAll('.symbol-row').length,1);
 d.querySelector('.instrument-result').click();assert(!d.getElementById('instrument-dialog').open,'Selection closes before slow chart request');assert.equal(picks[0].symbol,'NVDA');release();await tick();
 search.open();await tick();d.querySelector('.instrument-star').click();d.getElementById('instrument-favorites').click();await tick();input.value='zzzz';input.dispatchEvent(new w.Event('input'));assert.equal(d.querySelectorAll('.symbol-row').length,0,'Favorite search cannot show unrelated offline rows');
 search.destroy();w.close();console.log('Offline symbol fallback: popular lists, names/pinyin/codes, failed API, favorite filtering and immediate close passed');
})().catch(e=>{console.error(e);w.close();process.exitCode=1});
