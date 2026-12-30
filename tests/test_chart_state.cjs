const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function element() {
  const classes=new Set();
  return {innerHTML:'',textContent:'',value:'',style:{},clientWidth:1000,clientHeight:580,handlers:{},attributes:{},
    classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),toggle(k,on){if(on===undefined)on=!classes.has(k);on?classes.add(k):classes.delete(k);}},
    addEventListener(k,fn){this.handlers[k]=fn;},setAttribute(k,v){this.attributes[k]=v;},getAttribute(k){return this.attributes[k]??null;},
    append(){},focus(){},setPointerCapture(){},getBoundingClientRect(){return {left:0,top:0,width:this.clientWidth,height:this.clientHeight};},closest(){return null;}};
}
const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id);};
const svg=get('chart');svg.parentElement=element();
get('drawing-color').value='#ffcf66';get('drawing-width').value='3';get('chart-period').value='1H';
const toolButtons=['select','trend','ray','horizontal','vertical','fib','rect'].map(tool=>Object.assign(element(),{dataset:{tool}}));
const stored=new Map([['harbor.chart.indicators.v1',JSON.stringify({maPeriods:'invalid',emaPeriods:null,volume:true})]]);
const context={module:{exports:{}},window:{},document:{getElementById:get,createElement:element,querySelector:()=>get('market-panel'),querySelectorAll:q=>q==='[data-tool]'?toolButtons:[]},localStorage:{getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v)},ResizeObserver:class{observe(){}},crypto:{randomUUID:()=> 'test-shape-1'}};
vm.runInNewContext(fs.readFileSync(require.resolve('../static/chart.js'),'utf8'),context);
const chart=context.window.HarborChart;
const candles=Array.from({length:300},(_,i)=>({t:Date.UTC(2026,9,1)+i*3600000,open:100+i/10,high:102+i/10,low:98+i/10,close:101+i/10,volume:1000,confirmed:true}));
const market={instId:'BTC-USDT',period:'1H',environment:'live',candles};
chart.setData(market);
assert.ok(chart.matches('BTC-USDT','1H','live'));
assert.ok(!chart.matches('BTC-USDT','4H','live'));
assert.ok(!chart.matches('BTC-USDT','1H','demo'));
assert.ok(!svg.innerHTML.includes('NaN'));
assert.equal(get('ma-periods').value,'10,60,120,256','Malformed saved settings fall back safely');
// Add a real user drawing through the chart handler, refresh, then undo it.
toolButtons.find(b=>b.dataset.tool==='horizontal').onclick();
const pointer={clientX:400,clientY:180,target:svg,pointerId:1};
svg.handlers.pointerdown(pointer);
assert.equal(get('drawing-count').textContent,'1 个图形');
// Styling the next drawing must not silently change the previously selected one.
const drawingKey='harbor.drawings.v1:live:BTC-USDT:1H',beforeStyle=stored.get(drawingKey);
toolButtons.find(b=>b.dataset.tool==='trend').onclick();
get('drawing-color').value='#72b7ed';get('drawing-color').onchange();
get('drawing-width').value='2';get('drawing-width').onchange();
assert.equal(stored.get(drawingKey),beforeStyle,'New-tool style controls leave saved drawings untouched');
toolButtons.find(b=>b.dataset.tool==='select').onclick();
chart.setData({...market,candles:candles.slice(1).concat({...candles.at(-1),t:candles.at(-1).t+3600000})});
get('drawing-undo').onclick();
assert.equal(get('drawing-count').textContent,'0 个图形','Refresh preserves undo history');
// A period selection during pointer capture must restore the visible selection.
svg.handlers.pointerdown(pointer);
assert.equal(chart.editing(),true);
get('chart-period').value='4H';get('chart-period').onchange();
assert.equal(get('chart-period').value,'1H');
assert.equal(chart.period,'1H');
svg.handlers.pointerup();
assert.equal(chart.editing(),false);
// All three panes remain valid in a wide, short window.
for(const name of ['volume','rsi','macd'])get('ind-'+name).checked=true;
svg.clientWidth=1920;svg.clientHeight=360;
get('apply-indicators').onclick();
assert.equal(svg.style.minHeight,'512px');
assert.ok(!svg.innerHTML.includes('NaN'));
assert.ok(svg.innerHTML.includes('RSI 14')&&svg.innerHTML.includes('MACD 12/26/9'));
// Error feedback remains visible even when the compact layout hides the footer hint.
const notices=[];context.window.toast=(message,error)=>notices.push({message,error});
get('chart-hint').style.display='none';
const savedIndicators=stored.get('harbor.chart.indicators.v1');
get('ma-periods').value='1,invalid';get('apply-indicators').onclick();
assert.equal(notices.at(-1).error,true);
assert.match(notices.at(-1).message,/2–300/);
assert.equal(stored.get('harbor.chart.indicators.v1'),savedIndicators,'Invalid indicator input does not change saved settings');
get('ma-periods').value='10,60,120,256';
const saveItem=context.localStorage.setItem;
context.localStorage.setItem=()=>{throw Error('Storage blocked');};
svg.clientWidth=1000;svg.clientHeight=580;chart.resize();
toolButtons.find(b=>b.dataset.tool==='horizontal').onclick();svg.handlers.pointerdown(pointer);
assert.equal(get('drawing-count').textContent,'1 个图形','Storage failure keeps the unsaved drawing visible');
assert.equal(notices.at(-1).error,true);
assert.match(notices.at(-1).message,/画线未保存/);
get('apply-indicators').onclick();
assert.equal(notices.at(-1).message,'Storage blocked','Indicator storage errors also reach the visible toast');
context.localStorage.setItem=saveItem;get('drawing-undo').onclick();
assert.equal(get('drawing-count').textContent,'0 个图形');
// Chart startup remains safe before the later app script exposes toast().
delete context.window.toast;
get('ma-periods').value='1';get('apply-indicators').onclick();
assert.equal(get('toast').style.display,'block');
assert.equal(get('toast').className,'error');
assert.match(get('toast').textContent,/2–300/);
get('ma-periods').value='10,60,120,256';
console.log('Chart errors: hidden hint, validation, storage failure, and early-script fallback passed');
// The time-axis badge and OHLC header refer to the same candle, including future slots.
chart.setData({...market,instId:'TIME-USDT'});get('chart-reset').onclick();
const math=context.module.exports,geometry=math.layout(1000,580,3);
function hoverAt(index,start){svg.handlers.pointermove({...pointer,clientX:math.indexX(index,start,80,geometry)});}
hoverAt(250,220);
let badge=svg.innerHTML.match(/class="chart-crosshair-time"[\s\S]*?<\/g>/)[0];
assert.ok(badge.includes('2026-10-11 18:00 UTC+8'),'Historical badge uses the selected candle opening time');
get('chart-right').onclick();hoverAt(310,252);
badge=svg.innerHTML.match(/class="chart-crosshair-time"[\s\S]*?<\/g>/)[0];
assert.ok(badge.includes('2026-10-14 06:00 UTC+8'),'Future badge advances by the active candle interval');
svg.handlers.pointerleave();assert.ok(!svg.innerHTML.includes('chart-crosshair-time'),'Badge clears with the crosshair');
// Hidden-page refresh must leave the last valid geometry untouched.
const viewBox=svg.attributes.viewBox;svg.clientWidth=0;svg.clientHeight=0;
chart.setData(market);assert.equal(svg.attributes.viewBox,viewBox);
chart.clear('等待行情');
assert.equal(chart.hasData(),false);assert.equal(chart.matches('BTC-USDT','1H','live'),false);
console.log('Chart state: context, refresh undo, drag selection, responsive panes, hidden rendering passed');
// Fast quotes must not invent candles or reset the user's viewing range.
chart.setData({...market,instId:'QUOTE-USDT',ticker:{last:130,ts:1000}});
get('chart-zoom-in').onclick();
const beforeTicks=svg.innerHTML.match(/class="chart-time[^>]*>[\s\S]*?<\/text>/g);
assert.equal(chart.updateTicker({last:131,ts:2000}),true);
assert.equal(chart.updateTicker({last:120,ts:1500}),false,'Out-of-order quote ignored');
assert.equal(chart.updateTicker({last:-1,ts:3000}),false);
const merged=chart.setData({...market,instId:'QUOTE-USDT',ticker:{last:129,ts:1800}});
assert.equal(merged.ticker.last,131,'Slower candle request cannot rewind newer quote');
assert.equal(merged.candles.at(-1).close,candles.at(-1).close,'Quote update does not fabricate OHLC');
assert.deepEqual(svg.innerHTML.match(/class="chart-time[^>]*>[\s\S]*?<\/text>/g),beforeTicks);
const other=chart.setData({...market,instId:'OTHER-USDT',ticker:{last:100,ts:500}});
assert.equal(other.ticker.last,100,'New asset never inherits old quote');
// Live OHLCV candle stream updates tail candle or appends new bar without breaking viewport/validation.
const latestBar=candles.at(-1);
assert.equal(chart.updateLiveCandle({t:latestBar.t,open:latestBar.open,high:latestBar.high+2,low:latestBar.low,close:latestBar.close+1,volume:1500,confirmed:false}),true);
assert.equal(chart.updateLiveCandle({t:latestBar.t+3600000,open:131,high:135,low:130,close:134,volume:800,confirmed:false}),true);
assert.equal(chart.updateLiveCandle({t:latestBar.t+3600000,open:131,high:120,low:130,close:134,volume:800,confirmed:false}),false,'Invalid high < open rejected');
console.log('Fast quote freshness, unchanged OHLC, viewport preservation, live candle stream and symbol isolation passed');
