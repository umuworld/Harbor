'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../static/chart.js'),'utf8');
const HOUR=3600000,BASE=Date.UTC(2026,0,1);
const candles=(from,to)=>Array.from({length:to-from},(_,n)=>{const i=from+n;return {t:BASE+i*HOUR,open:100+i*.01,high:102+i*.01,low:98+i*.01,close:101+i*.01,volume:1000+i,confirmed:true};});
const market=(from=300,to=600,extra={})=>({instId:'BTC-USDT',period:'1H',environment:'live',candles:candles(from,to),...extra});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function harness(initial=market()) {
  function element(){const classes=new Set();return {innerHTML:'',textContent:'',value:'',style:{},clientWidth:1000,clientHeight:580,handlers:{},attributes:{},disabled:false,
    classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),toggle(k,on){if(on===undefined)on=!classes.has(k);on?classes.add(k):classes.delete(k);}},
    addEventListener(k,fn){this.handlers[k]=fn;},setAttribute(k,v){this.attributes[k]=v;},getAttribute(k){return this.attributes[k]??null;},append(){},focus(){},setPointerCapture(){},
    getBoundingClientRect(){return {left:0,top:0,width:this.clientWidth,height:this.clientHeight};},closest(){return null;}};}
  const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id);};
  const svg=get('chart');svg.parentElement=element();get('drawing-color').value='#ffcf66';get('drawing-width').value='3';get('chart-period').value=initial.period;
  const buttons=['select','trend','ray','horizontal','vertical','fib','rect'].map(tool=>Object.assign(element(),{dataset:{tool}}));
  const storage=new Map(),notices=[];let id=0,now=1000;
  class Clock extends Date {static now(){return now;}}
  const context={Date:Clock,module:{exports:{}},window:{toast:(message,error)=>notices.push({message,error})},document:{getElementById:get,createElement:element,querySelector:()=>get('market-panel'),querySelectorAll:q=>q==='[data-tool]'?buttons:[]},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},ResizeObserver:class{observe(){}},crypto:{randomUUID:()=> 'shape-'+(++id)}};
  vm.runInNewContext(source,context);const chart=context.window.HarborChart;chart.setData(initial);
  const calls=[],pending=[];chart.onHistory=query=>{const job=deferred();calls.push(query);pending.push(job);return job.promise;};
  const pointer=(x=400,y=180,target=svg)=>({clientX:x,clientY:y,target,pointerId:1});
  function loaded(){return Number(get('chart-caption').textContent.match(/已加载 (\d+) 根/)[1]);}
  function hitTime(edge){
    const body=svg.innerHTML.split('<g clip-path="url(#price-clip)">')[1].split('</g>')[0];
    const rects=[...body.matchAll(/<rect x="([\d.e+-]+)" y="[\d.e+-]+" width="([\d.e+-]+)"/g)];
    const r=edge==='first'?rects[0]:rects.at(-1);assert.ok(r,'Rendered candles are present');
    svg.handlers.pointermove(pointer(Number(r[1])+Number(r[2])/2,70));
    const label=svg.innerHTML.match(/(\d{4}-\d{2}-\d{2} \d{2}:\d{2}) UTC/);assert.ok(label,'Hover exposes visible candle time');return label[1];
  }
  function leftToRequest(){const before=calls.length;let result;for(let i=0;i<40&&calls.length===before;i++)result=get('chart-left').onclick();assert.equal(calls.length,before+1,'Left edge should request exactly one page');return result;}
  function reply(index,rows,hasMore=true,extra={}){const q=calls[index];pending[index].resolve({instId:q.instId,period:q.period,environment:q.environment,candles:rows,hasMore,...extra});}
  return {chart,get,svg,buttons,storage,calls,pending,notices,pointer,loaded,hitTime,leftToRequest,reply,advance(ms=1000){now+=ms;}};
}
async function tick(){await Promise.resolve();await Promise.resolve();}
async function run(){
  // Fibonacci bands, level lines, and hit targets stop at the drawn endpoint.
  for(const [a,b] of [[300,500],[500,300]]){
    const h=harness();h.buttons.find(x=>x.dataset.tool==='fib').onclick();
    h.svg.handlers.pointerdown(h.pointer(a,100));h.svg.handlers.pointermove(h.pointer(b,300));
    function checkBounds(){
      const fills=[...h.svg.innerHTML.matchAll(/<rect x="([\d.e+-]+)" y="[\d.e+-]+" width="([\d.e+-]+)"[^>]*fill-opacity=".045"/g)];
      assert.equal(fills.length,8);
      for(const r of fills){assert.ok(Math.abs(Number(r[1])-300)<.01);assert.ok(Math.abs(Number(r[2])-200)<.01,'Band stops at endpoint');}
      const hits=[...h.svg.innerHTML.matchAll(/<line x1="([\d.e+-]+)"[^>]*x2="([\d.e+-]+)"[^>]*stroke="transparent" stroke-width="10"/g)];
      assert.equal(hits.length,9);
      for(const r of hits){assert.ok(Math.abs(Number(r[1])-300)<.01);assert.ok(Math.abs(Number(r[2])-500)<.01,'Selection target stops with line');}
    }
    checkBounds();h.svg.handlers.pointerdown(h.pointer(b,300));checkBounds();
    h.chart.setData(market());checkBounds();
    h.svg.handlers.pointerdown(h.pointer(700,200));h.svg.handlers.pointerup();
    assert.ok(!h.svg.innerHTML.includes('data-handle='),'Outside the bounded region does not select');
    h.svg.handlers.pointermove(h.pointer(400,190));
    h.svg.handlers.pointerdown(h.pointer(400,190));h.svg.handlers.pointerup();
    assert.ok(h.svg.innerHTML.includes('data-handle='),'Clicking a band selects even when the target is a candle or crosshair');
    h.get('drawing-delete').onclick();assert.equal(h.get('drawing-count').textContent,'0 个图形','Toolbar deletes selected region');
    h.get('drawing-undo').onclick();assert.equal(h.get('drawing-count').textContent,'1 个图形');
    h.get('drawing-hide').onclick();h.svg.handlers.pointerdown(h.pointer(400,190));h.svg.handlers.pointerup();h.get('drawing-delete').onclick();
    assert.equal(h.get('drawing-count').textContent,'1 个图形','Hidden regions cannot be selected accidentally');h.get('drawing-hide').onclick();
    const original=JSON.parse(h.storage.get('harbor.drawings.v1:live:BTC-USDT:1H'))[0];
    h.svg.handlers.pointerdown(h.pointer(400,190));h.svg.handlers.pointermove(h.pointer(420,200));h.svg.handlers.pointerup();
    const moved=JSON.parse(h.storage.get('harbor.drawings.v1:live:BTC-USDT:1H'))[0];
    assert.ok(moved.points[0].t!==original.points[0].t,'Region drag moves its anchors');
    h.svg.handlers.keydown({key:'Delete',preventDefault(){}});assert.equal(h.get('drawing-count').textContent,'0 个图形','Keyboard deletes selected region');
  }
  {
    const h=harness();const loading=h.leftToRequest();
    assert.equal(h.calls[0].before,BASE+300*HOUR);assert.equal(h.get('chart-left').disabled,true);assert.match(h.get('chart-history-status').textContent,/正在加载/);
    const oldFirst=h.hitTime('first');h.reply(0,candles(0,300));await loading;
    assert.equal(h.loaded(),600);assert.ok(h.hitTime('first')<oldFirst,'Newly fetched older candles become visible immediately');
    const beforeRefresh=h.hitTime('last');const live=market(301,601);live.candles[0]={...live.candles[0],close:120,high:122};h.chart.setData(live);
    assert.equal(h.loaded(),601,'Live rolling page retains all earlier loaded history');assert.equal(h.hitTime('last'),beforeRefresh,'Live refresh does not move a historical viewport');
    const second=h.leftToRequest();assert.equal(h.calls[1].before,BASE,'Next request advances the cursor');h.reply(1,candles(-300,0),false);await second;assert.equal(h.loaded(),901,'History exceeds the old 300 candle limit');
    assert.match(h.get('chart-history-status').textContent,/最早可用/);
  }
  {
    const h=harness();const loading=h.leftToRequest();const row=candles(299,300)[0];h.reply(0,[row,row,{...row,close:104,high:105}],true);await loading;
    assert.equal(h.loaded(),301,'Duplicate timestamps inside a page merge once');
    const duplicate=h.leftToRequest();h.reply(1,[row],true);await duplicate;assert.equal(h.loaded(),301);assert.match(h.get('chart-history-status').textContent,/最早可用/);
    for(let i=0;i<15;i++){h.get('chart-left').onclick();h.svg.handlers.wheel({deltaY:1,preventDefault(){}});}
    assert.equal(h.calls.length,2,'A non-progressing page stops further requests');
    const empty=harness();const job=empty.leftToRequest();empty.reply(0,[],true);await job;assert.match(empty.get('chart-history-status').textContent,/最早可用/);
  }
  {
    const h=harness();const loading=h.leftToRequest();for(let i=0;i<30;i++){h.get('chart-left').onclick();h.get('chart-zoom-out').onclick();}
    assert.equal(h.calls.length,1,'Only one page can be in flight');h.reply(0,candles(0,300));await loading;assert.equal(h.calls.length,1,'Completing a page does not recursively fetch more');
    h.get('chart-zoom-out').onclick();assert.equal(h.calls.length,1,'Automatic boundary requests have a short cooldown');
  }
  {
    const h=harness();const loading=h.leftToRequest();h.pending[0].reject(Error('网络不可用'));await loading;
    assert.match(h.get('chart-history-status').textContent,/加载失败/);assert.equal(h.get('chart-left').textContent,'重试更早');
    for(let i=0;i<20;i++){h.advance();h.get('chart-zoom-out').onclick();}assert.equal(h.calls.length,1,'Wheel/zoom cannot repeatedly retry a failed page');
    const retry=h.get('chart-left').onclick();assert.equal(h.calls.length,2);h.reply(1,candles(0,300));await retry;assert.equal(h.loaded(),600);assert.doesNotMatch(h.get('chart-history-status').textContent,/加载失败/);
  }
  {
    for(const change of [{instId:'ETH-USDT'},{period:'4H'},{environment:'demo'}]){
      const h=harness();const old=h.leftToRequest();h.chart.setData(market(900,1200,change));const next=h.leftToRequest();
      h.reply(0,candles(0,300));await old;assert.equal(h.loaded(),300,'A stale response cannot contaminate another chart context');assert.match(h.get('chart-history-status').textContent,/正在加载/,'Old completion cannot end the new request');
      h.reply(1,candles(600,900));await next;assert.equal(h.loaded(),600);assert.equal(h.chart.matches(change.instId||'BTC-USDT',change.period||'1H',change.environment||'live'),true);
    }
    const h=harness();const old=h.leftToRequest();h.chart.clear('切换中');h.chart.setData(market());h.reply(0,candles(0,300));await old;assert.equal(h.loaded(),300,'Even A→clear→A invalidates the old generation');
  }
  {
    const h=harness();const loading=h.leftToRequest();h.get('chart-reset').onclick();const last=h.hitTime('last');h.reply(0,candles(0,300));await loading;
    assert.equal(h.hitTime('last'),last,'Returning to latest while fetching is not overridden by the old left intent');assert.equal(h.loaded(),600);
  }
  {
    const h=harness();const loading=h.leftToRequest();h.buttons.find(b=>b.dataset.tool==='trend').onclick();h.svg.handlers.pointerdown(h.pointer(200,150));
    h.reply(0,candles(0,300));await loading;assert.equal(h.loaded(),300,'Page application waits for the unfinished drawing');assert.match(h.get('chart-history-status').textContent,/完成画线/);
    h.svg.handlers.pointerdown(h.pointer(600,220));assert.equal(h.loaded(),600,'Completing the drawing applies the waiting history');
    const key='harbor.drawings.v1:live:BTC-USDT:1H',saved=h.storage.get(key);assert.equal(JSON.parse(saved).length,1);
    const expectedFirst=BASE+(300+(200-12)*80/896-.5)*HOUR;
    assert.ok(Math.abs(JSON.parse(saved)[0].points[0].t-expectedFirst)<1,'The first endpoint retains its pre-pagination time coordinate');
    h.chart.setData(market(301,601));assert.equal(h.storage.get(key),saved,'Historical merge and refresh leave saved timestamp/price anchors unchanged');
    h.get('drawing-undo').onclick();assert.equal(JSON.parse(h.storage.get(key)).length,0,'Drawing undo survives history and live updates');
  }
  {
    const h=harness();const loading=h.leftToRequest();h.buttons.find(b=>b.dataset.tool==='horizontal').onclick();h.svg.handlers.pointerdown(h.pointer());
    const key='harbor.drawings.v1:live:BTC-USDT:1H',saved=JSON.parse(h.storage.get(key))[0];
    const target={closest:()=>({dataset:{shape:saved.id}}),getAttribute:()=> '0'};h.svg.handlers.pointerdown(h.pointer(400,180,target));
    h.reply(0,candles(0,300));await loading;assert.equal(h.loaded(),300,'Existing shape drag also defers history');
    h.svg.handlers.pointermove(h.pointer(420,190,target));h.svg.handlers.pointerup();assert.equal(h.loaded(),600);assert.equal(h.chart.editing(),false);
  }
  {
    const h=harness();for(let i=0;i<6;i++)h.get('chart-left').onclick();assert.equal(h.calls.length,0);
    h.svg.handlers.pointerdown(h.pointer(50,180));h.svg.handlers.pointermove(h.pointer(890,180));assert.equal(h.calls.length,0,'Dragging to the left boundary waits for release');
    const loading=h.svg.handlers.pointerup();assert.equal(h.calls.length,1);h.reply(0,candles(0,300));await loading;assert.equal(h.loaded(),600);
    const z=harness(market(520,600));const first=z.hitTime('first');const zoom=z.get('chart-zoom-out').onclick();assert.equal(z.calls.length,1);z.reply(0,candles(220,520));await zoom;
    assert.ok(z.hitTime('first')<first,'Zooming out at the loaded edge reveals fetched history');assert.equal(z.loaded(),380);
  }
  {
    const h=harness();const loading=h.leftToRequest();h.reply(0,candles(0,300),true,{instId:'ETH-USDT'});await loading;
    assert.equal(h.loaded(),300);assert.match(h.get('chart-history-status').textContent,/不一致/,'Malformed context is surfaced without mixing data');
  }
  {
    const contiguous=harness();contiguous.chart.setData(market(600,900));assert.equal(contiguous.loaded(),600,'An exactly adjacent fresh page preserves prior data');assert.doesNotMatch(contiguous.get('chart-history-status').textContent,/缓存已过期/);
    const h=harness();h.buttons.find(b=>b.dataset.tool==='vertical').onclick();h.svg.handlers.pointerdown(h.pointer());
    const key='harbor.drawings.v1:live:BTC-USDT:1H',saved=h.storage.get(key),loading=h.leftToRequest();
    h.chart.setData(market(601,901));assert.equal(h.loaded(),300,'A gap between old and fresh windows resets the candle cache');
    assert.match(h.get('chart-history-status').textContent,/缓存已过期/);assert.match(h.notices.at(-1).message,/缓存已过期/);
    assert.equal(h.storage.get(key),saved,'Cache expiration keeps drawing anchors');
    h.reply(0,candles(0,300));await loading;assert.equal(h.loaded(),300,'The expired cache generation rejects a late historical response');
    h.get('drawing-undo').onclick();assert.equal(JSON.parse(h.storage.get(key)).length,0,'Cache expiration also keeps drawing undo history');
    const newPage=h.leftToRequest();assert.equal(h.calls[1].before,BASE+601*HOUR);h.reply(1,candles(301,601));await newPage;assert.equal(h.loaded(),600,'History can be reloaded from the new cache boundary');
    const monthBars=(start,length)=>Array.from({length},(_,i)=>({...candles(0,1)[0],t:Date.UTC(2026,start+i,1)}));
    const initial=market(0,12,{period:'1Mutc',candles:monthBars(0,12)});
    const monthly=harness(initial);monthly.chart.setData({...initial,candles:monthBars(12,12)});assert.equal(monthly.loaded(),24,'December to January is contiguous by UTC calendar');
    const gap=harness(initial);gap.chart.setData({...initial,candles:monthBars(13,12)});assert.equal(gap.loaded(),12);assert.match(gap.get('chart-history-status').textContent,/缓存已过期/,'A missing January is not treated as continuous monthly data');
  }
  {
    const h=harness(),key='harbor.drawings.v1:live:BTC-USDT:1H';
    const priceBody=()=>h.svg.innerHTML.split('<g clip-path="url(#price-clip)">')[1].split('</g>')[0];
    const bodies=()=>[...priceBody().matchAll(/<rect x="([\d.e+-]+)" y="[\d.e+-]+" width="([\d.e+-]+)"/g)];
    const rightmost=()=>{const r=bodies().at(-1);return Number(r[1])+Number(r[2])/2;};
    h.svg.handlers.pointerdown(h.pointer(800,150));h.svg.handlers.pointermove(h.pointer(352,150));h.svg.handlers.pointerup();
    assert.equal(bodies().length,40,'Dragging left leaves half the chart empty instead of inventing candles');
    assert.ok(rightmost()<460,'Latest candle moves left into the middle of the plot');
    assert.match(h.svg.innerHTML,/未来时间 · 可画线/);
    h.svg.handlers.pointermove(h.pointer(800,180));assert.match(h.svg.innerHTML,/UTC\+8 · 未来时间 · 尚无行情/,'Future hover must not repeat latest candle OHLC');
    h.buttons.find(b=>b.dataset.tool==='trend').onclick();h.svg.handlers.pointerdown(h.pointer(650,190));h.svg.handlers.pointerdown(h.pointer(800,120));
    const saved=h.storage.get(key),points=JSON.parse(saved)[0].points;
    assert.ok(points.every(p=>p.t>BASE+599*HOUR),'Both trend endpoints are saved in future time');
    const before=rightmost();h.chart.setData(market(301,601));assert.equal(rightmost(),before,'New live candle preserves blank-space width');
    assert.equal(h.storage.get(key),saved,'Refresh never shifts stored future drawing anchors');
    h.get('chart-zoom-in').onclick();assert.ok(rightmost()>430&&rightmost()<470,'Zoom retains the chosen blank-space proportion');
    for(const id of ['rsi','macd'])h.get('ind-'+id).checked=true;
    h.get('apply-indicators').onclick();assert.doesNotMatch(h.svg.innerHTML,/NaN|Infinity/,'Future empty volume and indicator panes remain valid');
    h.get('chart-reset').onclick();assert.ok(rightmost()>890,'Return to latest removes the extra future space');
    assert.equal(h.storage.get(key),saved,'Reset does not delete projections');
    for(let i=0;i<5;i++)h.get('chart-right').onclick();
    assert.ok(bodies().length>=16,'Panning retains some actual candles as a reference');
    assert.doesNotMatch(h.svg.innerHTML,/NaN|Infinity/);
    assert.equal(h.calls.length,0,'Future panning never requests past history');
    h.get('drawing-undo').onclick();assert.equal(JSON.parse(h.storage.get(key)).length,0);
  }
  {
    const h=harness();h.svg.handlers.pointerdown(h.pointer(800,150));h.svg.handlers.pointermove(h.pointer(352,150));h.svg.handlers.pointerup();
    for(let i=0;i<10&&!h.calls.length;i++)h.get('chart-zoom-out').onclick();
    assert.equal(h.calls.length,1,'Zooming with future space can still load more historical bars');
    const futureBoundary=()=>Number(h.svg.innerHTML.match(/class="chart-future-space"[^>]*><line x1="([\d.e+-]+)"/)[1]);
    const beforeHistory=futureBoundary();
    h.reply(0,candles(0,300));await tick();assert.equal(h.loaded(),600);
    // Integer candle counts can round the boundary by one slot when zooming.
    assert.ok(Math.abs(futureBoundary()-beforeHistory)<3,'Loading earlier history preserves the pre-request future-space proportion');
  }
  {
    const h=harness();const loading=h.leftToRequest();h.reply(0,candles(0,300));await loading;
    for(let i=0;i<3;i++)h.get('chart-zoom-out').onclick();
    const first=h.hitTime('first'),last=h.hitTime('last'),loaded=h.loaded();
    h.chart.clear('切换');h.chart.setData(market(300,600,{instId:'ETH-USDT'}));
    assert.ok(h.chart.cachedData('BTC-USDT','1H','live'));
    assert.equal(h.chart.cachedData('BTC-USDT','4H','live'),null);
    assert.equal(h.chart.cachedData('BTC-USDT','1H','demo'),null);
    h.chart.setData(h.chart.cachedData('BTC-USDT','1H','live'));
    assert.equal(h.loaded(),loaded,'Switching back retains downloaded historical bars');
    assert.equal(h.hitTime('first'),first,'Switching back retains zoom and left boundary');
    assert.equal(h.hitTime('last'),last,'Switching back retains historical right boundary');
    h.chart.setData(market(301,601));assert.equal(h.hitTime('first'),first);assert.equal(h.hitTime('last'),last);
  }
  {
    const h=harness();h.get('chart-zoom-out').onclick();
    h.svg.handlers.pointerdown(h.pointer(800,150));h.svg.handlers.pointermove(h.pointer(352,150));h.svg.handlers.pointerup();
    const boundary=()=>h.svg.innerHTML.match(/class="chart-future-space"[^>]*><line x1="([^"]+)"/)[1];
    const before=boundary(),first=h.hitTime('first');
    h.chart.clear('切换');h.chart.setData(market(300,600,{instId:'ETH-USDT'}));
    h.chart.clear('切回');h.chart.setData(h.chart.cachedData('BTC-USDT','1H','live'));
    assert.equal(boundary(),before,'Returning preserves future blank width');assert.equal(h.hitTime('first'),first);
    h.chart.setData(market(301,601));assert.equal(boundary(),before,'Background update preserves future blank width');
    for(let i=0;i<15;i++)h.chart.setData(market(300,600,{instId:'TOKEN'+i+'-USDT'}));
    assert.equal(h.chart.cachedData('BTC-USDT','1H','live'),null,'Data cache has a bounded size');
  }
  {
    // Horizontal trackpad swipe pans cleanly and loads older history at the left edge;
    // zooming out at the left edge when historyMore is false expands rightward instead of freezing.
    const h=harness();const startLast=h.hitTime('last');
    for(let i=0;i<12&&h.calls.length===0;i++)h.svg.handlers.wheel({deltaX:-260,deltaY:0,preventDefault(){}});
    assert.ok(h.hitTime('last')<startLast,'Horizontal trackpad swipe pans left instead of zooming');
    assert.equal(h.calls.length,1,'Horizontal swipe reaching left edge requests older history');
    h.reply(0,[],false);await tick();
    // Now at earliest history (historyMore=false, start=0, end=80, bars=300): zooming out must expand rightward!
    const beforeZoomLast=h.hitTime('last');
    h.svg.handlers.wheel({deltaX:0,deltaY:120,preventDefault(){}});
    assert.ok(h.hitTime('last')>beforeZoomLast,'Zooming out at left edge with no more history expands rightward instead of freezing');
  }
  console.log('Chart history: pagination, merging, stale contexts, concurrency, retry, drawing deferral, anchors, trackpad pan, left-edge zoom, and edge triggers passed');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
