const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../static/app-main.js'),'utf8');
const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,{value:'',disabled:false,textContent:'',classList:{add(){},remove(){}}});return nodes.get(id)};
get('watch-inst').value='BTC-USDT';
const pending=[],drawn=[],cleared=[],cached={instId:'BTC-USDT',period:'1H',environment:'live',candles:[{t:1}]};
const ctx={currentSymbol:null,$:get,state:{connected:false},AbortController,setTimeout,clearTimeout,Date,marketRequests:new Map(),marketContext:()=>get('watch-inst').value,HarborChart:{period:'1H',matches:()=>false,cachedData:inst=>inst==='BTC-USDT'?cached:null,clear:message=>cleared.push(message),editing:()=>false},drawMarket:m=>drawn.push(m),toast:()=>{},api:path=>new Promise((resolve,reject)=>pending.push({path,resolve,reject}))};
vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('let marketSequence='),source.indexOf('HarborChart.onPeriod=loadMarket;')),ctx);
(async()=>{
 const one=ctx.loadMarket();assert.equal(drawn[0],cached);assert.equal(cleared.length,0);
 get('watch-inst').value='ETH-USDT';const two=ctx.loadMarket();assert.equal(pending.length,2);
 pending[0].resolve({...cached,version:'stale'});await one;assert.equal(drawn.length,1,'Late old symbol response cannot replace current chart');
 pending[1].resolve({...cached,instId:'ETH-USDT'});await two;assert.equal(drawn.at(-1).instId,'ETH-USDT');
 ctx.currentSymbol={symbol:'NVDA',market:'us',kind:''};get('watch-inst').value='NVDA';const stock=ctx.loadMarket();assert.match(pending[2].path,/market\/kline\?symbol=NVDA&market=us&timeframe=1h/);
 pending[2].resolve({...cached,instId:'NVDA',environment:'public'});await stock;assert.equal(drawn.at(-1).instId,'NVDA');
 const fail=ctx.loadMarket();pending[3].resolve({...cached,instId:'BTC-USDT'});await fail;assert.equal(drawn.at(-1).instId,'NVDA','Mismatched provider identity rejected');assert.match(cleared.at(-1),/不一致/);
 ctx.currentSymbol=null;get('watch-inst').value='BTC-USDT';const offline=ctx.loadMarket();pending[4].reject(Error('network'));await offline;assert.match(get('quote-time').textContent,/保留同一标的/);assert.equal(ctx.marketRequests.size,0);
 const legacy=ctx.loadMarket();pending[5].reject(Object.assign(Error('404'),{status:404}));await new Promise(r=>setTimeout(r,0));assert.match(pending[6].path,/^market\?inst=BTC-USDT/);pending[6].resolve(cached);await legacy;
 console.log('Market loading: cache paint, stale/incorrect identity rejection, multi-market request, legacy fallback and errors passed');
})().catch(e=>{console.error(e);process.exitCode=1});
